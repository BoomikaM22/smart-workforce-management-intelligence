const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const { getAllTeams, getTeamDetails } = require('../controllers/teamController');

router.get('/',    protect, getAllTeams);
router.get('/:id', protect, getTeamDetails);

module.exports = router;
