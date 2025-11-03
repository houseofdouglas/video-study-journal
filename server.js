const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const session = require('express-session');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const { DateTime } = require('luxon');
const YouTubeService = require('./youtube-service');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize YouTube service
const youtubeService = new YouTubeService(process.env.YOUTUBE_API_KEY);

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
const db = new sqlite3.Database('./video-journal.db'); // File-based database for persistence

// Create tables
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider TEXT NOT NULL,
    provider_id TEXT UNIQUE NOT NULL,
    email TEXT,
    name TEXT,
    access_token TEXT,
    refresh_token TEXT,
    playlist_id TEXT,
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
      // Update tokens
      db.run('UPDATE users SET access_token = ?, refresh_token = ? WHERE id = ?',
             [accessToken, refreshToken, user.id]);
      return done(null, user);
    } else {
      // Create new user
      db.run('INSERT INTO users (provider, provider_id, email, name, access_token, refresh_token) VALUES (?, ?, ?, ?, ?, ?)',
             ['google', profile.id, profile.emails[0].value, profile.displayName, accessToken, refreshToken],
             function(err) {
        if (err) return done(err);
        return done(null, {id: this.lastID, provider: 'google', provider_id: profile.id, email: profile.emails[0].value, name: profile.displayName, access_token: accessToken, refresh_token: refreshToken});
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



app.get('/logout', (req, res) => {
  req.logout();
  res.redirect('/');
});

// API Routes
// Get user videos from YouTube playlist
app.get('/api/videos', async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    // Check if user has videos in database first
    db.all('SELECT * FROM videos WHERE user_id = ? ORDER BY created_at', [req.user.id], async (err, dbVideos) => {
      if (err) {
        console.error('Database error:', err);
        return res.status(500).json({ error: 'Database error' });
      }

      if (dbVideos.length > 0) {
        // Return videos from database
        return res.json(dbVideos);
      }

      // No videos in database, try to fetch from YouTube
      // Get user's configured playlist or use default
      const userPlaylistId = req.user.playlist_id || 'PLWrgSwYKWZUFBKE1TgZbjbAgCxy75YWha'; // Default piano tutorial playlist

      try {
        const playlistVideos = await youtubeService.getPlaylistVideos(userPlaylistId);

        // Store videos in database
        const stmt = db.prepare('INSERT INTO videos (user_id, youtube_id, title, description, playlist_id) VALUES (?, ?, ?, ?, ?)');

        playlistVideos.forEach(video => {
          stmt.run(req.user.id, video.youtube_id, video.title, video.description, video.playlist_id);
        });

        stmt.finalize();

        // Return the videos
        db.all('SELECT * FROM videos WHERE user_id = ? ORDER BY created_at', [req.user.id], (err, videos) => {
          if (err) {
            return res.status(500).json({ error: 'Database error' });
          }
          res.json(videos);
        });

      } catch (youtubeError) {
        console.error('YouTube API error:', youtubeError.message);
        // Return sample videos as fallback
        const sampleVideos = [
          {
            id: 1,
            title: "Aura Lee - Easy Piano Tutorial",
            youtube_id: "dQw4w9WgXcQ",
            description: "A beautiful piano tutorial for beginners"
          },
          {
            id: 2,
            title: "Ode to Joy - Easy Piano Tutorial",
            youtube_id: "yN2YANGbwHE",
            description: "Learn Beethoven's famous melody on piano"
          },
          {
            id: 3,
            title: "Greensleeves - Easy Piano Tutorial",
            youtube_id: "UMnTdrwf2FA",
            description: "Classic English folk song arranged for piano"
          }
        ];
        res.json(sampleVideos);
      }
    });

  } catch (error) {
    console.error('Error in videos endpoint:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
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

// Get user settings
app.get('/api/settings', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  db.get('SELECT playlist_id FROM users WHERE id = ?', [req.user.id], (err, row) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json({ playlist_id: row ? row.playlist_id : null });
  });
});

// Update user settings
app.post('/api/settings', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { playlist_id } = req.body;

  if (!playlist_id) {
    return res.status(400).json({ error: 'Playlist ID is required' });
  }

  db.run('UPDATE users SET playlist_id = ? WHERE id = ?', [playlist_id, req.user.id], function(err) {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    // Clear existing videos for this user so they can be refetched with new playlist
    db.run('DELETE FROM videos WHERE user_id = ?', [req.user.id], (err) => {
      if (err) {
        console.error('Error clearing videos:', err);
      }
    });

    res.json({ success: true, playlist_id });
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});