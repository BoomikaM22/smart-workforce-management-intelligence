const express = require('express');
const router = express.Router();
const { protect, adminOnly, managerOrAdmin } = require('../middleware/auth');
const monitoringController = require('../controllers/monitoringController');

router.use(protect);

// Browser activity ingestion & employee self-view
router.post('/events', monitoringController.ingestEvent);
router.get('/self', monitoringController.getSelfActivity);

// Manager (department-scoped) & Admin (org-wide) activity monitoring
router.get('/dashboard', managerOrAdmin, monitoringController.getDashboard);
router.post('/check-timeouts', managerOrAdmin, monitoringController.checkTimeouts);
router.post('/alerts/:id/acknowledge', managerOrAdmin, monitoringController.acknowledgeAlert);
router.post('/alerts/:id/resolve', managerOrAdmin, monitoringController.resolveAlert);
router.put('/config', managerOrAdmin, monitoringController.updateConfig);
router.post('/daily-summary', managerOrAdmin, monitoringController.sendDailySummary);
router.get('/export/csv', managerOrAdmin, monitoringController.exportActivityCSV);

// Admin-only 50 Demo Employee Directory & credential management
router.get('/demo-employees', adminOnly, monitoringController.listDemoEmployees);
router.get('/demo-employees/export/csv', adminOnly, monitoringController.exportDemoDirectoryCSV);
router.post('/demo-employees/export-credentials', adminOnly, monitoringController.exportDemoCredentialsOnce);
router.get('/demo-employees/:id/activity', adminOnly, monitoringController.getDemoEmployeeActivity);
router.post('/demo-employees/:id/reset-credentials', adminOnly, monitoringController.resetDemoEmployeeCredentials);

module.exports = router;
