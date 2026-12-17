const mockParse = jest.fn();

jest.mock('@anthropic-ai/sdk', () => {
    class APIError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
    class AuthenticationError extends APIError {}
    class RateLimitError extends APIError {}
    class Anthropic {
        constructor() { this.beta = { messages: { parse: mockParse } }; }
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
        expect(params.model).toBe('claude-opus-5-5');
        expect(params.fallbacks).toBe('default');
        expect(JSON.parse(params.messages[0].content)[0]).toEqual({ id: 't1', title: 'Licencia para matar', artist: 'Artista' });
    });

    it('descarta pistas vacías o iguales al título', async () => {
        mockParse.mockResolvedValue({
            stop_reason: 'end_turn',
            parsed_output: { hints: [{ id: 't1', hint: 'licencia para matar' }, { id: 't2', hint: '  ' }] },
        });
        expect(await generateTitleHints(tracks)).toEqual({});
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

    it('no llama a la API sin canciones', async () => {
        expect(await generateTitleHints([])).toEqual({});
        expect(mockParse).not.toHaveBeenCalled();
    });
});
