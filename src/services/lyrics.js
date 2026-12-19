const axios = require('axios');
const { cleanTitle, normalize, significantWords } = require('../utils/titles');

// LRCLIB: base de datos de letras abierta y gratuita, sin API key
const LRCLIB = 'https://lrclib.net/api';
const HEADERS = { 'User-Agent': 'MelodIQ/1.0 (music guessing game)' };
const TIMEOUT_MS = 8000;
const MAX_RETRIES = 5;

/** GET a LRCLIB. Si limita las peticiones (429), espera lo que indique Retry-After y reintenta. */
async function lrclibGet(path, params) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await axios.get(`${LRCLIB}${path}`, { params, headers: HEADERS, timeout: TIMEOUT_MS });
    } catch (err) {
      if (err.response?.status !== 429 || attempt >= MAX_RETRIES) throw err;
      const seconds = Number(err.response.headers?.['retry-after'] ?? 1);
      const waitMs = Number.isFinite(seconds) ? Math.min(seconds, 5) * 1000 : 1000;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}

function parseSynced(synced) {
  if (!synced) return [];
  return synced.split('\n').map((line) => {
    const m = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (!m) return null;
    return { ms: Math.round((Number(m[1]) * 60 + Number(m[2])) * 1000), text: m[3].trim() };
  }).filter((l) => l && l.text);
}

/** Letra de una canción: { lines: [{ ms|null, text }] } o null si no se encuentra. */
async function fetchLyrics({ name, artists, durationMs }) {
  const trackName = cleanTitle(name);
  const artistName = (artists || '').split(',')[0].trim();
  const duration = Math.round((durationMs || 0) / 1000);

  let record = null;
  try {
    const { data } = await lrclibGet('/get', { track_name: trackName, artist_name: artistName, ...(duration ? { duration } : {}) });
    record = data;
  } catch (err) {
    if (err.response?.status !== 404) throw err;
    // Búsqueda más laxa: la duración o el álbum no coinciden exactamente
    const { data } = await lrclibGet('/search', { track_name: trackName, artist_name: artistName });
    const candidates = (data || []).filter((r) => r.plainLyrics || r.syncedLyrics);
    record = candidates.sort((a, b) => Math.abs((a.duration || 0) - duration) - Math.abs((b.duration || 0) - duration))[0] || null;
  }

  if (!record || record.instrumental) return null;
  const synced = parseSynced(record.syncedLyrics);
  if (synced.length) return { lines: synced };
  const plain = (record.plainLyrics || '').split('\n').map((t) => t.trim()).filter(Boolean);
  return plain.length ? { lines: plain.map((text) => ({ ms: null, text })) } : null;
}

/**
 * Elige una línea que no delate el título: sin palabras del título, de longitud
 * razonable y que no se repita (los estribillos suelen contener el título).
 */
function pickLyricLine(lines, title, random = Math.random) {
  const titleWords = significantWords(title);
  const counts = new Map();
  for (const l of lines) counts.set(normalize(l.text), (counts.get(normalize(l.text)) || 0) + 1);

  const ok = (l) => {
    const n = normalize(l.text);
    return l.text.length >= 15 && l.text.length <= 90
      && !titleWords.some((w) => n.split(' ').includes(w))
      && !/^\(.*\)$|^\[.*\]$/.test(l.text);
  };
  let candidates = lines.filter((l) => ok(l) && counts.get(normalize(l.text)) === 1);
  if (!candidates.length) candidates = lines.filter(ok);
  if (!candidates.length) return null;
  return candidates[Math.floor(random() * candidates.length)];
}

/**
 * Dónde empiezan los fragmentos: en una línea cantada a partir del
 * 30 % de la canción (para que haya voz), distinta de la línea de la pista.
 * Sin letra sincronizada, al 35 % de la duración. Siempre deja sitio para el
 * fragmento más largo (longClipMs) más 2 s de margen.
 */
function pickClipStart(lines, durationMs, lyricLine, longClipMs = 10_000) {
  const to = Math.max(0, (durationMs || 0) - longClipMs - 2000);
  const fallback = Math.min(to, Math.round((durationMs || 0) * 0.35));
  const synced = (lines || []).filter((l) => l.ms != null);
  if (!synced.length || !durationMs) return fallback;
  const from = durationMs * 0.3;
  const line = synced.find((l) => l.ms >= from && l.ms <= to && l.text !== lyricLine?.text);
  return line ? Math.max(0, line.ms - 300) : fallback;
}

module.exports = { fetchLyrics, pickLyricLine, pickClipStart, parseSynced };
