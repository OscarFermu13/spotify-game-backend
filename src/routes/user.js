const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { getMe } = require('../controllers/userController');

const router = express.Router();

router.get('/', authMiddleware, getMe);

module.exports = router;
