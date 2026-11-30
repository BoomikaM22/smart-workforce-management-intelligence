const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const aiController = require('../controllers/aiController');

router.use(protect);

router.post('/analyze', aiController.analyze);
router.get('/capabilities', aiController.getCapabilities);

module.exports = router;
