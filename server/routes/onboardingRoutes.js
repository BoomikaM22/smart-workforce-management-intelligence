const express = require('express');
const router = express.Router();
const { protect, adminOnly, managerOrAdmin } = require('../middleware/auth');
const onboardingController = require('../controllers/onboardingController');

router.get('/employees', protect, managerOrAdmin, onboardingController.listOnboardingEmployees);
router.put('/employees/:id/email', protect, adminOnly, onboardingController.updateOnboardingEmail);
router.patch('/employees/:id/status', protect, adminOnly, onboardingController.toggleAccountStatus);
router.post('/invite', protect, managerOrAdmin, onboardingController.inviteEmployee);
router.post('/activate', onboardingController.activateAccount);
router.post('/forgot-password', onboardingController.forgotPassword);
router.post('/reset-password', onboardingController.resetPassword);
router.post('/change-password', protect, onboardingController.changePassword);

module.exports = router;
