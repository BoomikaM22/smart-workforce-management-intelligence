const express = require('express');
const router = express.Router();
const { protect, adminOnly } = require('../middleware/auth');
const {
  getDashboardAnalytics,
  getDepartmentAnalytics,
  getAttendanceAnalytics,
  getLeaveAnalytics,
  getWorkforceInsights,
  exportReportCSV,
  getPrintableReportPayload,
  getAdminOverview
} = require('../controllers/analyticsController');

// All analytics require authentication
router.use(protect);

router.get('/admin-overview', adminOnly, getAdminOverview);
router.get('/dashboard', getDashboardAnalytics);
router.get('/departments', getDepartmentAnalytics);
router.get('/attendance', getAttendanceAnalytics);
router.get('/leaves', getLeaveAnalytics);
router.get('/insights', getWorkforceInsights);
router.get('/export/csv', exportReportCSV);
router.get('/export/report', getPrintableReportPayload);

module.exports = router;

