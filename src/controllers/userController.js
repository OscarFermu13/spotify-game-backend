const { sendError, ERROR_CODES } = require('../utils/errors');

// ── GET /api/me ──────────────────────────────────────────────────────────────
async function getMe(req, res) {
  res.json({
    id: req.user.id,
    email: req.user.email,
    displayName: req.user.displayName || null,
  });
}

module.exports = { getMe };
