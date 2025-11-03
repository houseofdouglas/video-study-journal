const { google } = require('googleapis');

class YouTubeService {
  constructor(apiKey) {
    this.apiKey = apiKey;
    this.youtube = google.youtube({
      version: 'v3',
      auth: this.apiKey
    });
  }

  // Get videos from a playlist (supports both public and private playlists)
  async getPlaylistVideos(playlistId, accessToken = null) {
    try {
      let youtubeClient = this.youtube;

      // If access token is provided, use OAuth (for private playlists like Watch Later)
      if (accessToken) {
        const oauth2Client = new google.auth.OAuth2();
        oauth2Client.setCredentials({ access_token: accessToken });
        youtubeClient = google.youtube({
          version: 'v3',
          auth: oauth2Client
        });
      }

      const response = await youtubeClient.playlistItems.list({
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

  // Get user's Watch Later playlist ID (requires OAuth token)
  async getWatchLaterPlaylistId(accessToken) {
    try {
      const oauth2Client = new google.auth.OAuth2();
      oauth2Client.setCredentials({ access_token: accessToken });

      const youtube = google.youtube({
        version: 'v3',
        auth: oauth2Client
      });

      // Get the user's channel info to find the Watch Later playlist
      const channelResponse = await youtube.channels.list({
        part: 'contentDetails',
        mine: true
      });

      if (channelResponse.data.items && channelResponse.data.items.length > 0) {
        const watchLaterPlaylistId = channelResponse.data.items[0].contentDetails.relatedPlaylists.watchLater;
        return watchLaterPlaylistId;
      }

      throw new Error('Could not find Watch Later playlist');
    } catch (error) {
      console.error('Error getting Watch Later playlist ID:', error);
      throw error;
    }
  }
}

module.exports = YouTubeService;