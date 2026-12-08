jest.mock('../../prisma/client', () => require('../mocks/prisma'));
jest.mock('axios');

const axios = require('axios');
const prismaMock = require('../mocks/prisma');
const { encrypt, decrypt } = require('../../utils/tokenCrypto');
const spotify = require('../../services/spotify');

beforeEach(() => jest.clearAllMocks());

function userWithToken(overrides = {}) {
    return {
        id: 'cluser123456789abcdefgh',
        spotifyId: 'me',
        accessToken: encrypt('valid-access'),
        refreshToken: encrypt('valid-refresh'),
        tokenExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
        ...overrides,
    };
}

function spotifyTrack(id, overrides = {}) {
    return {
        type: 'track',
        id,
        uri: `spotify:track:${id}`,
        name: `Song ${id}`,
        artists: [{ name: 'A' }, { name: 'B' }],
        album: {
            id: 'alb',
            name: 'Album',
            release_date: '1999-05-01',
            images: [{ url: 'big.jpg' }, { url: 'medium.jpg' }, { url: 'small.jpg' }],
        },
        duration_ms: 200000,
        is_local: false,
        ...overrides,
    };
}

describe('parseSpotifyPlaylistId', () => {
    it.each([
        ['https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc', '37i9dQZF1DXcBWIGoYBM5M'],
        ['https://open.spotify.com/intl-es/playlist/37i9dQZF1DXcBWIGoYBM5M', '37i9dQZF1DXcBWIGoYBM5M'],
        ['spotify:playlist:37i9dQZF1DXcBWIGoYBM5M', '37i9dQZF1DXcBWIGoYBM5M'],
        ['37i9dQZF1DXcBWIGoYBM5M', '37i9dQZF1DXcBWIGoYBM5M'],
        ['https://deezer.com/playlist/123', null],
        ['https://example.com/track/abc', null],
        [undefined, null],
    ])('%s → %s', (input, expected) => {
        expect(spotify.parseSpotifyPlaylistId(input)).toBe(expected);
    });
});

describe('normalizeTrack', () => {
    it('convierte la forma de Spotify a la forma que usa el juego', () => {
        expect(spotify.normalizeTrack(spotifyTrack('t1'))).toEqual({
            id: 't1',
            uri: 'spotify:track:t1',
            name: 'Song t1',
            artists: 'A, B',
            album: {
                id: 'alb',
                name: 'Album',
                cover_small: 'small.jpg',
                cover_medium: 'medium.jpg',
                cover_big: 'big.jpg',
                release_date: '1999-05-01',
            },
            duration_ms: 200000,
        });
    });
});

describe('getValidAccessToken', () => {
    it('devuelve el token guardado si no ha caducado', async () => {
        const token = await spotify.getValidAccessToken(userWithToken());
        expect(token).toBe('valid-access');
        expect(axios.post).not.toHaveBeenCalled();
    });

    it('refresca el token si ha caducado y lo guarda cifrado', async () => {
        axios.post.mockResolvedValue({ data: { access_token: 'new-access', expires_in: 3600 } });
        prismaMock.user.update.mockResolvedValue({});
        const user = userWithToken({ tokenExpiresAt: new Date(Date.now() - 1000) });

        const token = await spotify.getValidAccessToken(user);

        expect(token).toBe('new-access');
        const body = new URLSearchParams(axios.post.mock.calls[0][1]);
        expect(body.get('grant_type')).toBe('refresh_token');
        expect(body.get('refresh_token')).toBe('valid-refresh');
        const saved = prismaMock.user.update.mock.calls[0][0].data;
        expect(decrypt(saved.accessToken)).toBe('new-access');
        expect(saved.refreshToken).toBeUndefined(); // se conserva el anterior
    });

    it('refresca si no hay fecha de caducidad (usuarios antiguos)', async () => {
        axios.post.mockResolvedValue({ data: { access_token: 'new-access', expires_in: 3600 } });
        prismaMock.user.update.mockResolvedValue({});
        await spotify.getValidAccessToken(userWithToken({ tokenExpiresAt: null }));
        expect(axios.post).toHaveBeenCalled();
    });

    it('lanza 401 si no hay refresh token', async () => {
        await expect(spotify.getValidAccessToken({ id: 'u', refreshToken: null }))
            .rejects.toMatchObject({ status: 401, code: 'NO_SPOTIFY_TOKEN' });
    });

    it('limpia los tokens y lanza 401 si el refresh token fue revocado', async () => {
        axios.post.mockRejectedValue({ response: { status: 400, data: { error: 'invalid_grant' } } });
        prismaMock.user.update.mockResolvedValue({});
        await expect(spotify.getValidAccessToken(userWithToken({ tokenExpiresAt: null })))
            .rejects.toMatchObject({ status: 401 });
        expect(prismaMock.user.update.mock.calls[0][0].data).toMatchObject({ accessToken: null, refreshToken: null });
    });
});

