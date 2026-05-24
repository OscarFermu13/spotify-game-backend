const axios = require('axios');

async function fetchDeezerPlaylistTracks(playlistId, limit = 5) {
  const url = `https://api.deezer.com/playlist/${playlistId}/tracks?limit=${limit}`;

  const res = await axios.get(url);

  const items = res.data?.data || [];

  return items
    .map((item) => ({
      id: String(item.id),
      name: item.title,
      artists: item.artist?.name || 'Unknown',
      previewUrl: item.preview || null,
      album: item.album
        ? { name: item.album.title, image: item.album.cover }
        : null,
      duration_ms: (item.duration || 0) * 1000,
    }))
    .filter((t) => t.previewUrl);
}

module.exports = { fetchDeezerPlaylistTracks };
