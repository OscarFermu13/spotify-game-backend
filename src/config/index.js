require('dotenv').config();

const required = [
  'JWT_SECRET',
  'DATABASE_URL',
  'CRON_SECRET',
];

const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  throw new Error(
    `Missing required environment variables:\n  ${missing.join('\n  ')}\n` +
    'Check your .env file.'
  );
}

module.exports = {
  PORT: process.env.PORT || 4000,
  JWT_SECRET: process.env.JWT_SECRET,
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',
  DAILY_PLAYLIST_URL: process.env.DAILY_PLAYLIST_URL,
  DAILY_TRACK_COUNT: parseInt(process.env.DAILY_TRACK_COUNT, 10) || 5,
  CRON_SECRET: process.env.CRON_SECRET,
  IS_PRODUCTION: process.env.NODE_ENV === 'production',
};