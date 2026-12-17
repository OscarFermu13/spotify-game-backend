const Anthropic = require('@anthropic-ai/sdk');
const { z } = require('zod');
const { betaZodOutputFormat } = require('@anthropic-ai/sdk/helpers/beta/zod');
const { cleanTitle } = require('../utils/titles');

const MODEL = 'claude-opus-5-5';

const HintsSchema = z.object({
  hints: z.array(z.object({
    id: z.string(),
    hint: z.string(),
  })),
});

const SYSTEM = `You write clues for a music guessing game played at a party.
For each song title, rephrase it in the SAME language as the title, using different words with the same meaning, so players can recognise the song by thinking about it.
Example: "Licencia para matar" → "Permiso para asesinar". "Highway to Hell" → "Motorway to the Underworld".
Rules:
- Same language as the original title. Never translate it to another language.
- Do not reuse any meaningful word from the title (articles and short prepositions are fine).
- Keep it about as short as the title.
- For names or invented words with no synonyms (e.g. "Despacito", "Roxanne"), give a short indirect description in the title's language instead.
Return one hint for every id you receive.`;

let client;
function getClient() {
  if (!client) client = new Anthropic();
  return client;
}

/**
 * Títulos dichos con otras palabras, en el mismo idioma: { [trackId]: hint }.
 * Si la llamada falla, devuelve {} y el juego simplemente se salta esa pista.
 */
async function generateTitleHints(tracks) {
  if (!tracks.length) return {};
  const input = tracks.map((t) => ({ id: t.id, title: cleanTitle(t.name), artist: t.artists }));

  try {
    const response = await getClient().beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(HintsSchema) },
      system: SYSTEM,
      messages: [{ role: 'user', content: JSON.stringify(input) }],
    });

    if (response.stop_reason === 'refusal' || !response.parsed_output) {
      console.warn('[titleHints] no hints:', response.stop_reason);
      return {};
    }
    const byId = {};
    for (const { id, hint } of response.parsed_output.hints) {
      const original = input.find((t) => t.id === id)?.title;
      if (original && hint.trim() && hint.trim().toLowerCase() !== original.toLowerCase()) {
        byId[id] = hint.trim();
      }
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
