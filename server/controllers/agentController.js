const workforceAgentService = require('../services/agent/workforceAgentService');
const agentApprovalService = require('../services/agent/agentApprovalService');
const agentExecutionService = require('../services/agent/agentExecutionService');

function sendError(res, err) {
  const status = err.statusCode || 500;
  return res.status(status).json({
    success: false,
    message: err.message || 'Internal server error in Agent service.'
  });
}

exports.chat = async (req, res) => {
  try {
    const { message, conversationId } = req.body;
    const data = await workforceAgentService.handleChat({
      req,
      user: req.user,
      message,
      conversationId
    });
    res.json({ success: true, ...data });
  } catch (err) {
    sendError(res, err);
  }
};

exports.analyzeWorkload = async (req, res) => {
  try {
    const { department = null, createProposal = false } = req.body || {};
    const data = await workforceAgentService.analyzeWorkload({
      req,
      user: req.user,
      department,
      createProposalFlag: Boolean(createProposal)
    });
    res.json({ success: true, ...data });
  } catch (err) {
    sendError(res, err);
  }
};

exports.analyzeTasks = async (req, res) => {
  try {
    const { department = null, createProposal = false } = req.body || {};
    const data = await workforceAgentService.analyzeTasks({
      req,
      user: req.user,
      department,
      createProposalFlag: Boolean(createProposal)
    });
    res.json({ success: true, ...data });
  } catch (err) {
    sendError(res, err);
  }
};

exports.analyzeDepartment = async (req, res) => {
  try {
    const { department = null } = req.body || {};
    const data = await workforceAgentService.analyzeDepartment({
      req,
      user: req.user,
      department
    });
    res.json({ success: true, ...data });
  } catch (err) {
    sendError(res, err);
  }
};

exports.listProposals = async (req, res) => {
  try {
    const { status, page, limit } = req.query;
    const data = await agentApprovalService.listProposals(req.user, { status, page, limit });
    res.json({ success: true, ...data });
  } catch (err) {
    sendError(res, err);
  }
};

exports.getProposal = async (req, res) => {
  try {
    const proposal = await agentApprovalService.getProposalById(req.user, req.params.id);
    res.json({ success: true, proposal });
  } catch (err) {
    sendError(res, err);
  }
};

exports.approveProposal = async (req, res) => {
  try {
    const proposal = await agentApprovalService.approveProposal({
      req,
      user: req.user,
      proposalId: req.params.id
    });
    res.json({ success: true, proposal });
  } catch (err) {
    sendError(res, err);
  }
};

exports.rejectProposal = async (req, res) => {
  try {
    const proposal = await agentApprovalService.rejectProposal({
      req,
      user: req.user,
      proposalId: req.params.id,
      reason: req.body?.reason
    });
    res.json({ success: true, proposal });
  } catch (err) {
    sendError(res, err);
  }
};

exports.executeProposal = async (req, res) => {
  try {
    const result = await agentExecutionService.executeProposal({
      req,
      user: req.user,
      proposalId: req.params.id
    });
    res.json({ success: true, ...result });
  } catch (err) {
    sendError(res, err);
  }
};

exports.listExecutions = async (req, res) => {
  try {
    const { page, limit } = req.query;
    const data = await agentExecutionService.listExecutions(req.user, { page, limit });
    res.json({ success: true, ...data });
  } catch (err) {
    sendError(res, err);
  }
};
