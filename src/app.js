const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { FRONTEND_URL } = require('./config');
const { sendError, ERROR_CODES } = require('./utils/errors');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const gameRoutes = require('./routes/game');
const sessionRoutes = require('./routes/session');
const leaderboardRoutes = require('./routes/leaderboard');
const dailyRoutes = require('./routes/daily');
const deezerRoutes = require('./routes/deezer');
const packsRoutes = require('./routes/packs');

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());
app.use(cors({
  origin: FRONTEND_URL,
  credentials: true,
}));

// ── Health check ──────────────────────────────────────────────────────────────
// Exento de rate limiting para que servicios de hosting (Render, etc.)
// puedan verificar el estado sin ser bloqueados.

const prisma = require('./prisma/client');

app.get('/health', async (req, res) => {
  const health = { status: 'ok', timestamp: new Date().toISOString() };
  try {
    await prisma.$queryRaw`SELECT 1`;
    health.db = 'ok';
  } catch {
    health.status = 'degraded';
    health.db = 'error';
  }
  const status = health.status === 'ok' ? 200 : 503;
  res.status(status).json(health);
});

// ── Rate limiting ────────────────────────────────────────────────────────────

// Límite global: protege todos los endpoints de abuso genérico
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 300,
  standardHeaders: true,  // devuelve RateLimit-* headers (RFC 6585)
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

// Límite estricto para auth: previene fuerza bruta y abuso del flujo OAuth
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again later.' },
});

// Límite para escrituras de juego: previene spam de resultados
const gameWriteLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minuto
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, slow down.' },
});

app.use(globalLimiter);

// ── Rutas ────────────────────────────────────────────────────────────────────
app.use('/auth', authLimiter, authRoutes);
app.use('/api/daily', dailyRoutes);
app.use('/api/deezer', deezerRoutes);
app.use('/api/session', sessionRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/packs', packsRoutes);
app.use('/api/game', gameWriteLimiter, gameRoutes);
app.use('/api/me', userRoutes);

// ── Manejo global de errores ─────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err.stack);
  sendError(res, err.status || 500, ERROR_CODES.INTERNAL_ERROR, err.message || 'Internal server error');
});

module.exports = app;