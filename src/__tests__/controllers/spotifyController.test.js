jest.mock('../../prisma/client', () => require('../mocks/prisma'));
jest.mock('../../services/spotify', () => ({
    ...jest.requireActual('../../services/spotify'),
    searchTracks: jest.fn(),
    playTrack: jest.fn(),
    pausePlayback: jest.fn(),
}));

const request = require('supertest');
const express = require('express');
const cookieParser = require('cookie-parser');
const spotifyRoutes = require('../../routes/spotify');
const spotify = require('../../services/spotify');
const prismaMock = require('../mocks/prisma');
const { makeUser, makeAuthCookie } = require('../mocks/factories');

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/spotify', spotifyRoutes);

const user = makeUser({ spotifyId: 'me' });
const cookie = makeAuthCookie(user);
const URI = 'spotify:track:4uLU6hMCjMI75M1A2tKUQC';

beforeEach(() => prismaMock.user.findUnique.mockResolvedValue(user));

beforeEach(() => jest.clearAllMocks());

describe('GET /api/spotify/search', () => {
    it('devuelve vacío con menos de 3 caracteres sin llamar a Spotify', async () => {
        const res = await request(app).get('/api/spotify/search?q=ab').set('Cookie', cookie);
        expect(res.body).toEqual({ data: [] });
        expect(spotify.searchTracks).not.toHaveBeenCalled();
    });

    it('devuelve resultados con la forma del buscador del juego', async () => {
        spotify.searchTracks.mockResolvedValue([
            { id: 't1', name: 'Song', artists: 'A, B', album: { cover_medium: 'm.jpg' } },
        ]);
        const res = await request(app).get('/api/spotify/search?q=song').set('Cookie', cookie);
        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([{ id: 't1', title: 'Song', artist: { name: 'A, B' }, album: { cover_medium: 'm.jpg' } }]);
    });

    it('requiere autenticación', async () => {
        const res = await request(app).get('/api/spotify/search?q=song');
        expect(res.status).toBe(401);
    });
});

describe('PUT /api/spotify/play', () => {
    it('rechaza URIs inválidas', async () => {
        const res = await request(app).put('/api/spotify/play').set('Cookie', cookie).send({ uri: 'spotify:track:bad' });
        expect(res.status).toBe(400);
    });

    it('reproduce y devuelve el dispositivo usado', async () => {
        spotify.playTrack.mockResolvedValue({ deviceId: 'dev1' });
        const res = await request(app).put('/api/spotify/play').set('Cookie', cookie)
            .send({ uri: URI, device_id: 'dev1', position_ms: 5000 });
        expect(res.status).toBe(200);
        expect(res.body.deviceId).toBe('dev1');
        expect(spotify.playTrack).toHaveBeenCalledWith(expect.objectContaining({ id: user.id }), { uri: URI, deviceId: 'dev1', positionMs: 5000 });
    });

    it('devuelve 404 NO_DEVICE si no hay dispositivo', async () => {
        const err = Object.assign(new Error('No Spotify device available'), { status: 404, code: 'NO_DEVICE', isSpotifyError: true });
        spotify.playTrack.mockRejectedValue(err);
        const res = await request(app).put('/api/spotify/play').set('Cookie', cookie).send({ uri: URI });
        expect(res.status).toBe(404);
        expect(res.body.code).toBe('NO_DEVICE');
    });

    it('traduce errores de axios a SPOTIFY_ERROR', async () => {
        const err = Object.assign(new Error('Request failed'), { code: 'ERR_BAD_REQUEST', response: { status: 502, data: { error: { message: 'Bad gateway' } } } });
        spotify.playTrack.mockRejectedValue(err);
        const res = await request(app).put('/api/spotify/play').set('Cookie', cookie).send({ uri: URI });
        expect(res.status).toBe(502);
        expect(res.body.code).toBe('SPOTIFY_ERROR');
    });
});

describe('PUT /api/spotify/pause', () => {
    it('pausa la reproducción', async () => {
        spotify.pausePlayback.mockResolvedValue();
        const res = await request(app).put('/api/spotify/pause').set('Cookie', cookie).send({ device_id: 'dev1' });
        expect(res.status).toBe(200);
        expect(spotify.pausePlayback).toHaveBeenCalledWith(expect.anything(), { deviceId: 'dev1' });
    });
});
