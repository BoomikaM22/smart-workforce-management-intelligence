const express = require('express');
const router = express.Router();
const { protect, managerOrAdmin } = require('../middleware/auth');
const workdayTimelineController = require('../controllers/workdayTimelineController');

router.use(protect);

router.get('/me', workdayTimelineController.getMyTimeline);
router.get('/department', managerOrAdmin, workdayTimelineController.getDepartmentTimeline);
router.get('/employee/:employeeId', workdayTimelineController.getEmployeeTimeline);

module.exports = router;
