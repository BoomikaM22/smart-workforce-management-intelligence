const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/managerController');
const leaveCtrl = require('../controllers/leaveController');
const { protect, managerOrAdmin } = require('../middleware/auth');

// All manager routes require valid authentication and Manager or Admin role
router.use(protect);
router.use(managerOrAdmin);

router.get('/overview',                ctrl.getManagerOverview);
router.get('/team',                    ctrl.getDepartmentTeam);
router.get('/employees/:id/profile',   ctrl.getEmployeeFullProfile);
router.get('/attendance',              ctrl.getDepartmentAttendance);
router.get('/leaves/pending',          ctrl.getDepartmentPendingLeaves);
router.get('/permissions',             leaveCtrl.getPermissionRequests);
router.patch('/permissions/:id/review',leaveCtrl.reviewPermissionRequest);
router.get('/tasks',                   ctrl.getDepartmentTasks);
router.get('/projects',                ctrl.getDepartmentProjects);
router.get('/reports',                 ctrl.getManagerReports);

module.exports = router;
