const express = require('express');
const rateLimit = require('express-rate-limit');
const { login, callback, logout } = require('../controllers/authController');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos de inicio de sesión, inténtalo más tarde.' },
});

router.get('/login', authLimiter, login);
router.get('/callback', authLimiter, callback);
router.post('/logout', logout);

module.exports = router;
