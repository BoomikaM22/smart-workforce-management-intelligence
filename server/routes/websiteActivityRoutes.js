const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/websiteActivityController');
const { protect, adminOnly } = require('../middleware/auth');

// Website Activity Endpoints (Section 8)
router.get('/website-activity',              protect, ctrl.getAllActivities);
router.get('/website-activity/employee/:id', protect, ctrl.getEmployeeActivity);
router.get('/website-activity/summary',      protect, ctrl.getSummaryMetrics);
router.get('/website-activity/top-domains',  protect, ctrl.getTopDomains);
router.post('/website-activity/events',      protect, ctrl.recordActivityEvent);
router.post('/website-activity/explain',     protect, ctrl.submitExplanation);

// Website Policies Endpoints (Section 8)
router.get('/website-policies',        protect, ctrl.getWebsitePolicies);
router.post('/website-policies',       protect, adminOnly, ctrl.createWebsitePolicy);
router.patch('/website-policies/:id',  protect, adminOnly, ctrl.updateWebsitePolicy);

// Notifications Endpoints (Section 8 & Phase 3 Security)
router.get('/notifications',              protect, ctrl.getNotifications);
router.get('/notifications/email-status', protect, ctrl.getEmailStatus);
router.get('/notifications/:id',          protect, ctrl.getNotificationById);
router.put('/notifications/:id/read',     protect, ctrl.markNotificationRead);
router.put('/notifications/read-all',     protect, ctrl.markAllNotificationsRead);

module.exports = router;

