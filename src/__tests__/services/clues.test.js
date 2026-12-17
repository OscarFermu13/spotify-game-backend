jest.mock('../../services/lyrics', () => ({
    ...jest.requireActual('../../services/lyrics'),
    fetchLyrics: jest.fn(),
}));
jest.mock('../../services/titleHints', () => ({ generateTitleHints: jest.fn() }));

const { fetchLyrics } = require('../../services/lyrics');
const { generateTitleHints } = require('../../services/titleHints');
const { buildClues } = require('../../services/clues');

describe('buildClues', () => {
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
