const { fetchLyrics, pickLyricLine, pickClipStart } = require('./lyrics');
const { generateTitleHints } = require('./titleHints');

// LRCLIB limita las ráfagas de peticiones: se piden pocas letras a la vez
const LYRICS_CONCURRENCY = 5;

/** Como Promise.allSettled(tracks.map(fetchLyrics)), con pocas peticiones a la vez. */
async function fetchAllLyrics(tracks) {
  const results = new Array(tracks.length);
  let next = 0;
  const worker = async () => {
    while (next < tracks.length) {
      const i = next++;
      const t = tracks[i];
      [results[i]] = await Promise.allSettled([
        fetchLyrics({ name: t.name, artists: t.artists, durationMs: t.duration_ms }),
      ]);
    }
  };
  await Promise.all(Array.from({ length: LYRICS_CONCURRENCY }, worker));
  return results;
}

/**
 * Prepara las pistas de cada canción para el modo "pistas":
 * { [trackId]: { lyricLine, clipStartMs, titleHint } }.
 * longClipMs es la duración del fragmento más largo de la partida.
 * Cada pista es opcional: si falta, el juego se la salta.
 */
async function buildClues(tracks, longClipMs) {
  const [lyricsResults, hints] = await Promise.all([
    fetchAllLyrics(tracks),
    generateTitleHints(tracks),
  ]);

  const clues = {};
  tracks.forEach((t, i) => {
    const lyrics = lyricsResults[i].status === 'fulfilled' ? lyricsResults[i].value : null;
    if (lyricsResults[i].status === 'rejected') {
      console.warn(`[clues] lyrics failed for "${t.name}":`, lyricsResults[i].reason?.message);
    }
    const line = lyrics ? pickLyricLine(lyrics.lines, t.name) : null;
    clues[t.id] = {
      lyricLine: line?.text || null,
      clipStartMs: pickClipStart(lyrics?.lines, t.duration_ms, line, longClipMs),
      titleHint: hints[t.id] || null,
    };
  });
  return clues;
}

module.exports = { buildClues };
