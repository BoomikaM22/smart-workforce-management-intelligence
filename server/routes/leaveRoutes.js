const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getLeavePolicies,
  upsertLeavePolicy,
  togglePolicyStatus,
  getHolidays,
  addHoliday,
  getLeaveBalances,
  getLeaveTransactions,
  processAccruals,
  adjustBalance,
  applyLeave,
  approveLeave,
  rejectLeave,
  requestInfoLeave,
  cancelLeave,
  getMyLeaves,
  getLeaves,
  getTeamLeaveCalendar,
  deleteLeave,
  submitPermissionRequest,
  getPermissionRequests,
  reviewPermissionRequest
} = require('../controllers/leaveController');

// All leave endpoints require authentication
router.use(protect);

// ── Policies & Holidays ──
router.get('/policies', getLeavePolicies);
router.post('/policies', upsertLeavePolicy);
router.patch('/policies/:id/status', togglePolicyStatus);
router.get('/holidays', getHolidays);
router.post('/holidays', addHoliday);

// ── Balances & Ledger ──
router.get('/balances', getLeaveBalances);
router.get('/transactions', getLeaveTransactions);
router.post('/accrue', processAccruals);
router.post('/adjust-balance', adjustBalance);

// ── Applications & History ──
router.post('/apply', applyLeave);
router.get('/my', getMyLeaves);
router.get('/team-calendar', getTeamLeaveCalendar);

// ── Approvals & Workflow ──
router.patch('/:id/approve', approveLeave);
router.patch('/:id/reject', rejectLeave);
router.patch('/:id/request-info', requestInfoLeave);
router.post('/:id/cancel', cancelLeave);

// ── Short / Hourly Permission Requests ──
router.post('/permissions', submitPermissionRequest);
router.get('/permissions', getPermissionRequests);
router.patch('/permissions/:id/review', reviewPermissionRequest);

// ── General Admin / Management Queries ──
router.get('/', getLeaves);
router.delete('/:id', deleteLeave);

module.exports = router;
