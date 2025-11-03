const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const session = require('express-session');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const GitHubStrategy = require('passport-github2').Strategy;
const { DateTime } = require('luxon');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: 'your-secret-key-here',
  resave: false,
  saveUninitialized: false
}));
app.use(passport.initialize());
app.use(passport.session());

// Database setup
const db = new sqlite3.Database(':memory:'); // In production, use a file-based DB

// Create tables
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider TEXT NOT NULL,
    provider_id TEXT UNIQUE NOT NULL,
    email TEXT,
    name TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  
  db.run(`CREATE TABLE IF NOT EXISTS videos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    youtube_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    playlist_id TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users (id)
  )`);
  
  db.run(`CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    video_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users (id),
    FOREIGN KEY (video_id) REFERENCES videos (id)
  )`);
});

// Passport configuration
passport.use(new GoogleStrategy({
  clientID: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  callbackURL: "/auth/google/callback"
}, async (accessToken, refreshToken, profile, done) => {
  // Check if user exists
  db.get('SELECT * FROM users WHERE provider_id = ?', [profile.id], (err, user) => {
    if (err) return done(err);
    
    if (user) {
      return done(null, user);
    } else {
      // Create new user
      db.run('INSERT INTO users (provider, provider_id, email, name) VALUES (?, ?, ?, ?)', 
             ['google', profile.id, profile.emails[0].value, profile.displayName], 
             function(err) {
        if (err) return done(err);
        return done(null, {id: this.lastID, provider: 'google', provider_id: profile.id, email: profile.emails[0].value, name: profile.displayName});
      });
    }
  });
}));

passport.use(new GitHubStrategy({
  clientID: process.env.GITHUB_CLIENT_ID,
  clientSecret: process.env.GITHUB_CLIENT_SECRET,
  callbackURL: "/auth/github/callback"
}, async (accessToken, refreshToken, profile, done) => {
  // Check if user exists
  db.get('SELECT * FROM users WHERE provider_id = ?', [profile.id], (err, user) => {
    if (err) return done(err);
    
    if (user) {
      return done(null, user);
    } else {
      // Create new user
      db.run('INSERT INTO users (provider, provider_id, email, name) VALUES (?, ?, ?, ?)', 
             ['github', profile.id, profile.emails ? profile.emails[0].value : null, profile.displayName], 
             function(err) {
        if (err) return done(err);
        return done(null, {id: this.lastID, provider: 'github', provider_id: profile.id, email: profile.emails ? profile.emails[0].value : null, name: profile.displayName});
      });
    }
  });
}));

passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser((id, done) => {
  db.get('SELECT * FROM users WHERE id = ?', [id], (err, user) => {
    done(err, user);
  });
});

// Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Authentication routes
app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'] }));

app.get('/auth/google/callback', 
  passport.authenticate('google', { failureRedirect: '/' }),
  (req, res) => {
    res.redirect('/');
  });

app.get('/auth/github', passport.authenticate('github', { scope: ['user:email'] }));

app.get('/auth/github/callback', 
  passport.authenticate('github', { failureRedirect: '/' }),
  (req, res) => {
    res.redirect('/');
  });

app.get('/logout', (req, res) => {
  req.logout();
  res.redirect('/');
});

// API Routes
// Get user videos from YouTube playlist
app.get('/api/videos', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  
  // For now, return sample videos - real implementation would fetch from YouTube
  const videos = [
    {
      id: 1,
      title: "Chapter 1: Introduction to Algebra",
      youtube_id: "dQw4w9WgXcQ",
      description: "An introduction to the basics of algebra, covering variables, expressions and simple equations."
    },
    {
      id: 2,
      title: "Chapter 2: Linear Equations",
      youtube_id: "yN2YANGbwHE",
      description: "Learn how to solve and graph linear equations in one and two variables."
    }
  ];
  
  res.json(videos);
});

// Get notes for a video
app.get('/api/notes/:videoId', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  
  const videoId = req.params.videoId;
  db.all('SELECT * FROM notes WHERE video_id = ? ORDER BY created_at DESC', [videoId], (err, notes) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(notes);
  });
});

// Save a note
app.post('/api/notes', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  
  const { videoId, content } = req.body;
  
  if (!videoId || !content) {
    return res.status(400).json({ error: 'Video ID and content required' });
  }
  
  db.run('INSERT INTO notes (user_id, video_id, content) VALUES (?, ?, ?)', 
         [req.user.id, videoId, content], 
         function(err) {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json({ id: this.lastID, content, created_at: new Date() });
  });
});

// Get current user info
app.get('/api/user', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  res.json(req.user);
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});