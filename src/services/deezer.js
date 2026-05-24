const axios = require('axios');

const PAGE_SIZE = 100;

async function fetchDeezerPlaylistTracks(playlistId, limit = 5) {
  const all = [];

  let url = `https://api.deezer.com/playlist/${playlistId}/tracks?limit=${PAGE_SIZE}`;

  while (url && all.length < limit) {
    const res = await axios.get(url);
    const items = res.data?.data || [];

    for (const item of items) {
      if (all.length >= limit) break;
      if (!item.preview) continue;

      all.push({
        id: String(item.id),
        name: item.title,
        artists: item.artist?.name || 'Unknown',
        previewUrl: item.preview || null,
        album: item.album
          ? {
              cover_small: item.album.cover_small || item.album.cover,
              cover_medium: item.album.cover_medium,
              cover_big: item.album.cover_big,
              release_date: item.album.release_date,
            }
          : null,
        duration_ms: (item.duration || 0) * 1000,
      });
    }

    url = res.data?.next || null;
  }

  return all;
}

module.exports = { fetchDeezerPlaylistTracks };
