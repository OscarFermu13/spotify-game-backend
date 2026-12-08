const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { getMe, updateMe, getMyPlaylists, getAccessToken } = require('../controllers/userController');

const router = express.Router();

router.get('/', authMiddleware, getMe);
router.patch('/', authMiddleware, updateMe);
router.get('/playlists', authMiddleware, getMyPlaylists);
router.get('/token', authMiddleware, getAccessToken);

module.exports = router;
