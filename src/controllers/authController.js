const crypto = require('crypto');
const axios = require('axios');
const { makeJwt } = require('../utils/jwt');
const { sendError, ERROR_CODES } = require('../utils/errors');
const prisma = require('../prisma/client');
const { exchangeCode, tokenFields } = require('../services/spotify');
const { SPOTIFY_CLIENT_ID, SPOTIFY_REDIRECT_URI, FRONTEND_URL, IS_PRODUCTION } = require('../config');

// El frontend hace de proxy de /auth y /api (vercel.json / vite), así que las
// cookies son del mismo sitio y basta con SameSite=Lax.
const cookieOpts = {
  httpOnly: true,
  secure: IS_PRODUCTION,
  sameSite: 'lax',
  path: '/',
};

const SCOPES = [
  'streaming',                   // Web Playback SDK
  'user-read-email',             // requerido por el SDK
  'user-read-private',           // requerido por el SDK
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-modify-playback-state',
  'user-read-playback-state',
].join(' ');

// ---------- GET /auth/login ----------
function login(req, res) {
  const state = crypto.randomBytes(16).toString('hex');
  res.cookie('oauth_state', state, { ...cookieOpts, maxAge: 10 * 60 * 1000 });

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: SPOTIFY_CLIENT_ID,
    scope: SCOPES,
    redirect_uri: SPOTIFY_REDIRECT_URI,
    state,
  });
  if (req.query.switch_account === 'true') params.set('show_dialog', 'true');

  res.redirect(`https://accounts.spotify.com/authorize?${params.toString()}`);
}

// ---------- GET /auth/callback ----------
async function callback(req, res) {
  const { code, state, error } = req.query;
  const storedState = req.cookies?.oauth_state;
  res.clearCookie('oauth_state', cookieOpts);

  if (error) {
    // El usuario canceló o la app no le tiene en la lista de usuarios permitidos
    return res.redirect(`${FRONTEND_URL}/?login_error=${encodeURIComponent(error)}`);
  }
  if (!state || !storedState || state !== storedState) {
    return sendError(res, 403, ERROR_CODES.INVALID_STATE, 'OAuth state mismatch');
  }
  if (!code) return sendError(res, 400, ERROR_CODES.INVALID_QUERY, 'No authorization code received');

  try {
    const tokenData = await exchangeCode(code, SPOTIFY_REDIRECT_URI);
    const me = await axios.get('https://api.spotify.com/v1/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    const spotifyId = me.data.id;
    const fields = tokenFields(tokenData);

    const user = await prisma.user.upsert({
      where: { spotifyId },
      update: fields,
      create: { spotifyId, displayName: me.data.display_name || spotifyId, ...fields },
    });

    res.cookie('jwt', makeJwt({ userId: user.id }), { ...cookieOpts, maxAge: 7 * 24 * 60 * 60 * 1000 });
    res.redirect(FRONTEND_URL);
  } catch (err) {
    console.error('Auth callback error:', err.response?.data || err.message);
    res.redirect(`${FRONTEND_URL}/?login_error=auth_failed`);
  }
}

// ---------- POST /auth/logout ----------
function logout(req, res) {
  res.clearCookie('jwt', cookieOpts);
  res.json({ ok: true });
}

module.exports = { login, callback, logout };
