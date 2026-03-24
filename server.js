const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const db = new sqlite3.Database('./database.db', (err) => {
    if (err) console.error('Ошибка БД:', err);
    else {
        console.log('✅ База данных подключена');
        initDatabase();
    }
});

function initDatabase() {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        password TEXT,
        email TEXT UNIQUE,
        avatar TEXT,
        role TEXT DEFAULT 'user',
        status TEXT DEFAULT 'offline',
        rank TEXT DEFAULT 'Новичок',
        team TEXT,
        tournaments INTEGER DEFAULT 0,
        wins INTEGER DEFAULT 0,
        losses INTEGER DEFAULT 0,
        social_id TEXT,
        social_provider TEXT
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS tournaments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        game TEXT DEFAULT 'DEADLOCK',
        players INTEGER DEFAULT 0,
        max_players INTEGER DEFAULT 32,
        status TEXT DEFAULT 'upcoming',
        start_date TEXT,
        end_date TEXT,
        prize_pool INTEGER DEFAULT 0,
        description TEXT
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS matches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tournament_id INTEGER,
        tournament_name TEXT,
        team1 TEXT,
        team2 TEXT,
        score1 INTEGER,
        score2 INTEGER,
        round TEXT,
        match_date TEXT,
        match_time TEXT,
        best_of TEXT DEFAULT 'BO3',
        status TEXT DEFAULT 'upcoming'
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS bracket (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        round_number INTEGER,
        round_name TEXT,
        team1 TEXT,
        team2 TEXT,
        score1 INTEGER,
        score2 INTEGER,
        match_date TEXT,
        match_time TEXT
    )`);

    const adminPassword = bcrypt.hashSync('admin', 10);
    db.get('SELECT * FROM users WHERE username = ?', ['admin'], (err, user) => {
        if (!user) {
            db.run(`INSERT INTO users (username, password, email, role) VALUES (?, ?, ?, ?)`,
                ['admin', adminPassword, 'admin@deadlock.ru', 'admin']
            );
            console.log('✅ Админ создан');
        }
    });
}

// API endpoints
app.post('/api/register', (req, res) => {
    const { username, email, password } = req.body;
    const hashedPassword = bcrypt.hashSync(password, 10);
    
    db.run(`INSERT INTO users (username, password, email) VALUES (?, ?, ?)`,
        [username, hashedPassword, email],
        function(err) {
            if (err) return res.status(400).json({ error: 'Пользователь существует' });
            res.json({ id: this.lastID, username, email, role: 'user' });
        }
    );
});

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    
    db.get('SELECT * FROM users WHERE username = ?', [username], (err, user) => {
        if (!user) return res.status(400).json({ error: 'Пользователь не найден' });
        
        if (bcrypt.compareSync(password, user.password)) {
            const { password, ...userWithoutPassword } = user;
            res.json({ user: userWithoutPassword });
        } else {
            res.status(400).json({ error: 'Неверный пароль' });
        }
    });
});

app.post('/api/guest-login', (req, res) => {
    const guestName = 'guest_' + Math.floor(Math.random() * 10000);
    const guestEmail = guestName + '@guest.local';
    
    db.run(`INSERT INTO users (username, email) VALUES (?, ?)`,
        [guestName, guestEmail],
        function(err) {
            db.get('SELECT * FROM users WHERE id = ?', [this.lastID], (err, user) => {
                const { password, ...userWithoutPassword } = user;
                res.json({ user: userWithoutPassword });
            });
        }
    );
});

app.get('/api/tournaments', (req, res) => {
    db.all('SELECT * FROM tournaments ORDER BY id DESC', [], (err, rows) => {
        res.json(rows || []);
    });
});

app.post('/api/tournaments', (req, res) => {
    const { name, maxPlayers, startDate, endDate, prizePool, description, status } = req.body;
    
    db.run(`INSERT INTO tournaments (name, max_players, start_date, end_date, prize_pool, description, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [name, maxPlayers || 32, startDate, endDate, prizePool, description, status || 'upcoming'],
        function(err) {
            res.json({ id: this.lastID });
        }
    );
});

app.delete('/api/tournaments/:id', (req, res) => {
    db.run('DELETE FROM tournaments WHERE id=?', [req.params.id], function(err) {
        res.json({ deleted: this.changes });
    });
});

app.get('/api/users', (req, res) => {
    db.all('SELECT id, username, email, role, status, rank, team FROM users', [], (err, rows) => {
        res.json(rows || []);
    });
});

app.put('/api/users/:id', (req, res) => {
    const { username, email, rank, team } = req.body;
    
    db.run(`UPDATE users SET username=?, email=?, rank=?, team=? WHERE id=?`,
        [username, email, rank, team, req.params.id],
        function(err) {
            res.json({ updated: this.changes });
        }
    );
});

app.get('/api/matches', (req, res) => {
    db.all('SELECT * FROM matches ORDER BY match_date DESC', [], (err, rows) => {
        res.json(rows || []);
    });
});

app.post('/api/matches', (req, res) => {
    const { tournamentName, team1, team2, round, matchDate, matchTime, bestOf, status } = req.body;
    
    db.run(`INSERT INTO matches (tournament_name, team1, team2, round, match_date, match_time, best_of, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [tournamentName, team1, team2, round, matchDate, matchTime, bestOf, status],
        function(err) {
            res.json({ id: this.lastID });
        }
    );
});

app.delete('/api/matches/:id', (req, res) => {
    db.run('DELETE FROM matches WHERE id=?', [req.params.id], function(err) {
        res.json({ deleted: this.changes });
    });
});

app.get('/api/bracket', (req, res) => {
    db.all('SELECT * FROM bracket ORDER BY round_number, id', [], (err, rows) => {
        const bracketMap = {};
        (rows || []).forEach(row => {
            if (!bracketMap[row.round_number]) {
                bracketMap[row.round_number] = {
                    round: row.round_number,
                    name: row.round_name || `Раунд ${row.round_number}`,
                    matches: []
                };
            }
            bracketMap[row.round_number].matches.push({
                id: row.id,
                team1: row.team1,
                team2: row.team2,
                score1: row.score1,
                score2: row.score2,
                date: row.match_date,
                time: row.match_time
            });
        });
        res.json(Object.values(bracketMap));
    });
});

app.post('/api/bracket', (req, res) => {
    const { roundNumber, roundName, team1, team2, matchDate, matchTime } = req.body;
    
    db.run(`INSERT INTO bracket (round_number, round_name, team1, team2, match_date, match_time) VALUES (?, ?, ?, ?, ?, ?)`,
        [roundNumber, roundName, team1, team2, matchDate, matchTime],
        function(err) {
            res.json({ id: this.lastID });
        }
    );
});

app.listen(PORT, () => {
    console.log(`✅ Сервер запущен на порту ${PORT}`);
});