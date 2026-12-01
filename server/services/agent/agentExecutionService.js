const crypto = require('crypto');
const AgentProposal = require('../../models/AgentProposal');
const AgentExecution = require('../../models/AgentExecution');
const Task = require('../../models/Task');
const smartAssignmentService = require('../smartAssignmentService');
const { withTransaction } = require('../../utils/dbTransaction');
const { logAuditEvent } = require('../../utils/auditLogger');
const {
  assertManagerOrAdmin,
  assertDepartmentAccess,
  verifyProposalIntegrity
} = require('./agentPolicyService');
const { emitAgentEvent } = require('./agentApprovalService');

async function executeProposal({ req = null, user, proposalId }) {
  assertManagerOrAdmin(user, 'execute agent proposals');

  const existing = await AgentProposal.findOne({ proposalId });
  if (!existing) {
    const err = new Error('Agent proposal not found.');
    err.statusCode = 404;
    throw err;
  }
  assertDepartmentAccess(user, existing.department);

  if (!verifyProposalIntegrity(existing)) {
    const err = new Error('Proposal integrity check failed. Execution blocked.');
    err.statusCode = 409;
    throw err;
  }

  if (existing.expiresAt && existing.expiresAt <= new Date()) {
    await AgentProposal.updateOne({ _id: existing._id, status: { $in: ['PENDING_APPROVAL', 'APPROVED'] } }, { $set: { status: 'EXPIRED' } });
    const err = new Error('Proposal has expired and cannot be executed.');
    err.statusCode = 409;
    throw err;
  }

  if (existing.status !== 'APPROVED') {
    const err = new Error(`Proposal must be APPROVED before execution (current state: ${existing.status}).`);
    err.statusCode = 409;
    throw err;
  }

  // Atomic lock: transition APPROVED -> EXECUTING to block concurrent/duplicate executions
  const claimed = await AgentProposal.findOneAndUpdate(
    { _id: existing._id, status: 'APPROVED' },
    { $set: { status: 'EXECUTING', executedBy: user._id } },
    { new: true }
  );

  if (!claimed) {
    const err = new Error('Duplicate or concurrent execution blocked: proposal is already executing or executed.');
    err.statusCode = 409;
    throw err;
  }

  const executionId = `EXEC-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const execution = await AgentExecution.create({
    executionId,
    proposalId: claimed.proposalId,
    proposalRef: claimed._id,
    initiatedBy: user._id,
    approvedBy: claimed.approvedBy || user._id,
    department: claimed.department,
    executionStatus: 'EXECUTING',
    executionStartedAt: new Date()
  });

  const actionResults = [];
  let failureReason = null;

  try {
    await withTransaction(async () => {
      for (const action of claimed.proposedActions) {
        const liveTask = await Task.findById(action.taskId);
        if (!liveTask) {
          throw new Error(`Stale proposal: Task ${action.taskId} no longer exists.`);
        }
        if (liveTask.status === 'completed') {
          throw new Error(`Stale proposal: Task "${liveTask.title}" was already completed.`);
        }

        const currentAssigneeStr = liveTask.assignedTo ? String(liveTask.assignedTo) : null;
        if (currentAssigneeStr !== (action.taskAssigneeSnapshot || null)) {
          throw new Error(`Stale proposal: Task "${liveTask.title}" assignee changed after proposal creation.`);
        }
        if (action.taskUpdatedAtSnapshot && liveTask.updatedAt &&
            new Date(liveTask.updatedAt).getTime() !== new Date(action.taskUpdatedAtSnapshot).getTime()) {
          throw new Error(`Stale proposal: Task "${liveTask.title}" was modified after proposal creation.`);
        }

        await smartAssignmentService.assignTaskToEmployee({
          req,
          user,
          taskId: action.taskId,
          employeeId: action.proposedAssigneeId,
          mode: 'approved',
          score: action.suitabilityScore,
          reason: `[Agent ${claimed.proposalId}] ${action.reason}`
        });

        actionResults.push({
          taskId: action.taskId,
          taskTitle: action.taskTitle,
          status: 'success',
          previousAssigneeId: action.currentAssigneeId || null,
          newAssigneeId: action.proposedAssigneeId
        });
      }
    });

    const completedAt = new Date();
    await Promise.all([
      AgentProposal.updateOne({ _id: claimed._id }, { $set: { status: 'EXECUTED', executedAt: completedAt } }),
      AgentExecution.updateOne(
        { _id: execution._id },
        { $set: { executionStatus: 'EXECUTED', actionResults, executionCompletedAt: completedAt } }
      )
    ]);

    await logAuditEvent(req, {
      actor: user,
      action: 'AGENT_PROPOSAL_EXECUTED',
      targetModel: 'AgentExecution',
      targetId: execution._id,
      description: `Executed approved proposal ${claimed.proposalId} (${actionResults.length} action(s))`,
      details: { executionId, proposalId: claimed.proposalId, actionCount: actionResults.length }
    });

    emitAgentEvent(req, claimed.department, 'agent_execution_completed', {
      executionId,
      proposalId: claimed.proposalId,
      department: claimed.department,
      status: 'EXECUTED',
      actionCount: actionResults.length
    });

    const finalExecution = await AgentExecution.findById(execution._id).lean();
    return { proposalStatus: 'EXECUTED', execution: finalExecution };
  } catch (err) {
    failureReason = err.message || 'Execution failed';
    const completedAt = new Date();
    await Promise.all([
      AgentProposal.updateOne({ _id: claimed._id }, { $set: { status: 'FAILED', executedAt: completedAt } }),
      AgentExecution.updateOne(
        { _id: execution._id },
        { $set: { executionStatus: 'FAILED', actionResults, failureReason, executionCompletedAt: completedAt } }
      )
    ]);

    await logAuditEvent(req, {
      actor: user,
      action: 'AGENT_PROPOSAL_EXECUTION_FAILED',
      targetModel: 'AgentExecution',
      targetId: execution._id,
      status: 'failure',
      description: `Execution failed for proposal ${claimed.proposalId}: ${failureReason}`,
      details: { executionId, proposalId: claimed.proposalId, error: failureReason }
    });

    emitAgentEvent(req, claimed.department, 'agent_execution_failed', {
      executionId,
      proposalId: claimed.proposalId,
      department: claimed.department,
      error: failureReason
    });

    const outErr = new Error(failureReason);
    outErr.statusCode = err.statusCode || 409;
    throw outErr;
  }
}

async function listExecutions(user, { page = 1, limit = 20 } = {}) {
  assertManagerOrAdmin(user, 'view agent execution history');
  const query = {};
  if (user.role && !user.isAdmin && String(user.role).toLowerCase() !== 'admin') {
    query.department = user.department;
  }

  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const skip = (safePage - 1) * safeLimit;

  const [items, total] = await Promise.all([
    AgentExecution.find(query)
      .populate('initiatedBy', 'name email role')
      .populate('approvedBy', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    AgentExecution.countDocuments(query)
  ]);

  return { items, total, page: safePage, limit: safeLimit };
}

module.exports = {
  executeProposal,
  listExecutions
};
