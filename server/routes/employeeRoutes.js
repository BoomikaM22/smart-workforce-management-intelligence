const express  = require('express');
const router   = express.Router();
const ctrl     = require('../controllers/employeeController');
const { protect, adminOnly } = require('../middleware/auth');

router.post('/login',         ctrl.login);
router.post('/register',      ctrl.register);
router.post('/auth/login',    ctrl.login);
router.post('/auth/register', ctrl.register);

// Phase 3 Dual-Token Session & Token Rotation Routes
router.post('/refresh',       ctrl.refreshToken);
router.post('/auth/refresh',  ctrl.refreshToken);
router.post('/logout',        ctrl.logout);
router.post('/auth/logout',   ctrl.logout);
router.get('/audit-logs',     protect, ctrl.getAuditLogs);

// Account security & consent routes (Section 1, 6 & 11)
router.post('/change-password',        protect, ctrl.changePassword);
router.post('/auth/change-password',   protect, ctrl.changePassword);
router.post('/consent',                protect, ctrl.setMonitoringConsent);
router.post('/auth/consent',           protect, ctrl.setMonitoringConsent);

router.get('/',                            protect, ctrl.getAllEmployees);
router.post('/',                           protect, adminOnly, ctrl.addEmployee);
router.get('/productivity/methodology',    ctrl.getProductivityMethodology);
router.get('/:id',                         protect, ctrl.getEmployee);
router.put('/:id',                         protect, adminOnly, ctrl.updateEmployee);
router.delete('/:id',                      protect, adminOnly, ctrl.deleteEmployee);
router.get('/:id/productivity',            protect, ctrl.getProductivity);

module.exports = router;
