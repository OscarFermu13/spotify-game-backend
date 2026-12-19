const mockParse = jest.fn();

jest.mock('@anthropic-ai/sdk', () => {
    class APIError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
    class AuthenticationError extends APIError {}
    class RateLimitError extends APIError {}
    class Anthropic {
        constructor() { this.messages = { parse: mockParse }; }
    }
    Object.assign(Anthropic, { APIError, AuthenticationError, RateLimitError });
    return Anthropic;
});

const Anthropic = require('@anthropic-ai/sdk');
const { generateTitleHints } = require('../../services/titleHints');

beforeEach(() => mockParse.mockReset());

const tracks = [
    { id: 't1', name: 'Licencia para matar - Remastered', artists: 'Artista' },
    { id: 't2', name: 'Roxanne', artists: 'The Police' },
];

describe('generateTitleHints', () => {
    it('envía los títulos limpios y devuelve las pistas por id', async () => {
        mockParse.mockResolvedValue({
            stop_reason: 'end_turn',
            parsed_output: { hints: [{ id: 't1', hint: 'Permiso para asesinar' }, { id: 't2', hint: 'Una chica de la calle' }] },
        });

        const hints = await generateTitleHints(tracks);

        expect(hints).toEqual({ t1: 'Permiso para asesinar', t2: 'Una chica de la calle' });
        const params = mockParse.mock.calls[0][0];
        expect(params.model).toBe('claude-haiku-5-5');
        expect(params.output_config.effort).toBe('medium');
        expect(JSON.parse(params.messages[0].content)[0]).toEqual({ id: 't1', title: 'Licencia para matar', artist: 'Artista' });
    });

    it('descarta pistas vacías o iguales al título', async () => {
        mockParse.mockResolvedValue({
            stop_reason: 'end_turn',
            parsed_output: { hints: [{ id: 't1', hint: 'licencia para matar' }, { id: 't2', hint: '  ' }] },
        });
        expect(await generateTitleHints(tracks)).toEqual({});
    });

    it('vuelve a pedir sólo las pistas que repiten palabras del título', async () => {
        mockParse
            .mockResolvedValueOnce({
                stop_reason: 'end_turn',
                parsed_output: { hints: [
                    { id: 't1', language: 'Spanish', hint: 'Licencia para asesinar' },
                    { id: 't2', language: 'English', hint: 'A street girl' },
                ] },
            })
            .mockResolvedValueOnce({
                stop_reason: 'end_turn',
                parsed_output: { hints: [{ id: 't1', language: 'Spanish', hint: 'Permiso para asesinar' }] },
            });

        const hints = await generateTitleHints(tracks);

        expect(hints).toEqual({ t1: 'Permiso para asesinar', t2: 'A street girl' });
        const retry = mockParse.mock.calls[1][0].messages[0].content;
        expect(JSON.parse(retry.split('\n\n')[0]).map((t) => t.id)).toEqual(['t1']);
        expect(retry).toContain('reuses licencia');
    });

    it('descarta la pista si al reintentar sigue repitiendo palabras', async () => {
        mockParse.mockResolvedValue({
            stop_reason: 'end_turn',
            parsed_output: { hints: [{ id: 't1', language: 'Spanish', hint: 'Licencia para asesinar' }] },
        });
        expect(await generateTitleHints(tracks)).toEqual({});
        expect(mockParse).toHaveBeenCalledTimes(2);
    });

    it('devuelve {} si el modelo rechaza la petición', async () => {
        mockParse.mockResolvedValue({ stop_reason: 'refusal', parsed_output: null });
        expect(await generateTitleHints(tracks)).toEqual({});
    });

    it('devuelve {} si falla la API (p. ej. sin API key)', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        mockParse.mockRejectedValue(new Anthropic.AuthenticationError(401, 'invalid x-api-key'));
        expect(await generateTitleHints(tracks)).toEqual({});
        console.error.mockRestore();
    });

    it('pide las pistas en grupos de 10; si uno falla conserva los demás', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        const many = Array.from({ length: 25 }, (_, i) => ({ id: `t${i}`, name: `Roxanne ${i}`, artists: 'X' }));
        mockParse.mockImplementation(async ({ messages }) => {
            const input = JSON.parse(messages[0].content);
            if (input[0].id === 't10') throw new Error('respuesta cortada');
            return { stop_reason: 'end_turn', parsed_output: { hints: input.map((t) => ({ id: t.id, hint: 'A street girl' })) } };
        });

        const hints = await generateTitleHints(many);

        expect(mockParse).toHaveBeenCalledTimes(3);
        expect(Object.keys(hints)).toHaveLength(15);
        expect(hints).toHaveProperty('t24');
        expect(hints).not.toHaveProperty('t10');
        console.error.mockRestore();
    });

    it('no llama a la API sin canciones', async () => {
        expect(await generateTitleHints([])).toEqual({});
        expect(mockParse).not.toHaveBeenCalled();
    });
});
