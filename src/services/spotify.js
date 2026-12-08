const axios = require('axios');
const { SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET } = require('../config');
const prisma = require('../prisma/client');
const { encrypt, decrypt } = require('../utils/tokenCrypto');

const API = 'https://api.spotify.com/v1';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

// Margen para refrescar antes de que el token caduque de verdad
const EXPIRY_MARGIN_MS = 60 * 1000;
// Máximo de canciones que leemos de una playlist (cada página son 50)
const MAX_PLAYLIST_TRACKS = 500;

function spotifyError(message, status = 502, code = 'SPOTIFY_ERROR') {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  err.isSpotifyError = true;
  return err;
}

function basicAuthHeader() {
  return 'Basic ' + Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString('base64');
}

async function requestToken(params) {
  const resp = await axios.post(TOKEN_URL, new URLSearchParams(params).toString(), {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: basicAuthHeader(),
    },
  });
  return resp.data; // { access_token, refresh_token?, expires_in, ... }
}

/** Datos listos para guardar en User a partir de la respuesta de /api/token. */
function tokenFields(data) {
  const fields = {
    accessToken: encrypt(data.access_token),
    tokenExpiresAt: new Date(Date.now() + (data.expires_in || 3600) * 1000),
  };
  // Spotify sólo devuelve refresh_token a veces: si no viene, se conserva el anterior
  if (data.refresh_token) fields.refreshToken = encrypt(data.refresh_token);
  return fields;
}

async function exchangeCode(code, redirectUri) {
  return requestToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri });
}

/**
 * Devuelve un access token válido para el usuario, refrescándolo si ha caducado.
 * Lanza un error con status 401 si el usuario tiene que volver a iniciar sesión.
 */
async function getValidAccessToken(user) {
  const notExpired = user.tokenExpiresAt && new Date(user.tokenExpiresAt).getTime() - EXPIRY_MARGIN_MS > Date.now();
  if (user.accessToken && notExpired) return decrypt(user.accessToken);

  if (!user.refreshToken) throw spotifyError('No Spotify session. Log in again.', 401, 'NO_SPOTIFY_TOKEN');

  try {
    const data = await requestToken({ grant_type: 'refresh_token', refresh_token: decrypt(user.refreshToken) });
    const fields = tokenFields(data);
    await prisma.user.update({ where: { id: user.id }, data: fields });
    Object.assign(user, fields);
    return data.access_token;
  } catch (err) {
    const reason = err.response?.data?.error;
    if (err.response?.status === 400 && reason === 'invalid_grant') {
      // Token revocado: limpiar para forzar un nuevo login
      await prisma.user.update({
        where: { id: user.id },
        data: { accessToken: null, refreshToken: null, tokenExpiresAt: null },
      }).catch(() => {});
      throw spotifyError('Spotify session revoked. Log in again.', 401, 'NO_SPOTIFY_TOKEN');
    }
    console.error('[spotify] token refresh failed:', err.response?.data || err.message);
    throw spotifyError('Could not refresh Spotify token');
  }
}

async function spotifyGet(accessToken, url, params) {
  const resp = await axios.get(url.startsWith('http') ? url : `${API}${url}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    params,
  });
  return resp.data;
}

// ── Normalización ────────────────────────────────────────────────────────────
// El frontend y los registros existentes usan la forma de álbum de Deezer
// (cover_small / cover_medium / cover_big). Se mantiene esa forma.

function normalizeAlbum(album) {
  if (!album) return null;
  // Spotify ordena las imágenes de mayor a menor (640, 300, 64)
  const images = album.images || [];
  const big = images[0]?.url || null;
  const medium = images[1]?.url || big;
  const small = images[images.length - 1]?.url || medium;
  return {
    id: album.id,
    name: album.name,
    cover_small: small,
    cover_medium: medium,
    cover_big: big,
    release_date: album.release_date || null,
  };
}

function normalizeTrack(t) {
  return {
    id: t.id,
    uri: t.uri,
    name: t.name,
    artists: (t.artists || []).map((a) => a.name).join(', '),
    album: normalizeAlbum(t.album),
    duration_ms: t.duration_ms,
  };
}

// ── Playlists ────────────────────────────────────────────────────────────────

function parseSpotifyPlaylistId(input) {
  if (typeof input !== 'string') return null;
  const u = input.trim();
  const fromUri = u.match(/^spotify:playlist:([A-Za-z0-9]+)$/);
  if (fromUri) return fromUri[1];
  // open.spotify.com/playlist/ID y open.spotify.com/intl-es/playlist/ID
  const fromUrl = u.match(/open\.spotify\.com\/(?:[a-z-]+\/)?playlist\/([A-Za-z0-9]+)/);
  if (fromUrl) return fromUrl[1];
  if (/^[A-Za-z0-9]{22}$/.test(u)) return u;
  return null;
}

/**
 * Playlists del usuario que se pueden usar para jugar. Desde febrero de 2026, en
 * Development Mode Spotify sólo devuelve las canciones de playlists propias o
 * colaborativas, así que las seguidas de otros usuarios se descartan.
 */
async function fetchMyPlaylists(user) {
  const accessToken = await getValidAccessToken(user);
  const all = [];
  let url = '/me/playlists';
  let params = { limit: 50 };
  while (url && all.length < 500) {
    const data = await spotifyGet(accessToken, url, params);
    all.push(...(data.items || []).filter(Boolean));
    url = data.next;
    params = undefined;
  }
  return all
    .filter((p) => p.owner?.id === user.spotifyId || p.collaborative)
    .map((p) => ({
      id: p.id,
      name: p.name,
      image: p.images?.[p.images.length > 1 ? 1 : 0]?.url || p.images?.[0]?.url || null,
      trackCount: p.items?.total ?? p.tracks?.total ?? null,
      url: p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`,
    }));
}

