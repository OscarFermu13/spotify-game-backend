const prisma = require('../prisma/client');
const spotify = require('../services/spotify');
const { handleSpotifyError } = require('./spotifyController');
const { sendError, ERROR_CODES } = require('../utils/errors');

function publicUser(user) {
  return {
    id: user.id,
    displayName: user.displayName || null,
    spotifyId: user.spotifyId || null,
  };
}

// ── GET /api/me ──────────────────────────────────────────────────────────────
async function getMe(req, res) {
  res.json(publicUser(req.user));
}

// ── PATCH /api/me ────────────────────────────────────────────────────────────
async function updateMe(req, res) {
  const { displayName } = req.body;

  if (displayName !== undefined && (typeof displayName !== 'string' || displayName.trim().length === 0)) {
    return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'displayName must be a non-empty string');
  }

  if (displayName && displayName.trim().length > 50) {
    return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'displayName must be 50 characters or less');
  }

  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: { displayName: displayName?.trim() || null },
  });

  res.json(publicUser(user));
}

// ── GET /api/me/playlists ────────────────────────────────────────────────────
async function getMyPlaylists(req, res) {
  try {
    res.json({ playlists: await spotify.fetchMyPlaylists(req.user) });
  } catch (err) {
    handleSpotifyError(err, res, 'Failed to fetch playlists');
  }
}

// ── GET /api/me/token ────────────────────────────────────────────────────────
// Token de acceso para el Web Playback SDK del navegador
async function getAccessToken(req, res) {
  try {
    res.json({ accessToken: await spotify.getValidAccessToken(req.user) });
  } catch (err) {
    handleSpotifyError(err, res, 'Failed to get access token');
  }
}

module.exports = { getMe, updateMe, getMyPlaylists, getAccessToken };
