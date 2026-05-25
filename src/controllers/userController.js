const prisma = require('../prisma/client');
const { sendError, ERROR_CODES } = require('../utils/errors');

// ── GET /api/me ──────────────────────────────────────────────────────────────
async function getMe(req, res) {
  res.json({
    id: req.user.id,
    email: req.user.email,
    displayName: req.user.displayName || null,
  });
}

// ── PATCH /api/me ────────────────────────────────────────────────────────────
async function updateMe(req, res) {
  const { displayName } = req.body;

  if (displayName !== undefined && (typeof displayName !== 'string' || displayName.trim().length === 0)) {
    return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'displayName must be a non-empty string');
  }

  if (displayName && displayName.trim().length > 50) {
    return sendError(res, 400, ERROR_CODES.INVALID_PAYLOAD, 'displayName must be 50 characters or less');
  }

  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: { displayName: displayName?.trim() || null },
  });

  res.json({
    id: user.id,
    email: user.email,
    displayName: user.displayName || null,
  });
}

module.exports = { getMe, updateMe };