async function fetchPlaylistTracks(user, playlistId) {
  const accessToken = await getValidAccessToken(user);
  const tracks = [];
  let url = `/playlists/${playlistId}/items`;
  let params = { limit: 50, market: 'from_token' };

  try {
    while (url && tracks.length < MAX_PLAYLIST_TRACKS) {
      const data = await spotifyGet(accessToken, url, params);
      if (!data.items) {
        // Spotify devuelve sólo metadatos si la playlist no es tuya
        throw spotifyError('Only playlists you own or collaborate on can be used', 403, 'ACCESS_DENIED');
      }
      for (const entry of data.items) {
        const t = entry?.item ?? entry?.track;
        if (!t || t.type !== 'track' || t.is_local || !t.id) continue;
        if (t.is_playable === false) continue;
        tracks.push(normalizeTrack(t));
      }
      url = data.next;
      params = undefined;
    }
  } catch (err) {
    if (err.isSpotifyError) throw err;
    const status = err.response?.status;
    if (status === 403 || status === 404) {
      throw spotifyError('Playlist not found or not yours. Use one of your own playlists.', status, 'ACCESS_DENIED');
    }
    throw err;
  }

  return tracks;
}

// ── Búsqueda ─────────────────────────────────────────────────────────────────

async function searchTracks(user, q, limit = 5) {
  const accessToken = await getValidAccessToken(user);
  const data = await spotifyGet(accessToken, '/search', {
    q,
    type: 'track',
    limit: Math.min(limit, 10), // máximo 10 en Development Mode
    market: 'from_token',
  });
  return (data.tracks?.items || []).filter(Boolean).map(normalizeTrack);
}

// ── Reproducción ─────────────────────────────────────────────────────────────

async function pickDevice(accessToken) {
  const { devices = [] } = await spotifyGet(accessToken, '/me/player/devices');
  const usable = devices.filter((d) => !d.is_restricted && d.id);
  return usable.find((d) => d.is_active) || usable[0] || null;
}

/**
 * Reproduce una canción. Sin deviceId (p. ej. en móvil, donde no hay Web Playback
 * SDK) usa el dispositivo activo del usuario o el primero disponible (Spotify Connect).
 */
async function playTrack(user, { uri, deviceId, positionMs }) {
  const accessToken = await getValidAccessToken(user);

  let targetId = deviceId;
  if (!targetId) {
    const device = await pickDevice(accessToken);
    if (!device) {
      throw spotifyError('No Spotify device available. Open Spotify on this device and try again.', 404, 'NO_DEVICE');
    }
    targetId = device.id;
  }

  const body = { uris: [uri] };
  if (Number.isFinite(positionMs) && positionMs >= 0) body.position_ms = Math.floor(positionMs);

  try {
    await axios.put(`${API}/me/player/play`, body, {
      headers: { Authorization: `Bearer ${accessToken}` },
      params: { device_id: targetId },
    });
  } catch (err) {
    if (err.response?.status === 404) {
      throw spotifyError('Spotify device not found. Reload the page or open Spotify.', 404, 'NO_DEVICE');
    }
    throw err;
  }
  return { deviceId: targetId };
}

async function pausePlayback(user, { deviceId } = {}) {
  const accessToken = await getValidAccessToken(user);
  try {
    await axios.put(`${API}/me/player/pause`, {}, {
      headers: { Authorization: `Bearer ${accessToken}` },
      params: deviceId ? { device_id: deviceId } : undefined,
    });
  } catch (err) {
    // 403/404 cuando ya está pausado o no hay dispositivo: no es un error para el juego
    if (![403, 404].includes(err.response?.status)) throw err;
  }
}

module.exports = {
  exchangeCode,
  tokenFields,
  getValidAccessToken,
  normalizeTrack,
  parseSpotifyPlaylistId,
  fetchMyPlaylists,
  fetchPlaylistTracks,
  searchTracks,
  playTrack,
  pausePlayback,
};
