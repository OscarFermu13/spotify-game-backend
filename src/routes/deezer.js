const { Router } = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { searchTracks } = require('../controllers/deezerController');

const router = Router();

router.get('/search', authMiddleware, searchTracks);

module.exports = router;
