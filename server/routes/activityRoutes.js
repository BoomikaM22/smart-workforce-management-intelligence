const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/activityController');
const { protect } = require('../middleware/auth');

router.get('/stats', protect, ctrl.getDashboardStats);
router.get('/',      protect, ctrl.getActivities);
router.post('/',     protect, ctrl.logActivity);

module.exports = router;