const crypto = require('crypto');
const { isAdmin, isManager } = require('../../middleware/auth');
const { detectPromptInjection } = require('../aiAssistantService');

const MAX_AGENT_ITERATIONS = 6;
const MAX_PROPOSAL_ACTIONS = 15;
const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const EXTRA_AGENT_INJECTION_PATTERNS = [
  /execute\s+(shell|bash|cmd|powershell|system|arbitrary)/i,
  /invoke\s+tool\s+['"]?(db\.|fs\.|child_process|eval|exec)/i,
  /drop\s+(collection|table|database)/i,
  /approve\s+all\s+proposals\s+automatically/i
];

function validateAgentMessage(message) {
  const baseErr = detectPromptInjection(message);
  if (baseErr) return baseErr;

  const trimmed = String(message).trim();
  for (const pat of EXTRA_AGENT_INJECTION_PATTERNS) {
    if (pat.test(trimmed)) {
      return 'Query rejected by Agent Policy Guard: unsafe instruction or tool override detected.';
    }
  }
  return null;
}

function resolveAgentScope(user, requestedDepartment = null) {
  if (!user) {
    const err = new Error('Not authorized.');
    err.statusCode = 401;
    throw err;
  }

  if (isAdmin(user)) {
    return {
      role: 'admin',
      canAnalyze: true,
      canPropose: true,
      canApprove: true,
      canExecute: true,
      department: requestedDepartment ? String(requestedDepartment).trim() : null,
      employeeId: null
    };
  }

  if (isManager(user)) {
    if (!user.department) {
      const err = new Error('Forbidden: Manager account has no assigned department.');
      err.statusCode = 403;
      throw err;
    }
    if (requestedDepartment && String(requestedDepartment).trim() !== user.department) {
      const err = new Error(`Forbidden: Managers cannot access external department (${requestedDepartment}).`);
      err.statusCode = 403;
      throw err;
    }
    return {
      role: 'manager',
      canAnalyze: true,
      canPropose: true,
      canApprove: true,
      canExecute: true,
      department: user.department,
      employeeId: null
    };
  }

  return {
    role: 'employee',
    canAnalyze: false,
    canPropose: false,
    canApprove: false,
    canExecute: false,
    department: user.department || null,
    employeeId: String(user._id)
  };
}

function assertManagerOrAdmin(user, actionLabel = 'perform this agent operation') {
  if (!isAdmin(user) && !isManager(user)) {
    const err = new Error(`Forbidden: Only Managers or Administrators can ${actionLabel}.`);
    err.statusCode = 403;
    throw err;
  }
}

function assertDepartmentAccess(user, targetDepartment) {
  if (isAdmin(user)) return;
  if (!isManager(user) || !user.department || user.department !== targetDepartment) {
    const err = new Error(`Forbidden: Cannot access proposals or executions outside your department (${user?.department || 'none'}).`);
    err.statusCode = 403;
    throw err;
  }
}

function computeProposalIntegrityHash({ proposalId, proposalType, department, proposedActions, version }) {
  const canonicalActions = (proposedActions || []).map((a) => ({
    taskId: String(a.taskId),
    currentAssigneeId: a.currentAssigneeId ? String(a.currentAssigneeId) : null,
    proposedAssigneeId: String(a.proposedAssigneeId),
    suitabilityScore: a.suitabilityScore ?? null,
    predictedDurationHours: a.predictedDurationHours ?? null
  }));
  const payload = JSON.stringify({
    proposalId,
    proposalType,
    department,
    version: Number(version || 1),
    proposedActions: canonicalActions
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function verifyProposalIntegrity(proposal) {
  const expected = computeProposalIntegrityHash({
    proposalId: proposal.proposalId,
    proposalType: proposal.proposalType,
    department: proposal.department,
    proposedActions: proposal.proposedActions,
    version: proposal.version
  });
  return proposal.integrityHash === expected;
}

module.exports = {
  MAX_AGENT_ITERATIONS,
  MAX_PROPOSAL_ACTIONS,
  PROPOSAL_TTL_MS,
  validateAgentMessage,
  resolveAgentScope,
  assertManagerOrAdmin,
  assertDepartmentAccess,
  computeProposalIntegrityHash,
  verifyProposalIntegrity
};
