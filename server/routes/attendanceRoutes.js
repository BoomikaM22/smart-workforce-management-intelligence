const express = require('express');
const router = express.Router();
const { protect, managerOrAdmin } = require('../middleware/auth');
const {
  checkIn,
  checkOut,
  startBreak,
  endBreak,
  getTodayAttendance,
  getMyHistory,
  getMonthlyCalendar,
  getAttendanceSummary,
  requestCorrection,
  getCorrections,
  approveCorrection,
  rejectCorrection,
  getSchedules,
  upsertSchedule
} = require('../controllers/attendanceController');
const managerCtrl = require('../controllers/managerController');

// All attendance routes require authentication
router.use(protect);

// Live action controls
router.post('/check-in', checkIn);
router.post('/check-out', checkOut);
router.post('/break/start', startBreak);
router.post('/break/end', endBreak);
router.get('/today', getTodayAttendance);

// Queries & Reports
router.get('/my-history', getMyHistory);
router.get('/monthly', getMonthlyCalendar);
router.get('/summary', getAttendanceSummary);
router.get('/team', managerOrAdmin, managerCtrl.getDepartmentAttendance);

// Corrections
router.post('/corrections', requestCorrection);
router.get('/corrections', getCorrections);
router.patch('/corrections/:id/approve', approveCorrection);
router.patch('/corrections/:id/reject', rejectCorrection);

// Schedules
router.get('/schedules', getSchedules);
router.post('/schedules', upsertSchedule);

module.exports = router;

