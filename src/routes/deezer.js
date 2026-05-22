const { Router } = require('express');
const { searchTracks } = require('../controllers/deezerController');

const router = Router();

router.get('/search', searchTracks);

module.exports = router;
