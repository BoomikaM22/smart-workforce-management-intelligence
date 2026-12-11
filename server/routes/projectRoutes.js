const express = require('express');
const router = express.Router();
const { protect, managerOrAdmin } = require('../middleware/auth');
const projectController = require('../controllers/projectController');

router.use(protect);

router.get('/', projectController.listProjects);
router.post('/', managerOrAdmin, projectController.createProject);
router.get('/:id/tasks', projectController.getProjectTasks);

module.exports = router;
