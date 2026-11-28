const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/taskController');
const { protect } = require('../middleware/auth');

router.get('/',               protect, ctrl.getAllTasks);
router.get('/:id',            protect, ctrl.getTask);
router.post('/',              protect, ctrl.createTask);
router.put('/:id',            protect, ctrl.updateTask);
router.patch('/:id/complete', protect, ctrl.completeTask);
router.delete('/:id',         protect, ctrl.deleteTask);

module.exports = router;
