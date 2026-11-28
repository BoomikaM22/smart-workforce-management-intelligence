const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/managerController');
const { protect, managerOrAdmin } = require('../middleware/auth');

// All manager routes require valid authentication and Manager or Admin role
router.use(protect);
router.use(managerOrAdmin);

router.get('/overview',        ctrl.getManagerOverview);
router.get('/team',            ctrl.getDepartmentTeam);
router.get('/leaves/pending',  ctrl.getDepartmentPendingLeaves);
router.get('/tasks',           ctrl.getDepartmentTasks);

module.exports = router;
