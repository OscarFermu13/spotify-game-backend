const Anthropic = require('@anthropic-ai/sdk');
const { z } = require('zod');
const { zodOutputFormat } = require('@anthropic-ai/sdk/helpers/zod');
const { cleanTitle, normalize, significantWords } = require('../utils/titles');

const MODEL = 'claude-haiku-5-5';

// Con muchas canciones, una sola petición tardaría demasiado y podría cortarse
const BATCH_SIZE = 10;

const HintsSchema = z.object({
  hints: z.array(z.object({
    id: z.string(),
    // Se pide el idioma primero para que la pista se escriba en ese mismo idioma
    language: z.string(),
    hint: z.string(),
  })),
});

const SYSTEM = `You write clues for a music guessing game played at a party.
For each song title, say the same title with different words (synonyms), so players can work out the song.

Work per title:
1. "language": the language the TITLE is written in (e.g. "English", "Spanish"). Decide from the title itself, not from the other titles.
2. "hint": the title rephrased IN THAT SAME LANGUAGE.

Rules:
- Never translate. An English title gets an English hint; a Spanish title gets a Spanish hint.
- Replace every meaningful word with a synonym; do not reuse any word of the title (articles and short prepositions are fine).
- At most 2 words longer than the title.
- For names or invented words with no synonyms, give a very short indirect description, also in the title's language.

Examples:
- "Licencia para matar" → Spanish → "Permiso para asesinar"
- "Highway to Hell" → English → "Motorway to the Underworld"
- "Corazón espinado" → Spanish → "Pecho con púas"
- "Mr. Brightside" → English → "Sir Sunny Half"
- "Despacito" → Spanish → "Muy lentamente"
- "Roxanne" → English → "A girl's name with an X"`;

let client;
function getClient() {
  if (!client) client = new Anthropic();
  return client;
}

/** Palabras del título (de 4+ letras) que la pista repite, p. ej. "Corazón Roto" → ["corazon"]. */
function reusedWords(title, hint) {
  const hintWords = new Set(normalize(hint).split(' '));
  return significantWords(title).filter((w) => hintWords.has(w));
}

async function requestHints(input, feedback) {
  const content = feedback
    ? `${JSON.stringify(input)}\n\nYour previous hints reused words from the title: ${feedback}. Write new hints without those words.`
    : JSON.stringify(input);
  // Haiku 5.5 no tiene fallback en el servidor: si rechaza, se salta la pista
  const response = await getClient().messages.parse({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: 'medium', format: zodOutputFormat(HintsSchema) },
    system: SYSTEM,
    messages: [{ role: 'user', content }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) {
    console.warn('[titleHints] no hints:', response.stop_reason);
    return [];
  }
  return response.parsed_output.hints;
}

/**
 * Títulos dichos con otras palabras, en el mismo idioma: { [trackId]: hint }.
 * Las pistas que repiten palabras del título se piden otra vez (una sola vez);
 * si siguen fallando se descartan. Se piden en grupos en paralelo: si uno falla,
 * el juego se salta esa pista sólo en las canciones de ese grupo.
 */
async function generateTitleHints(tracks) {
  const batches = [];
  for (let i = 0; i < tracks.length; i += BATCH_SIZE) batches.push(tracks.slice(i, i + BATCH_SIZE));
  return Object.assign({}, ...await Promise.all(batches.map(hintsForBatch)));
}

async function hintsForBatch(tracks) {
  const input = tracks.map((t) => ({ id: t.id, title: cleanTitle(t.name), artist: t.artists }));
  const titleOf = Object.fromEntries(input.map((t) => [t.id, t.title]));

  const accept = (hints, byId) => {
    const rejected = [];
    for (const { id, hint } of hints) {
      const title = titleOf[id];
      const text = hint?.trim();
      if (!title || !text || normalize(text) === normalize(title)) continue;
      const reused = reusedWords(title, text);
      if (reused.length) rejected.push({ id, hint: text, reused });
      else byId[id] = text;
    }
    return rejected;
  };

  try {
    const byId = {};
    const rejected = accept(await requestHints(input), byId);
    if (rejected.length) {
      const retryInput = input.filter((t) => rejected.some((r) => r.id === t.id));
      const feedback = rejected.map((r) => `"${r.hint}" reuses ${r.reused.join(', ')}`).join('; ');
      accept(await requestHints(retryInput, feedback), byId);
    }
    return byId;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      console.error('[titleHints] Claude API credentials missing or invalid (ANTHROPIC_API_KEY)');
    } else if (err instanceof Anthropic.RateLimitError) {
      console.error('[titleHints] rate limited');
    } else if (err instanceof Anthropic.APIError) {
      console.error(`[titleHints] API error ${err.status}:`, err.message);
    } else {
      console.error('[titleHints] failed:', err.message);
    }
    return {};
  }
}

module.exports = { generateTitleHints, MODEL };
