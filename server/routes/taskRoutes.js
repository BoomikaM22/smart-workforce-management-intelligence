const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/taskController');
const { protect, managerOrAdmin } = require('../middleware/auth');

router.post('/recommend-assignee', protect, managerOrAdmin, ctrl.recommendAssignee);
router.get('/',                    protect, ctrl.getAllTasks);
router.get('/:id',                 protect, ctrl.getTask);
router.get('/:id/assignment-history', protect, ctrl.getAssignmentHistory);
router.post('/',                   protect, ctrl.createTask);
router.post('/:id/assign',         protect, managerOrAdmin, ctrl.assignTask);
router.put('/:id',                 protect, ctrl.updateTask);
router.patch('/:id/complete',      protect, ctrl.completeTask);
router.delete('/:id',              protect, ctrl.deleteTask);

module.exports = router;
