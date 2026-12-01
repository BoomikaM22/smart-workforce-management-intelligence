const express = require('express');
const router = express.Router();
const { protect, managerOrAdmin } = require('../middleware/auth');
const agentController = require('../controllers/agentController');
const {
  validateChatRequest,
  validateProposalIdParam,
  validateAnalyzeRequest
} = require('../validators/agentValidators');

// All agent routes require authentication
router.use(protect);

// Natural-language interaction (employees receive self-scoped workload; managers/admins get full agent)
router.post('/chat', validateChatRequest, agentController.chat);

// Manager / Admin analysis endpoints
router.post('/analyze/workload', managerOrAdmin, validateAnalyzeRequest, agentController.analyzeWorkload);
router.post('/analyze/tasks', managerOrAdmin, validateAnalyzeRequest, agentController.analyzeTasks);
router.post('/analyze/department', managerOrAdmin, validateAnalyzeRequest, agentController.analyzeDepartment);

// Human-in-the-loop proposals & executions
router.get('/proposals', managerOrAdmin, agentController.listProposals);
router.get('/proposals/:id', managerOrAdmin, validateProposalIdParam, agentController.getProposal);
router.post('/proposals/:id/approve', managerOrAdmin, validateProposalIdParam, agentController.approveProposal);
router.post('/proposals/:id/reject', managerOrAdmin, validateProposalIdParam, agentController.rejectProposal);
router.post('/proposals/:id/execute', managerOrAdmin, validateProposalIdParam, agentController.executeProposal);

router.get('/executions', managerOrAdmin, agentController.listExecutions);

module.exports = router;
