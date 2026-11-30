const express = require('express');
const router = express.Router();
const { protect, adminOnly, managerOrAdmin } = require('../middleware/auth');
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
router.get('/dashboard',      managerOrAdmin, getDashboardAnalytics);
router.get('/departments',    managerOrAdmin, getDepartmentAnalytics);
router.get('/attendance',     managerOrAdmin, getAttendanceAnalytics);
router.get('/leaves',         managerOrAdmin, getLeaveAnalytics);
router.get('/insights',       managerOrAdmin, getWorkforceInsights);
router.get('/export/csv',     managerOrAdmin, exportReportCSV);
router.get('/export/report',  managerOrAdmin, getPrintableReportPayload);

module.exports = router;

