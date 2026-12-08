const spotify = require('../services/spotify');
const { isValidSearchQuery } = require('../utils/validate');
const { sendError, ERROR_CODES } = require('../utils/errors');

const URI_REGEX = /^spotify:track:[A-Za-z0-9]{22}$/;
const DEVICE_ID_REGEX = /^[A-Za-z0-9]{1,100}$/;

function handleSpotifyError(err, res, fallback) {
  const status = err.status || err.response?.status || 502;
  const code = err.isSpotifyError && ERROR_CODES[err.code] ? err.code : ERROR_CODES.SPOTIFY_ERROR;
  const message = err.isSpotifyError ? err.message : (err.response?.data?.error?.message || fallback);
  if (!err.isSpotifyError) console.error(`[spotify] ${fallback}:`, err.response?.data || err.message);
  return sendError(res, status, code, message);
}

// ── GET /api/spotify/search?q= ───────────────────────────────────────────────
// Devuelve la misma forma que usaba el buscador del juego (title / artist / album.cover_medium)
async function search(req, res) {
  const { q } = req.query;
  if (!q || q.length < 3) return res.json({ data: [] });
  if (!isValidSearchQuery(q)) return sendError(res, 400, ERROR_CODES.INVALID_QUERY, 'Invalid search query');

  try {
    const tracks = await spotify.searchTracks(req.user, q, 5);
    res.json({
      data: tracks.map((t) => ({
        id: t.id,
        title: t.name,
        artist: { name: t.artists },
        album: { cover_medium: t.album?.cover_medium || null },
      })),
    });
  } catch (err) {
    handleSpotifyError(err, res, 'Failed to search tracks');
  }
}

// ── PUT /api/spotify/play ────────────────────────────────────────────────────
async function play(req, res) {
  const { uri, device_id: deviceId, position_ms: positionMs } = req.body || {};
  if (!URI_REGEX.test(uri || '')) return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'Invalid Spotify track uri');
  if (deviceId !== undefined && deviceId !== null && !DEVICE_ID_REGEX.test(deviceId)) {
    return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'Invalid device_id');
  }

  try {
    const result = await spotify.playTrack(req.user, { uri, deviceId: deviceId || null, positionMs });
    res.json({ ok: true, deviceId: result.deviceId });
  } catch (err) {
    handleSpotifyError(err, res, 'Failed to start playback');
  }
}

// ── PUT /api/spotify/pause ───────────────────────────────────────────────────
async function pause(req, res) {
  const { device_id: deviceId } = req.body || {};
  if (deviceId && !DEVICE_ID_REGEX.test(deviceId)) {
    return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'Invalid device_id');
  }
  try {
    await spotify.pausePlayback(req.user, { deviceId });
    res.json({ ok: true });
  } catch (err) {
    handleSpotifyError(err, res, 'Failed to pause playback');
  }
}

module.exports = { search, play, pause, handleSpotifyError };
