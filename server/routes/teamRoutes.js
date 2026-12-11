const express = require('express');
const router  = express.Router();
const { protect, adminOnly } = require('../middleware/auth');
const { getAllTeams, getTeamDetails } = require('../controllers/teamController');

router.get('/',    protect, adminOnly, getAllTeams);
router.get('/:id', protect, adminOnly, getTeamDetails);

module.exports = router;
