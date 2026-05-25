const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { getMe, updateMe } = require('../controllers/userController');

const router = express.Router();

router.get('/', authMiddleware, getMe);
router.patch('/', authMiddleware, updateMe);

module.exports = router;
