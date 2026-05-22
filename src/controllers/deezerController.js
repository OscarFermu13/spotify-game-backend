const axios = require('axios');

async function searchTracks(req, res) {
  const { q } = req.query;
  if (!q || q.length < 3) {
    return res.json({ data: [] });
  }

  try {
    const response = await axios.get('https://api.deezer.com/search', {
      params: { q, type: 'track', limit: 5 },
    });
    res.json(response.data);
  } catch (e) {
    console.error('Deezer search error:', e.message);
    res.status(502).json({ error: 'Failed to search tracks' });
  }
}

module.exports = { searchTracks };
