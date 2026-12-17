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

// Palabras funcionales de 4+ letras que no delatan nada
const STOPWORDS = new Set([
  'para', 'como', 'pero', 'porque', 'cuando', 'donde', 'sobre', 'entre', 'hasta', 'desde',
  'hacia', 'sino', 'tras', 'todo', 'toda', 'todos', 'todas', 'esta', 'este', 'esto', 'estos', 'estas',
  'with', 'from', 'that', 'this', 'your', 'into', 'over', 'when', 'what', 'there', 'their', 'they',
  'have', 'been', 'will', 'just', 'than', 'then', 'about', 'upon', 'onto',
]);

// Palabras del título que delatarían la canción (se ignoran las cortas y las funcionales)
function significantWords(title) {
  return normalize(cleanTitle(title)).split(' ').filter((w) => w.length >= 4 && !STOPWORDS.has(w));
}

module.exports = { cleanTitle, normalize, significantWords };
