jest.mock('../../prisma/client', () => require('../mocks/prisma'));
jest.mock('axios');

const request = require('supertest');
const axios = require('axios');
const express = require('express');
const cookieParser = require('cookie-parser');
const { login, callback, logout } = require('../../controllers/authController');
const prismaMock = require('../mocks/prisma');
const { makeUser } = require('../mocks/factories');
const { decrypt } = require('../../utils/tokenCrypto');

function makeApp() {
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.get('/auth/login', login);
    app.get('/auth/callback', callback);
    app.post('/auth/logout', logout);
    return app;
}

const app = makeApp();

beforeEach(() => jest.clearAllMocks());

describe('GET /auth/login', () => {
    it('redirige a accounts.spotify.com con client_id, redirect_uri y scopes', async () => {
        const res = await request(app).get('/auth/login');
        expect(res.status).toBe(302);
        const url = new URL(res.headers.location);
        expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
        expect(url.searchParams.get('client_id')).toBe('test-client-id');
        expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:5173/auth/callback');
        expect(url.searchParams.get('scope')).toContain('streaming');
        expect(url.searchParams.get('scope')).toContain('playlist-read-private');
    });

    it('establece la cookie oauth_state con el mismo state de la URL', async () => {
        const res = await request(app).get('/auth/login');
        const state = new URL(res.headers.location).searchParams.get('state');
        expect(res.headers['set-cookie'].some((c) => c.startsWith(`oauth_state=${state}`))).toBe(true);
    });

    it('incluye show_dialog sólo con switch_account=true', async () => {
        const withSwitch = await request(app).get('/auth/login?switch_account=true');
        const without = await request(app).get('/auth/login');
        expect(withSwitch.headers.location).toContain('show_dialog=true');
        expect(without.headers.location).not.toContain('show_dialog');
    });
});

describe('GET /auth/callback', () => {
    beforeEach(() => {
        axios.post.mockResolvedValue({
            data: { access_token: 'access-abc', refresh_token: 'refresh-xyz', expires_in: 3600 },
        });
        axios.get.mockResolvedValue({ data: { id: 'spotify-user-1', display_name: 'Óscar' } });
        prismaMock.user.upsert.mockResolvedValue(makeUser({ spotifyId: 'spotify-user-1' }));
    });

    it('devuelve 403 si el state no coincide con la cookie', async () => {
        const res = await request(app)
            .get('/auth/callback?code=abc&state=wrong')
            .set('Cookie', 'oauth_state=expected');
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('INVALID_STATE');
    });

    it('devuelve 403 si no hay cookie oauth_state', async () => {
        const res = await request(app).get('/auth/callback?code=abc&state=s1');
        expect(res.status).toBe(403);
    });

    it('redirige al frontend con login_error si Spotify devuelve error', async () => {
        const res = await request(app).get('/auth/callback?error=access_denied&state=s1');
        expect(res.status).toBe(302);
        expect(res.headers.location).toBe('http://localhost:5173/?login_error=access_denied');
    });

    it('guarda tokens cifrados, pone la cookie jwt y redirige al frontend', async () => {
        const res = await request(app)
            .get('/auth/callback?code=abc&state=s1')
            .set('Cookie', 'oauth_state=s1');

        expect(res.status).toBe(302);
        expect(res.headers.location).toBe('http://localhost:5173');
        expect(res.headers['set-cookie'].some((c) => c.startsWith('jwt='))).toBe(true);

        const args = prismaMock.user.upsert.mock.calls[0][0];
        expect(args.where).toEqual({ spotifyId: 'spotify-user-1' });
        expect(args.create.displayName).toBe('Óscar');
        expect(args.update.accessToken).not.toBe('access-abc');
        expect(decrypt(args.update.accessToken)).toBe('access-abc');
        expect(decrypt(args.update.refreshToken)).toBe('refresh-xyz');
        expect(args.update.tokenExpiresAt.getTime()).toBeGreaterThan(Date.now());
        // No sobrescribe un displayName personalizado al volver a entrar
        expect(args.update.displayName).toBeUndefined();
    });

    it('redirige con login_error si falla el intercambio del code', async () => {
        axios.post.mockRejectedValue(new Error('boom'));
        const res = await request(app)
            .get('/auth/callback?code=abc&state=s1')
            .set('Cookie', 'oauth_state=s1');
        expect(res.status).toBe(302);
        expect(res.headers.location).toContain('login_error=auth_failed');
    });
});

describe('POST /auth/logout', () => {
    it('limpia la cookie jwt', async () => {
        const res = await request(app).post('/auth/logout');
        expect(res.status).toBe(200);
        expect(res.headers['set-cookie'].some((c) => c.startsWith('jwt=;'))).toBe(true);
    });
});
