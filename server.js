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
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    youtube_playlist_id TEXT NOT NULL,
    is_default BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users (id),
    UNIQUE(user_id, youtube_playlist_id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS videos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    playlist_id INTEGER NOT NULL,
    youtube_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users (id),
    FOREIGN KEY (playlist_id) REFERENCES playlists (id)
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
  app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email', 'https://www.googleapis.com/auth/youtube.readonly'] }));

app.get('/auth/google/callback', 
  passport.authenticate('google', { failureRedirect: '/' }),
  (req, res) => {
    res.redirect('/');
  });



app.get('/logout', (req, res) => {
  req.logout((err) => {
    if (err) {
      console.error('Logout error:', err);
      return res.status(500).send('Logout failed');
    }
    res.redirect('/');
  });
});

// API Routes
// Get videos for user's active playlist
app.get('/api/videos', async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    // Get user's active (default) playlist
    db.get('SELECT * FROM playlists WHERE user_id = ? AND is_default = 1', [req.user.id], async (err, activePlaylist) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      // If no active playlist, return empty array
      if (!activePlaylist) {
        return res.json([]);
      }

      // Check if user has videos for this playlist in database
      db.all('SELECT * FROM videos WHERE playlist_id = ? ORDER BY created_at', [activePlaylist.id], async (err, dbVideos) => {
        if (err) {
          return res.status(500).json({ error: 'Database error' });
        }

        if (dbVideos.length > 0) {
          // Return videos from database
          return res.json(dbVideos);
        }

        // No videos in database, try to fetch from YouTube
        try {
          const accessToken = req.user.access_token;
          let playlistIdToFetch = activePlaylist.youtube_playlist_id;

           // Special handling for Watch Later playlist
           if (activePlaylist.youtube_playlist_id === 'WL') {
             if (!accessToken) {
               throw new Error('Watch Later playlist requires authentication');
             }
             playlistIdToFetch = await youtubeService.getWatchLaterPlaylistId(accessToken);
             if (!playlistIdToFetch) {
               throw new Error('Watch Later playlist ID not found');
             }
           }

          const playlistVideos = await youtubeService.getPlaylistVideos(playlistIdToFetch, accessToken);

           // Store videos in database
           const stmt = db.prepare('INSERT INTO videos (user_id, playlist_id, youtube_id, title, description) VALUES (?, ?, ?, ?, ?)');

           playlistVideos.forEach(video => {
             stmt.run(req.user.id, activePlaylist.id, video.youtube_id, video.title, video.description);
           });

           stmt.finalize();

           console.log(`Returning ${playlistVideos.length} real videos from YouTube API for playlist ${activePlaylist.name}`);
           // Return the videos
           db.all('SELECT * FROM videos WHERE playlist_id = ? ORDER BY created_at', [activePlaylist.id], (err, videos) => {
             if (err) {
               return res.status(500).json({ error: 'Database error' });
             }
             res.json(videos);
           });

         } catch (youtubeError) {
           console.error('YouTube API error:', youtubeError.message);
           // Return sample videos as fallback
           console.log('Returning sample videos due to YouTube API error');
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
  // Ensure the video belongs to the user
  db.get('SELECT id FROM videos WHERE id = ? AND user_id = ?', [videoId, req.user.id], (err, video) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }

    db.all('SELECT * FROM notes WHERE video_id = ? ORDER BY created_at DESC', [videoId], (err, notes) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      res.json(notes);
    });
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

  // Ensure the video belongs to the user
  db.get('SELECT id FROM videos WHERE id = ? AND user_id = ?', [videoId, req.user.id], (err, video) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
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
});

// Get current user info
app.get('/api/user', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  res.json(req.user);
});

// Get user's playlists
app.get('/api/playlists', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  db.all('SELECT * FROM playlists WHERE user_id = ? ORDER BY created_at DESC', [req.user.id], (err, playlists) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(playlists);
  });
});

// Add a new playlist
app.post('/api/playlists', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { name, youtube_playlist_id } = req.body;

  if (!name || !youtube_playlist_id) {
    return res.status(400).json({ error: 'Name and YouTube playlist ID are required' });
  }

  // Check if playlist already exists for this user
  db.get('SELECT id FROM playlists WHERE user_id = ? AND youtube_playlist_id = ?', [req.user.id, youtube_playlist_id], (err, existing) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (existing) {
      return res.status(400).json({ error: 'Playlist already exists' });
    }

    // Check if this is the first playlist for the user (make it default)
    db.get('SELECT COUNT(*) as count FROM playlists WHERE user_id = ?', [req.user.id], (err, result) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      const isDefault = result.count === 0;

      db.run('INSERT INTO playlists (user_id, name, youtube_playlist_id, is_default) VALUES (?, ?, ?, ?)',
             [req.user.id, name, youtube_playlist_id, isDefault ? 1 : 0], function(err) {
        if (err) {
          return res.status(500).json({ error: 'Database error' });
        }
        res.json({ id: this.lastID, name, youtube_playlist_id, is_default: isDefault });
      });
    });
  });
});

// Set active playlist
app.post('/api/playlists/:id/activate', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const playlistId = req.params.id;

  // First, set all playlists to non-default
  db.run('UPDATE playlists SET is_default = 0 WHERE user_id = ?', [req.user.id], (err) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    // Then set the selected playlist as default
    db.run('UPDATE playlists SET is_default = 1 WHERE id = ? AND user_id = ?', [playlistId, req.user.id], function(err) {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      if (this.changes === 0) {
        return res.status(404).json({ error: 'Playlist not found' });
      }

      res.json({ success: true });
    });
  });
});

// Delete a playlist
app.delete('/api/playlists/:id', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const playlistId = req.params.id;

  // Check if this is the default playlist
  db.get('SELECT is_default FROM playlists WHERE id = ? AND user_id = ?', [playlistId, req.user.id], (err, playlist) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (!playlist) {
      return res.status(404).json({ error: 'Playlist not found' });
    }

    // Delete the playlist and its videos
    db.run('DELETE FROM videos WHERE playlist_id = ?', [playlistId], (err) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      db.run('DELETE FROM playlists WHERE id = ? AND user_id = ?', [playlistId, req.user.id], function(err) {
        if (err) {
          return res.status(500).json({ error: 'Database error' });
        }

        // If this was the default playlist, make another one default
        if (playlist.is_default) {
          db.run('UPDATE playlists SET is_default = 1 WHERE user_id = ? LIMIT 1', [req.user.id]);
        }

        res.json({ success: true });
      });
    });
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});