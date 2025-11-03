# Video Study Journal

A web application for video journaling with social login, SQLite database storage, and YouTube playlist integration.

## Features

- Social login with Google
- SQLite database for persistent storage
- YouTube playlist integration with multi-playlist support
- Video note-taking and organization
- User settings for managing multiple playlists
- Playlist switching and organization
- Responsive design

## Prerequisites

- Node.js (v14 or higher)
- SQLite3
- Google Developer Console account (for OAuth and YouTube API)

## Setup Instructions

### 1. Clone and Install Dependencies

```bash
git clone <repository-url>
cd video-study-journal
npm install
```

### 2. Configure Environment Variables

Copy the example environment file and fill in your credentials:

```bash
cp .env.example .env
```

Edit `.env` with your actual values:

```env
# Google OAuth (get from Google Developer Console)
GOOGLE_CLIENT_ID=your_google_client_id_here
GOOGLE_CLIENT_SECRET=your_google_client_secret_here

# YouTube API (get from Google Developer Console)
YOUTUBE_API_KEY=your_youtube_api_key_here

# Server Configuration
PORT=3000
NODE_ENV=development
```

### 3. Set up OAuth Application

#### Google OAuth:
1. Go to [Google Developer Console](https://console.developers.google.com/)
2. Create a new project or select existing one
3. Enable Google+ API and YouTube Data API v3
4. Create OAuth 2.0 credentials
5. Add authorized redirect URIs: `http://localhost:3000/auth/google/callback`

### 4. Run the Application

```bash
npm start
```

Or for development with auto-restart:

```bash
npm run dev
```

### 5. Access the Application

Open your browser and go to `http://localhost:3000`

### 6. Manage Your Playlists

After logging in, you can manage multiple YouTube playlists:

**Adding Playlists:**
1. Click the "⚙️ Settings" button in the header
2. In the "Add New Playlist" section, enter:
   - **Playlist Name**: A friendly name for your playlist
   - **YouTube Playlist ID**: The ID from your YouTube playlist URL
3. Click "Add Playlist"

**Switching Between Playlists:**
- Use the "Playlist" dropdown in the header to switch between your playlists
- The active playlist will load its videos in the left panel

**Managing Playlists:**
- In Settings, view all your playlists
- The active playlist is marked with "(Active)"
- Click the trash icon to delete a playlist (this will also delete associated notes)

**Finding Playlist IDs:**
- Go to your YouTube playlist in a browser
- Copy the playlist ID from the URL: `youtube.com/playlist?list=PLAYLIST_ID`
- Example: `PLrAXtmRdnEQy5KQZJWJ5q5T7XWJ7pGbQ`

**Special Playlists:**
- **Watch Later**: Use `WL` as the playlist ID to access your YouTube Watch Later list
- Note: Private playlists like Watch Later require you to be logged in with Google

## Raspberry Pi Deployment

### 1. Install Node.js on Raspberry Pi

```bash
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs
```

### 2. Clone and Setup on Raspberry Pi

```bash
git clone <repository-url>
cd video-study-journal
npm install
cp .env.example .env
# Edit .env with your credentials
```

### 3. Configure for Production

Update `.env`:
```env
NODE_ENV=production
PORT=80
```

### 4. Use PM2 for Process Management

```bash
sudo npm install -g pm2
pm2 start server.js --name "video-journal"
pm2 startup
pm2 save
```

### 5. Set up Reverse Proxy (Optional)

For better performance and SSL, consider using nginx as a reverse proxy.

## Database Schema

The application uses SQLite with the following tables:

- **users**: User accounts with OAuth information
- **videos**: Video metadata from YouTube playlists
- **notes**: User notes associated with videos

## API Endpoints

- `GET /api/user` - Get current user info
- `GET /api/videos` - Get user's videos from playlist
- `GET /api/notes/:videoId` - Get notes for a specific video
- `POST /api/notes` - Save a new note

## Development

The application structure:
- `server.js` - Main Express server
- `youtube-service.js` - YouTube API integration
- `public/index.html` - Frontend application
- Database files are created automatically

## Troubleshooting

### Common Issues:

1. **OAuth redirect URI mismatch**: Ensure callback URLs match exactly in OAuth app settings
2. **YouTube API quota exceeded**: Monitor API usage in Google Developer Console
3. **Database permission errors**: Ensure write permissions for SQLite database file
4. **Port already in use**: Change PORT in .env or kill existing process

### Logs:

Check application logs:
```bash
pm2 logs video-journal
```

Or for development:
```bash
npm run dev
```

## License

MIT License