jest.mock('../../services/lyrics', () => ({
    ...jest.requireActual('../../services/lyrics'),
    fetchLyrics: jest.fn(),
}));
jest.mock('../../services/titleHints', () => ({ generateTitleHints: jest.fn() }));

const { fetchLyrics } = require('../../services/lyrics');
const { generateTitleHints } = require('../../services/titleHints');
const { buildClues } = require('../../services/clues');

describe('buildClues', () => {
    it('pide las letras de 5 en 5 y conserva el orden', async () => {
        let active = 0;
        let peak = 0;
        fetchLyrics.mockImplementation(async ({ name }) => {
            peak = Math.max(peak, ++active);
            await new Promise((resolve) => setImmediate(resolve));
            active--;
            return { lines: [{ ms: null, text: `Una frase cualquiera de ${name}` }] };
        });
        generateTitleHints.mockResolvedValue({});
        const tracks = Array.from({ length: 50 }, (_, i) => ({ id: `t${i}`, name: `${i}`, artists: 'X', duration_ms: 200_000 }));

        const clues = await buildClues(tracks, 10_000);

        expect(peak).toBe(5);
        tracks.forEach((t) => expect(clues[t.id].lyricLine).toMatch(new RegExp(` ${t.name}$`)));
        fetchLyrics.mockReset();
    });

    it('combina letra, inicio del fragmento y pista del título; cada pista es opcional', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        fetchLyrics
            .mockResolvedValueOnce({ lines: [{ ms: 70_000, text: 'Una línea que no dice el título' }] })
            .mockResolvedValueOnce(null)
            .mockRejectedValueOnce(new Error('timeout'));
        generateTitleHints.mockResolvedValue({ a: 'Pista A' });

        const clues = await buildClues([
            { id: 'a', name: 'Canción A', artists: 'X', duration_ms: 200_000 },
            { id: 'b', name: 'Canción B', artists: 'Y', duration_ms: 100_000 },
            { id: 'c', name: 'Canción C', artists: 'Z', duration_ms: 100_000 },
        ]);

        expect(clues.a).toEqual({ lyricLine: 'Una línea que no dice el título', clipStartMs: 70_000, titleHint: 'Pista A' });
        expect(clues.b).toEqual({ lyricLine: null, clipStartMs: 35_000, titleHint: null });
        expect(clues.c).toEqual({ lyricLine: null, clipStartMs: 35_000, titleHint: null });
        console.warn.mockRestore();
    });
});