describe('fetchPlaylistTracks', () => {
    it('pagina, usa /items y descarta locales, episodios y no reproducibles', async () => {
        axios.get
            .mockResolvedValueOnce({
                data: {
                    items: [
                        { item: spotifyTrack('t1') },
                        { item: spotifyTrack('t2', { is_local: true }) },
                        { item: { type: 'episode', id: 'e1' } },
                        null,
                    ],
                    next: 'https://api.spotify.com/v1/playlists/p/items?offset=50',
                },
            })
            .mockResolvedValueOnce({
                data: { items: [{ track: spotifyTrack('t3') }, { item: spotifyTrack('t4', { is_playable: false }) }], next: null },
            });

        const tracks = await spotify.fetchPlaylistTracks(userWithToken(), 'p');

        expect(tracks.map((t) => t.id)).toEqual(['t1', 't3']);
        expect(axios.get.mock.calls[0][0]).toBe('https://api.spotify.com/v1/playlists/p/items');
        expect(axios.get.mock.calls[1][0]).toContain('offset=50');
    });

    it('lanza ACCESS_DENIED si Spotify sólo devuelve metadatos (playlist ajena)', async () => {
        axios.get.mockResolvedValue({ data: { name: 'Not mine' } });
        await expect(spotify.fetchPlaylistTracks(userWithToken(), 'p'))
            .rejects.toMatchObject({ status: 403, code: 'ACCESS_DENIED' });
    });

    it('lanza ACCESS_DENIED si Spotify responde 403', async () => {
        axios.get.mockRejectedValue({ response: { status: 403 } });
        await expect(spotify.fetchPlaylistTracks(userWithToken(), 'p'))
            .rejects.toMatchObject({ status: 403, code: 'ACCESS_DENIED' });
    });
});

describe('fetchMyPlaylists', () => {
    it('sólo devuelve playlists propias o colaborativas', async () => {
        axios.get.mockResolvedValue({
            data: {
                items: [
                    { id: 'mine', name: 'Mine', owner: { id: 'me' }, images: [{ url: 'i.jpg' }], items: { total: 12 } },
                    { id: 'collab', name: 'Collab', owner: { id: 'friend' }, collaborative: true, images: [] },
                    { id: 'followed', name: 'Followed', owner: { id: 'spotify' }, images: [] },
                ],
                next: null,
            },
        });
        const playlists = await spotify.fetchMyPlaylists(userWithToken());
        expect(playlists.map((p) => p.id)).toEqual(['mine', 'collab']);
        expect(playlists[0]).toMatchObject({ trackCount: 12, image: 'i.jpg' });
    });
});

describe('playTrack', () => {
    it('reproduce en el device_id indicado', async () => {
        axios.put.mockResolvedValue({});
        const result = await spotify.playTrack(userWithToken(), { uri: 'spotify:track:x', deviceId: 'dev1', positionMs: 1234.7 });
        expect(result.deviceId).toBe('dev1');
        expect(axios.put.mock.calls[0][1]).toEqual({ uris: ['spotify:track:x'], position_ms: 1234 });
        expect(axios.put.mock.calls[0][2].params).toEqual({ device_id: 'dev1' });
    });

    it('sin device_id usa el dispositivo activo (Spotify Connect)', async () => {
        axios.get.mockResolvedValue({
            data: { devices: [{ id: 'tv', is_active: false }, { id: 'phone', is_active: true }, { id: 'r', is_restricted: true, is_active: true }] },
        });
        axios.put.mockResolvedValue({});
        const result = await spotify.playTrack(userWithToken(), { uri: 'spotify:track:x' });
        expect(result.deviceId).toBe('phone');
    });

    it('lanza NO_DEVICE si no hay dispositivos', async () => {
        axios.get.mockResolvedValue({ data: { devices: [] } });
        await expect(spotify.playTrack(userWithToken(), { uri: 'spotify:track:x' }))
            .rejects.toMatchObject({ status: 404, code: 'NO_DEVICE' });
    });
});

describe('pausePlayback', () => {
    it('ignora el 403 de Spotify cuando ya está pausado', async () => {
        axios.put.mockRejectedValue({ response: { status: 403 } });
        await expect(spotify.pausePlayback(userWithToken())).resolves.toBeUndefined();
    });
});
