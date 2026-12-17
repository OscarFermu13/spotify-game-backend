// Limpieza de títulos de Spotify: "Bohemian Rhapsody - Remastered 2011" → "Bohemian Rhapsody"
const SUFFIX_RE = /\s+-\s+.*(remaster|version|versión|live|en vivo|edit|mix|mono|stereo|acoustic|acústic|radio|from|feat|deluxe|bonus|single|demo|instrumental).*$/i;
const PAREN_RE = /\s*[([](?:feat\.?|ft\.?|with|con|remaster|remastered|\d{4} remaster|live|en vivo|radio edit|versión|version|from)[^)\]]*[)\]]/gi;

function cleanTitle(title) {
  if (!title) return '';
  return title.replace(PAREN_RE, '').replace(SUFFIX_RE, '').trim() || title.trim();
}

function normalize(text) {
  return (text || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Palabras del título que delatarían la canción (se ignoran las muy cortas)
function significantWords(title) {
  return normalize(cleanTitle(title)).split(' ').filter((w) => w.length >= 4);
}

module.exports = { cleanTitle, normalize, significantWords };
