const bcrypt = require('bcrypt');
const { makeJwt } = require('../utils/jwt');
const { sendError, ERROR_CODES } = require('../utils/errors');
const prisma = require('../prisma/client');
const { IS_PRODUCTION } = require('../config');

// ---------- POST /auth/register ----------
async function register(req, res) {
  const { email, username, password } = req.body;

  if (!email || !username || !password) {
    return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'Email, username and password are required');
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'Invalid email format');
  }

  if (password.length < 6) {
    return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'Password must be at least 6 characters');
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return sendError(res, 409, ERROR_CODES.INVALID_PAYLOAD, 'Email already registered');
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.create({
    data: { email, displayName: username, passwordHash },
  });

  const token = makeJwt({ userId: user.id });

  res.cookie('jwt', token, {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  res.status(201).json({
    ok: true,
    user: { id: user.id, email: user.email, displayName: user.displayName },
  });
}

// ---------- POST /auth/login ----------
async function login(req, res) {
  const { email, password } = req.body;

  if (!email || !password) {
    return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'Email and password are required');
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'Invalid email format');
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return sendError(res, 401, ERROR_CODES.UNAUTHORIZED, 'Invalid email or password');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return sendError(res, 401, ERROR_CODES.UNAUTHORIZED, 'Invalid email or password');
  }

  const token = makeJwt({ userId: user.id });

  res.cookie('jwt', token, {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  res.json({
    ok: true,
    user: { id: user.id, email: user.email, displayName: user.displayName },
  });
}

// ---------- POST /auth/logout ----------
async function logout(req, res) {
  res.clearCookie('jwt', {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: 'lax',
    path: '/',
  });
  res.json({ ok: true });
}

module.exports = { register, login, logout };
