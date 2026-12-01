const crypto = require('crypto');
const AgentProposal = require('../../models/AgentProposal');
const Task = require('../../models/Task');
const { logAuditEvent } = require('../../utils/auditLogger');
const {
  PROPOSAL_TTL_MS,
  MAX_PROPOSAL_ACTIONS,
  assertManagerOrAdmin,
  assertDepartmentAccess,
  computeProposalIntegrityHash,
  verifyProposalIntegrity
} = require('./agentPolicyService');

function emitAgentEvent(req, department, eventName, payload) {
  if (!req?.io) return;
  req.io.to('admin_room').emit(eventName, payload);
  if (department && department !== 'Organization') {
    req.io.to(`dept_${department}`).emit(eventName, payload);
  }
}

async function createProposal({
  req = null,
  user,
  department,
  proposalType,
  title,
  description = '',
  proposedActions = [],
  recommendationReasons = [],
  modelPredictions = {},
  riskLevel = 'medium',
  expiresAt = null
}) {
  assertManagerOrAdmin(user, 'create agent proposals');

  if (!Array.isArray(proposedActions) || proposedActions.length === 0) {
    const err = new Error('Cannot create proposal without at least one proposed action.');
    err.statusCode = 400;
    throw err;
  }
  if (proposedActions.length > MAX_PROPOSAL_ACTIONS) {
    const err = new Error(`Proposal exceeds maximum allowed actions (${MAX_PROPOSAL_ACTIONS}).`);
    err.statusCode = 400;
    throw err;
  }

  const effectiveDept = department || user.department || 'Organization';
  assertDepartmentAccess(user, effectiveDept);

  // Snapshot live task state to detect stale proposals at approval/execution time
  const taskIds = proposedActions.map((a) => a.taskId);
  const liveTasks = await Task.find({ _id: { $in: taskIds } }).lean();
  const taskMap = new Map(liveTasks.map((t) => [String(t._id), t]));

  const hydratedActions = proposedActions.map((a) => {
    const t = taskMap.get(String(a.taskId));
    if (!t) {
      const err = new Error(`Task ${a.taskId} not found.`);
      err.statusCode = 404;
      throw err;
    }
    if (t.status === 'completed') {
      const err = new Error(`Completed task "${t.title}" cannot be included in a reassignment proposal.`);
      err.statusCode = 400;
      throw err;
    }
    return {
      ...a,
      taskTitle: a.taskTitle || t.title,
      taskStatus: t.status,
      taskPriority: t.priority,
      taskUpdatedAtSnapshot: t.updatedAt || new Date(),
      taskAssigneeSnapshot: t.assignedTo ? String(t.assignedTo) : null
    };
  });

  const proposalId = `PROP-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const version = 1;
  const integrityHash = computeProposalIntegrityHash({
    proposalId,
    proposalType,
    department: effectiveDept,
    proposedActions: hydratedActions,
    version
  });

  const proposal = await AgentProposal.create({
    proposalId,
    createdBy: user._id,
    creatorRole: user.role || (user.isAdmin ? 'admin' : 'manager'),
    department: effectiveDept,
    proposalType,
    title: String(title).trim().substring(0, 200),
    description: String(description || '').substring(0, 2000),
    proposedActions: hydratedActions,
    recommendationReasons,
    modelPredictions: {
      mlAvailable: !!modelPredictions.mlAvailable,
      durationModel: modelPredictions.durationModel || null,
      anomalyModel: modelPredictions.anomalyModel || null,
      notes: modelPredictions.notes || ''
    },
    riskLevel,
    status: 'PENDING_APPROVAL',
    expiresAt: expiresAt ? new Date(expiresAt) : new Date(Date.now() + PROPOSAL_TTL_MS),
    version,
    integrityHash
  });

  await logAuditEvent(req, {
    actor: user,
    action: 'AGENT_PROPOSAL_CREATED',
    targetModel: 'AgentProposal',
    targetId: proposal._id,
    description: `Agent proposal ${proposal.proposalId} created for ${effectiveDept} (${hydratedActions.length} action(s))`,
    details: { proposalId: proposal.proposalId, proposalType, actionCount: hydratedActions.length }
  });

  emitAgentEvent(req, effectiveDept, 'agent_proposal_created', {
    proposalId: proposal.proposalId,
    department: effectiveDept,
    title: proposal.title,
    status: proposal.status
  });

  return proposal;
}

async function listProposals(user, { status = null, page = 1, limit = 20 } = {}) {
  assertManagerOrAdmin(user, 'view agent proposals');

  const query = {};
  if (user.role && !user.isAdmin && String(user.role).toLowerCase() !== 'admin') {
    query.department = user.department;
  }
  if (status) {
    query.status = String(status).toUpperCase();
  }

  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const skip = (safePage - 1) * safeLimit;

  const [items, total] = await Promise.all([
    AgentProposal.find(query)
      .populate('createdBy', 'name email role')
      .populate('approvedBy', 'name email role')
      .populate('rejectedBy', 'name email role')
      .populate('executedBy', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    AgentProposal.countDocuments(query)
  ]);

  return { items, total, page: safePage, limit: safeLimit };
}

async function getProposalById(user, proposalId) {
  assertManagerOrAdmin(user, 'view agent proposals');
  const proposal = await AgentProposal.findOne({ proposalId })
    .populate('createdBy', 'name email role')
    .populate('approvedBy', 'name email role')
    .populate('rejectedBy', 'name email role')
    .populate('executedBy', 'name email role')
    .lean();

  if (!proposal) {
    const err = new Error('Agent proposal not found.');
    err.statusCode = 404;
    throw err;
  }
  assertDepartmentAccess(user, proposal.department);
  return proposal;
}

async function approveProposal({ req = null, user, proposalId }) {
  assertManagerOrAdmin(user, 'approve agent proposals');

  const existing = await AgentProposal.findOne({ proposalId });
  if (!existing) {
    const err = new Error('Agent proposal not found.');
    err.statusCode = 404;
    throw err;
  }
  assertDepartmentAccess(user, existing.department);

  if (!verifyProposalIntegrity(existing)) {
    const err = new Error('Proposal integrity verification failed. Proposal must be regenerated.');
    err.statusCode = 409;
    throw err;
  }

  if (existing.expiresAt && existing.expiresAt <= new Date()) {
    await AgentProposal.updateOne({ _id: existing._id, status: 'PENDING_APPROVAL' }, { $set: { status: 'EXPIRED' } });
    const err = new Error('Cannot approve an expired proposal.');
    err.statusCode = 409;
    throw err;
  }

  if (existing.status !== 'PENDING_APPROVAL') {
    const err = new Error(`Proposal cannot be approved in its current state (${existing.status}).`);
    err.statusCode = 409;
    throw err;
  }

  // Atomic state transition prevents duplicate/concurrent approvals
  const updated = await AgentProposal.findOneAndUpdate(
    { _id: existing._id, status: 'PENDING_APPROVAL', version: existing.version },
    {
      $set: {
        status: 'APPROVED',
        approvedBy: user._id,
        approvedAt: new Date()
      }
    },
    { new: true }
  );

  if (!updated) {
    const err = new Error('Proposal was already approved or modified concurrently.');
    err.statusCode = 409;
    throw err;
  }

  await logAuditEvent(req, {
    actor: user,
    action: 'AGENT_PROPOSAL_APPROVED',
    targetModel: 'AgentProposal',
    targetId: updated._id,
    description: `Agent proposal ${updated.proposalId} approved by ${user.name}`,
    details: { proposalId: updated.proposalId, department: updated.department }
  });

  emitAgentEvent(req, updated.department, 'agent_proposal_approved', {
    proposalId: updated.proposalId,
    approvedBy: user.name,
    status: updated.status
  });

  return updated;
}

async function rejectProposal({ req = null, user, proposalId, reason = 'Rejected by reviewer' }) {
  assertManagerOrAdmin(user, 'reject agent proposals');

  const existing = await AgentProposal.findOne({ proposalId });
  if (!existing) {
    const err = new Error('Agent proposal not found.');
    err.statusCode = 404;
    throw err;
  }
  assertDepartmentAccess(user, existing.department);

  const updated = await AgentProposal.findOneAndUpdate(
    { _id: existing._id, status: { $in: ['DRAFT', 'PENDING_APPROVAL'] } },
    {
      $set: {
        status: 'REJECTED',
        rejectedBy: user._id,
        rejectedAt: new Date(),
        rejectionReason: String(reason || 'Rejected by reviewer').substring(0, 500)
      }
    },
    { new: true }
  );

  if (!updated) {
    const err = new Error(`Proposal cannot be rejected in its current state (${existing.status}).`);
    err.statusCode = 409;
    throw err;
  }

  await logAuditEvent(req, {
    actor: user,
    action: 'AGENT_PROPOSAL_REJECTED',
    targetModel: 'AgentProposal',
    targetId: updated._id,
    description: `Agent proposal ${updated.proposalId} rejected by ${user.name}`,
    details: { proposalId: updated.proposalId, reason: updated.rejectionReason }
  });

  emitAgentEvent(req, updated.department, 'agent_proposal_rejected', {
    proposalId: updated.proposalId,
    rejectedBy: user.name,
    status: updated.status
  });

  return updated;
}

module.exports = {
  createProposal,
  listProposals,
  getProposalById,
  approveProposal,
  rejectProposal,
  emitAgentEvent
};
