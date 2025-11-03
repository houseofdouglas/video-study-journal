const { google } = require('googleapis');

class YouTubeService {
  constructor(apiKey) {
    this.apiKey = apiKey;
    this.youtube = google.youtube({
      version: 'v3',
      auth: this.apiKey
    });
  }

  // Get videos from a playlist
  async getPlaylistVideos(playlistId) {
    try {
      const response = await this.youtube.playlistItems.list({
        part: 'snippet',
        playlistId: playlistId,
        maxResults: 50
      });

      return response.data.items.map(item => ({
        youtube_id: item.snippet.resourceId.videoId,
        title: item.snippet.title,
        description: item.snippet.description,
        playlist_id: playlistId
      }));
    } catch (error) {
      console.error('Error fetching playlist videos:', error);
      throw error;
    }
  }

  // Get user's playlists (requires OAuth token)
  async getUserPlaylists(accessToken) {
    try {
      const oauth2Client = new google.auth.OAuth2();
      oauth2Client.setCredentials({ access_token: accessToken });

      const youtube = google.youtube({
        version: 'v3',
        auth: oauth2Client
      });

      const response = await youtube.playlists.list({
        part: 'snippet',
        mine: true,
        maxResults: 25
      });

      return response.data.items;
    } catch (error) {
      console.error('Error fetching user playlists:', error);
      throw error;
    }
  }
}

module.exports = YouTubeService;