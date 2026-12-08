const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { search, play, pause } = require('../controllers/spotifyController');

const router = express.Router();

router.get('/search', authMiddleware, search);
router.put('/play', authMiddleware, play);
router.put('/pause', authMiddleware, pause);

module.exports = router;
