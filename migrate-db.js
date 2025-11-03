// Database migration script
// Run this once to migrate from the old schema to the new multi-playlist schema

const sqlite3 = require('sqlite3').verbose();

const db = new sqlite3.Database('./video-journal.db');

console.log('Starting database migration...');

db.serialize(() => {
  // Create new tables if they don't exist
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

  // Check if videos table needs playlist_id column
  db.all("PRAGMA table_info(videos)", (err, columns) => {
    if (err) {
      console.error('Error checking videos table:', err);
      return;
    }

    const hasPlaylistId = columns.some(col => col.name === 'playlist_id');

    if (!hasPlaylistId) {
      console.log('Adding playlist_id column to videos table...');
      db.run("ALTER TABLE videos ADD COLUMN playlist_id INTEGER REFERENCES playlists(id)", (err) => {
        if (err) {
          console.error('Error adding playlist_id column:', err);
          return;
        }

        // Migrate existing data
        migrateExistingData();
      });
    } else {
      console.log('playlist_id column already exists');
      migrateExistingData();
    }
  });
});

function migrateExistingData() {
  console.log('Migrating existing data...');

  // Get all users who have playlist_id set
  db.all('SELECT id, playlist_id FROM users WHERE playlist_id IS NOT NULL', (err, users) => {
    if (err) {
      console.error('Error getting users:', err);
      return;
    }

    if (users.length === 0) {
      console.log('No existing playlist data to migrate');
      return;
    }

    let completed = 0;
    const total = users.length;

    users.forEach(user => {
      // Create a playlist entry for this user
      const playlistName = 'My Playlist'; // Default name
      db.run('INSERT OR IGNORE INTO playlists (user_id, name, youtube_playlist_id, is_default) VALUES (?, ?, ?, 1)',
             [user.id, playlistName, user.playlist_id], function(err) {
        if (err) {
          console.error('Error creating playlist for user', user.id, ':', err);
          return;
        }

        const playlistId = this.lastID;

        // Update all videos for this user to reference the playlist
        db.run('UPDATE videos SET playlist_id = ? WHERE user_id = ? AND playlist_id IS NULL',
               [playlistId, user.id], (err) => {
          if (err) {
            console.error('Error updating videos for user', user.id, ':', err);
            return;
          }

          // Remove playlist_id from users table (no longer needed)
          db.run('UPDATE users SET playlist_id = NULL WHERE id = ?', [user.id], (err) => {
            if (err) {
              console.error('Error cleaning up user', user.id, ':', err);
              return;
            }

            completed++;
            console.log(`Migrated user ${user.id} (${completed}/${total})`);

            if (completed === total) {
              console.log('Migration completed successfully!');
              db.close();
            }
          });
        });
      });
    });
  });
}