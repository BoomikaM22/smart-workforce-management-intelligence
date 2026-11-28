const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/mlController');
const { protect, managerOrAdmin } = require('../middleware/auth');

router.use(protect);

router.post('/predict-duration',      ctrl.predictTaskDuration);
router.get('/workload-anomaly/:employeeId?', ctrl.getEmployeeWorkloadAnomaly);
router.get('/department-workload',    managerOrAdmin, ctrl.getDepartmentWorkloadOverview);
router.get('/metrics',                ctrl.getModelMetrics);

module.exports = router;
