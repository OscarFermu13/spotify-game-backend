jest.mock('../../config', () => ({
    JWT_SECRET: 'test-secret-for-jest',
    IS_PRODUCTION: false,
}));

jest.mock('../../prisma/client', () => require('../mocks/prisma'));
jest.mock('bcrypt');

const request = require('supertest');
const bcrypt = require('bcrypt');
const express = require('express');
const cookieParser = require('cookie-parser');
const { register, login, logout } = require('../../controllers/authController');
const prismaMock = require('../mocks/prisma');
const { makeUser } = require('../mocks/factories');

function makeApp() {
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.post('/auth/register', register);
    app.post('/auth/login', login);
    app.post('/auth/logout', logout);
    return app;
}

// ── POST /auth/register ────────────────────────────────────

describe('POST /auth/register', () => {
    const app = makeApp();

    it('devuelve 400 si falta email', async () => {
        const res = await request(app)
            .post('/auth/register')
            .send({ username: 'testuser', password: 'password123' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_PAYLOAD');
    });

    it('devuelve 400 si falta username', async () => {
        const res = await request(app)
            .post('/auth/register')
            .send({ email: 'test@example.com', password: 'password123' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_PAYLOAD');
    });

    it('devuelve 400 si falta password', async () => {
        const res = await request(app)
            .post('/auth/register')
            .send({ email: 'test@example.com', username: 'testuser' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_PAYLOAD');
    });

    it('devuelve 400 si email tiene formato inválido', async () => {
        const res = await request(app)
            .post('/auth/register')
            .send({ email: 'not-an-email', username: 'testuser', password: 'password123' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_PAYLOAD');
    });

    it('devuelve 400 si password es menor de 6 caracteres', async () => {
        const res = await request(app)
            .post('/auth/register')
            .send({ email: 'test@example.com', username: 'testuser', password: '12345' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_PAYLOAD');
    });

    it('devuelve 409 si el email ya está registrado', async () => {
        const existingUser = makeUser();
        prismaMock.user.findUnique.mockResolvedValue(existingUser);

        const res = await request(app)
            .post('/auth/register')
            .send({ email: existingUser.email, username: 'testuser', password: 'password123' });
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('INVALID_PAYLOAD');
    });

    it('devuelve 201 con user data y setea cookie jwt', async () => {
        const newUser = makeUser({
            email: 'new@example.com',
            displayName: 'newuser',
            passwordHash: '$2b$10$fakehash',
        });
        prismaMock.user.findUnique.mockResolvedValue(null);
        bcrypt.hash.mockResolvedValue('$2b$10$fakehash');
        prismaMock.user.create.mockResolvedValue(newUser);

        const res = await request(app)
            .post('/auth/register')
            .send({ email: 'new@example.com', username: 'newuser', password: 'password123' });

        expect(res.status).toBe(201);
        expect(res.body.ok).toBe(true);
        expect(res.body.user.email).toBe('new@example.com');
        expect(res.body.user.displayName).toBe('newuser');

        const cookies = res.headers['set-cookie'] || [];
        expect(cookies.some((c) => c.startsWith('jwt='))).toBe(true);
    });

    it('hashea la contraseña antes de guardar', async () => {
        prismaMock.user.findUnique.mockResolvedValue(null);
        bcrypt.hash.mockResolvedValue('$2b$10$mockedhash');
        prismaMock.user.create.mockResolvedValue(makeUser({ email: 'hash@example.com' }));

        await request(app)
            .post('/auth/register')
            .send({ email: 'hash@example.com', username: 'hashuser', password: 'mysecret123' });

        expect(bcrypt.hash).toHaveBeenCalledWith('mysecret123', 10);
        expect(prismaMock.user.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({ passwordHash: '$2b$10$mockedhash' }),
            })
        );
    });
});

// ── POST /auth/login ───────────────────────────────────────

describe('POST /auth/login', () => {
    const app = makeApp();
    const user = makeUser();

    it('devuelve 400 si falta email', async () => {
        const res = await request(app)
            .post('/auth/login')
            .send({ password: 'password123' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_PAYLOAD');
    });

    it('devuelve 400 si falta password', async () => {
        const res = await request(app)
            .post('/auth/login')
            .send({ email: 'test@example.com' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_PAYLOAD');
    });

    it('devuelve 400 si email tiene formato inválido en login', async () => {
        const res = await request(app)
            .post('/auth/login')
            .send({ email: 'not-an-email', password: 'password123' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_PAYLOAD');
    });

    it('devuelve 401 si el usuario no existe', async () => {
        prismaMock.user.findUnique.mockResolvedValue(null);

        const res = await request(app)
            .post('/auth/login')
            .send({ email: 'nonexistent@example.com', password: 'password123' });
        expect(res.status).toBe(401);
        expect(res.body.code).toBe('UNAUTHORIZED');
    });

    it('devuelve 401 si la contraseña es incorrecta', async () => {
        prismaMock.user.findUnique.mockResolvedValue(user);
        bcrypt.compare.mockResolvedValue(false);

        const res = await request(app)
            .post('/auth/login')
            .send({ email: user.email, password: 'wrongpassword' });
        expect(res.status).toBe(401);
        expect(res.body.code).toBe('UNAUTHORIZED');
    });

    it('devuelve 200 con user data y setea cookie jwt si las credenciales son válidas', async () => {
        prismaMock.user.findUnique.mockResolvedValue(user);
        bcrypt.compare.mockResolvedValue(true);

        const res = await request(app)
            .post('/auth/login')
            .send({ email: user.email, password: 'password123' });

        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.user.email).toBe(user.email);
        expect(res.body.user.displayName).toBe(user.displayName);

        const cookies = res.headers['set-cookie'] || [];
        expect(cookies.some((c) => c.startsWith('jwt='))).toBe(true);
    });
});

// ── POST /auth/logout ────────────────────────────────────────

describe('POST /auth/logout', () => {
    const app = makeApp();

    it('devuelve 200 con ok: true', async () => {
        const res = await request(app).post('/auth/logout');
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
    });

    it('limpia la cookie jwt', async () => {
        const res = await request(app).post('/auth/logout');
        const cookies = res.headers['set-cookie'] || [];
        const jwtCookie = cookies.find((c) => c.startsWith('jwt='));
        expect(jwtCookie).toBeDefined();
        expect(jwtCookie).toMatch(/Max-Age=0|Expires=.*1970/);
    });
});
