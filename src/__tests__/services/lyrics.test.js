jest.mock('axios');

const axios = require('axios');
const { fetchLyrics, pickLyricLine, pickClipStart, parseSynced } = require('../../services/lyrics');

beforeEach(() => jest.clearAllMocks());

const SYNCED = [
    '[00:10.50] Primera línea de la canción',
    '[00:20.00] Licencia para matar, eso dijo',
    '[01:05.00] Una línea en mitad del tema',
    '[01:10.00] Otra línea bastante normal aquí',
    '[01:15.00] Licencia para matar, eso dijo',
    '[02:50.00] Final de la canción entera',
].join('\n');

describe('parseSynced', () => {
    it('convierte las marcas de tiempo a ms y descarta líneas vacías', () => {
        const lines = parseSynced('[00:10.50] Hola\n[01:02.00]\n[02:00.25] Adiós');
        expect(lines).toEqual([{ ms: 10500, text: 'Hola' }, { ms: 120250, text: 'Adiós' }]);
    });
});

describe('pickLyricLine', () => {
    const lines = parseSynced(SYNCED);

    it('nunca elige una línea con palabras del título', () => {
        for (let i = 0; i < 20; i++) {
            const line = pickLyricLine(lines, 'Licencia para matar', () => i / 20);
            expect(line.text).not.toMatch(/licencia|matar/i);
        }
    });

    it('descarta líneas demasiado cortas', () => {
        expect(pickLyricLine([{ ms: 0, text: 'Oh oh' }], 'X')).toBeNull();
    });

    it('devuelve null si no hay candidatas', () => {
        expect(pickLyricLine([{ ms: 0, text: 'Licencia para matar siempre' }], 'Licencia para matar')).toBeNull();
    });
});

describe('pickClipStart', () => {
    const lines = parseSynced(SYNCED);

    it('empieza en una línea cantada a partir del 30 % de la canción', () => {
        // 200 s → a partir de 60 s; la primera es la de 65 s (menos 300 ms de margen)
        expect(pickClipStart(lines, 200_000, null)).toBe(64_700);
    });

    it('evita la línea que se muestra como pista', () => {
        expect(pickClipStart(lines, 200_000, { text: 'Una línea en mitad del tema' })).toBe(69_700);
    });

    it('sin letra sincronizada usa el 35 % de la duración', () => {
        expect(pickClipStart([{ ms: null, text: 'x' }], 200_000, null)).toBe(70_000);
        expect(pickClipStart(null, 100_000, null)).toBe(35_000);
    });

    it('deja sitio para el fragmento largo de la partida', () => {
        const late = [{ ms: 175_000, text: 'Una línea casi al final' }];
        expect(pickClipStart(late, 200_000, null, 10_000)).toBe(174_700);
        // Con 30 s no cabe desde ahí: vuelve al 35 %
        expect(pickClipStart(late, 200_000, null, 30_000)).toBe(70_000);
        // Canción corta: ni el 35 % deja sitio
        expect(pickClipStart(null, 40_000, null, 30_000)).toBe(8_000);
    });
});

describe('fetchLyrics', () => {
    const track = { name: 'Licencia para matar - Remastered', artists: 'Artista Uno, Otro', durationMs: 200_000 };

    it('busca con el título limpio, el primer artista y la duración', async () => {
        axios.get.mockResolvedValue({ data: { syncedLyrics: SYNCED } });
        const result = await fetchLyrics(track);
        expect(axios.get.mock.calls[0][1].params).toEqual({ track_name: 'Licencia para matar', artist_name: 'Artista Uno', duration: 200 });
        expect(result.lines[0]).toEqual({ ms: 10500, text: 'Primera línea de la canción' });
    });

    it('usa la letra sin sincronizar si no hay sincronizada', async () => {
        axios.get.mockResolvedValue({ data: { plainLyrics: 'Uno\n\nDos' } });
        expect((await fetchLyrics(track)).lines).toEqual([{ ms: null, text: 'Uno' }, { ms: null, text: 'Dos' }]);
    });

    it('con 429 espera lo que indica Retry-After y reintenta', async () => {
        axios.get
            .mockRejectedValueOnce({ response: { status: 429, headers: { 'retry-after': '0' } } })
            .mockResolvedValueOnce({ data: { plainLyrics: 'Uno' } });
        expect((await fetchLyrics(track)).lines).toEqual([{ ms: null, text: 'Uno' }]);
        expect(axios.get).toHaveBeenCalledTimes(2);
    });

    it('con 429 continuos acaba fallando', async () => {
        const limited = { response: { status: 429, headers: { 'retry-after': '0' } } };
        for (let i = 0; i < 6; i++) axios.get.mockRejectedValueOnce(limited);
        await expect(fetchLyrics(track)).rejects.toBe(limited);
        expect(axios.get).toHaveBeenCalledTimes(6);
    });

    it('con 404 hace una búsqueda y elige la duración más parecida', async () => {
        axios.get
            .mockRejectedValueOnce({ response: { status: 404 } })
            .mockResolvedValueOnce({
                data: [
                    { duration: 150, plainLyrics: 'Lejos' },
                    { duration: 199, plainLyrics: 'Cerca' },
                    { duration: 200 },
                ],
            });
        const result = await fetchLyrics(track);
        expect(axios.get.mock.calls[1][0]).toContain('/search');
        expect(result.lines[0].text).toBe('Cerca');
    });

    it('devuelve null para instrumentales', async () => {
        axios.get.mockResolvedValue({ data: { instrumental: true } });
        expect(await fetchLyrics(track)).toBeNull();
    });

    it('propaga errores que no son 404', async () => {
        axios.get.mockRejectedValue({ response: { status: 500 } });
        await expect(fetchLyrics(track)).rejects.toBeDefined();
    });
});
