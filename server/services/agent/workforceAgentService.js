const { getAuthorizedDepartmentSnapshot } = require('./agentContextService');
const { invokeTool } = require('./agentToolRegistry');
const { classifyAgentIntent, selectToolsForIntent } = require('./agentPlanner');
const {
  MAX_AGENT_ITERATIONS,
  validateAgentMessage,
  assertManagerOrAdmin
} = require('./agentPolicyService');
const { buildWorkloadExplanation, buildTriageExplanation } = require('./agentExplanationService');
const { getProviderStatus } = require('../aiAssistantService');

function normalizeCandidate(c) {
  return {
    employeeId: String(c.employee?._id || c.employeeId || ''),
    name: c.employee?.name || c.name || 'Employee',
    suitabilityScore: typeof c.score === 'number' ? c.score : (c.suitabilityScore ?? 0),
    activeTasks: c.workload?.activeTasks ?? c.activeTasks ?? 0,
    reasons: c.reasons || []
  };
}

async function analyzeWorkload({ req = null, user, department = null, createProposalFlag = false }) {
  assertManagerOrAdmin(user, 'run workload analysis');

  const toolsUsed = [];
  const snap = await getAuthorizedDepartmentSnapshot(user, department);
  toolsUsed.push('getDepartmentWorkload');

  const anomalyResult = await invokeTool('detectWorkloadAnomalies', {
    req,
    user,
    args: { department: snap.department === 'Organization' ? null : snap.department, limit: 20 }
  });
  toolsUsed.push('detectWorkloadAnomalies');

  const anomalyMap = new Map((anomalyResult.results || []).map((r) => [String(r.employeeId), r]));

  const overloadedEmployees = [];
  const moderateEmployees = [];
  const availableEmployees = [];

  for (const emp of snap.employees) {
    const id = String(emp._id);
    const ml = anomalyMap.get(id) || { mlAvailable: false };
    const isMlHigh = ml.mlAvailable && (ml.is_anomaly || ml.anomaly_category === 'High Workload Anomaly');
    const isMlElevated = ml.mlAvailable && ml.anomaly_category === 'Elevated Workload';
    const isHeuristicOverload = emp.activeTaskCount >= (emp.maxConcurrentTasks || 5) || emp.capacityRatio >= 1.0;

    const record = {
      employeeId: id,
      name: emp.name,
      department: emp.department,
      activeTaskCount: emp.activeTaskCount,
      maxConcurrentTasks: emp.maxConcurrentTasks || 5,
      openPlannedHours: emp.openPlannedHours,
      capacityRatio: emp.capacityRatio,
      availableCapacity: emp.availableCapacity,
      onApprovedLeave: emp.onApprovedLeave,
      mlAnomaly: ml.mlAvailable
        ? {
            available: true,
            score: ml.anomaly_score,
            category: ml.anomaly_category,
            isAnomaly: ml.is_anomaly,
            indicators: ml.contributing_indicators || []
          }
        : { available: false, reason: 'ML anomaly service unavailable' }
    };

    if (isMlHigh || isHeuristicOverload) {
      overloadedEmployees.push(record);
    } else if (isMlElevated || emp.capacityRatio >= 0.7) {
      moderateEmployees.push(record);
    } else if (!emp.onApprovedLeave && emp.availableCapacity > 0) {
      availableEmployees.push(record);
    }
  }

  // Generate reassignment recommendations for eligible (non-completed) tasks on overloaded employees
  const proposedActions = [];
  const recommendationReasons = [];
  let mlDurationUsed = false;

  const overloadedIds = new Set(overloadedEmployees.map((e) => e.employeeId));
  const candidateTasks = snap.tasks
    .filter((t) => t.assignedTo && overloadedIds.has(String(t.assignedTo)) && t.status !== 'completed')
    .slice(0, 5);

  let iterations = 0;
  for (const task of candidateTasks) {
    if (iterations >= MAX_AGENT_ITERATIONS) break;
    iterations++;

    const rec = await invokeTool('recommendTaskAssignees', {
      req,
      user,
      args: { taskId: String(task._id), limit: 3 }
    });
    if (!toolsUsed.includes('recommendTaskAssignees')) toolsUsed.push('recommendTaskAssignees');

    const recList = (rec.recommendations || rec.candidates || []).map(normalizeCandidate);
    const best = recList.find(
      (c) => c.employeeId !== String(task.assignedTo) && availableEmployees.some((a) => a.employeeId === c.employeeId)
    ) || recList.find((c) => c.employeeId !== String(task.assignedTo));

    if (!best) continue;

    let predictedHours = null;
    const durRes = await invokeTool('predictTaskDuration', {
      req,
      user,
      args: {
        taskTitle: task.title,
        plannedHours: task.plannedHours || 8,
        projectId: task.project || null,
        isContainer: Boolean(task.isContainer),
        hasParent: false,
        department: task.department || snap.department
      }
    });
    if (!toolsUsed.includes('predictTaskDuration')) toolsUsed.push('predictTaskDuration');
    if (durRes.available && durRes.prediction) {
      predictedHours = durRes.prediction.predicted_duration_hours;
      mlDurationUsed = true;
    }

    const fromEmp = overloadedEmployees.find((e) => e.employeeId === String(task.assignedTo));
    const reason = best.reasons?.length
      ? `${best.reasons.slice(0, 2).join('; ')} (Suitability ${best.suitabilityScore}/100)`
      : `Smart Assignment suitability ${best.suitabilityScore}/100`;

    proposedActions.push({
      taskId: task._id,
      taskTitle: task.title,
      currentAssigneeId: task.assignedTo,
      currentAssigneeName: fromEmp ? fromEmp.name : 'Current Assignee',
      proposedAssigneeId: best.employeeId,
      proposedAssigneeName: best.name,
      suitabilityScore: best.suitabilityScore,
      predictedDurationHours: predictedHours,
      plannedHours: task.plannedHours || null,
      reason,
      expectedImprovement: `Reduces ${fromEmp ? fromEmp.name : 'overloaded employee'} active load from ${fromEmp?.activeTaskCount || '?'} to ${Math.max(0, (fromEmp?.activeTaskCount || 1) - 1)} tasks`
    });
    recommendationReasons.push(`Transfer "${task.title}" to ${best.name}: ${reason}`);
  }

  let proposal = null;
  if (createProposalFlag && proposedActions.length > 0) {
    proposal = await invokeTool('createReassignmentProposal', {
      req,
      user,
      args: {
        department: snap.department,
        proposalType: 'workload_rebalance',
        title: `Workload Rebalance Plan — ${snap.department}`,
        description: buildWorkloadExplanation({
          overloadedEmployees,
          availableEmployees,
          proposedActions,
          mlAnomalyUsed: anomalyResult.mlAvailable,
          mlDurationUsed
        }),
        proposedActions,
        recommendationReasons,
        modelPredictions: {
          mlAvailable: anomalyResult.mlAvailable || mlDurationUsed,
          anomalyModel: anomalyResult.mlAvailable ? 'IsolationForest(contamination=0.08)' : null,
          durationModel: mlDurationUsed ? 'HistGradientBoostingRegressor' : null,
          notes: anomalyResult.mlAvailable ? 'Live FastAPI ML predictions included.' : 'ML service offline; heuristic capacity metrics used.'
        },
        riskLevel: overloadedEmployees.length >= 3 ? 'high' : overloadedEmployees.length >= 1 ? 'medium' : 'low'
      }
    });
    toolsUsed.push('createReassignmentProposal');
  }

  const explanation = buildWorkloadExplanation({
    overloadedEmployees,
    availableEmployees,
    proposedActions,
    mlAnomalyUsed: anomalyResult.mlAvailable,
    mlDurationUsed
  });

  return {
    department: snap.department,
    mlAvailable: anomalyResult.mlAvailable,
    summary: {
      totalEmployees: snap.employees.length,
      overloadedCount: overloadedEmployees.length,
      moderateCount: moderateEmployees.length,
      availableCapacityCount: availableEmployees.length,
      activeTasks: snap.tasks.length
    },
    overloadedEmployees,
    moderateEmployees,
    availableEmployees,
    recommendations: proposedActions,
    explanation,
    proposalId: proposal ? proposal.proposalId : null,
    proposal,
    toolsUsed
  };
}

async function analyzeTasks({ req = null, user, department = null, createProposalFlag = false }) {
  assertManagerOrAdmin(user, 'run task triage analysis');

  const toolsUsed = [];
  const snap = await getAuthorizedDepartmentSnapshot(user, department);
  toolsUsed.push('getDepartmentTaskSummary');

  const now = new Date();
  const soon = new Date(now.getTime() + 48 * 60 * 60 * 1000);

  const overdueTasks = snap.tasks.filter((t) => t.status === 'overdue' || (t.dueDate && new Date(t.dueDate) < now));
  const unassignedTasks = snap.tasks.filter((t) => !t.assignedTo);
  const urgentTasks = snap.tasks.filter(
    (t) => t.priority === 'high' || (t.dueDate && new Date(t.dueDate) >= now && new Date(t.dueDate) <= soon)
  );

  if (overdueTasks.length) toolsUsed.push('getOverdueTasks');
  if (unassignedTasks.length) toolsUsed.push('getUnassignedTasks');

  // Combine unique priority triage targets
  const seen = new Set();
  const triageTargets = [];
  for (const t of [...unassignedTasks, ...overdueTasks, ...urgentTasks]) {
    const id = String(t._id);
    if (!seen.has(id) && t.status !== 'completed') {
      seen.add(id);
      triageTargets.push(t);
    }
    if (triageTargets.length >= 5) break;
  }

  const triageRecommendations = [];
  const proposedActions = [];
  let mlDurationUsed = false;

  for (const task of triageTargets) {
    let predictedDurationHours = null;
    const durRes = await invokeTool('predictTaskDuration', {
      req,
      user,
      args: {
        taskTitle: task.title,
        plannedHours: task.plannedHours || 8,
        projectId: task.project || null,
        isContainer: Boolean(task.isContainer),
        hasParent: false,
        department: task.department || snap.department
      }
    });
    if (!toolsUsed.includes('predictTaskDuration')) toolsUsed.push('predictTaskDuration');
    if (durRes.available && durRes.prediction) {
      predictedDurationHours = durRes.prediction.predicted_duration_hours;
      mlDurationUsed = true;
    }

    const rec = await invokeTool('recommendTaskAssignees', {
      req,
      user,
      args: { taskId: String(task._id), limit: 3 }
    });
    if (!toolsUsed.includes('recommendTaskAssignees')) toolsUsed.push('recommendTaskAssignees');

    const recList = (rec.recommendations || rec.candidates || []).map(normalizeCandidate);
    const candidates = recList.slice(0, 3).map((c) => ({
      employeeId: c.employeeId,
      name: c.name,
      suitabilityScore: c.suitabilityScore,
      activeTasks: c.activeTasks,
      predictedDurationHours,
      explanation: (c.reasons || []).join('; ')
    }));

    const unrealisticEstimate = predictedDurationHours !== null && task.plannedHours > 0 && predictedDurationHours > task.plannedHours * 1.5;

    triageRecommendations.push({
      taskId: String(task._id),
      title: task.title,
      status: task.status,
      priority: task.priority,
      plannedHours: task.plannedHours || null,
      predictedDurationHours,
      unrealisticEstimate,
      candidates
    });

    const topCandidate = candidates.find((c) => String(c.employeeId) !== String(task.assignedTo || ''));
    if (topCandidate) {
      proposedActions.push({
        taskId: task._id,
        taskTitle: task.title,
        currentAssigneeId: task.assignedTo || null,
        currentAssigneeName: task.assignedTo ? 'Current Assignee' : 'Unassigned',
        proposedAssigneeId: topCandidate.employeeId,
        proposedAssigneeName: topCandidate.name,
        suitabilityScore: topCandidate.suitabilityScore,
        predictedDurationHours,
        plannedHours: task.plannedHours || null,
        reason: topCandidate.explanation || `Top triage candidate (${topCandidate.suitabilityScore}/100)`,
        expectedImprovement: `Assigns urgent/triage task to best available candidate (${topCandidate.name})`
      });
    }
  }

  let proposal = null;
  if (createProposalFlag && proposedActions.length > 0) {
    proposal = await invokeTool('createReassignmentProposal', {
      req,
      user,
      args: {
        department: snap.department,
        proposalType: 'task_triage',
        title: `Task Triage & Assignment Plan — ${snap.department}`,
        description: buildTriageExplanation({
          overdueCount: overdueTasks.length,
          unassignedCount: unassignedTasks.length,
          urgentCount: urgentTasks.length,
          proposedActions,
          mlDurationUsed
        }),
        proposedActions,
        recommendationReasons: proposedActions.map((a) => `${a.taskTitle} -> ${a.proposedAssigneeName}: ${a.reason}`),
        modelPredictions: {
          mlAvailable: mlDurationUsed,
          durationModel: mlDurationUsed ? 'HistGradientBoostingRegressor' : null,
          notes: mlDurationUsed ? 'Includes live HistGradientBoosting duration estimates.' : 'ML duration service unavailable.'
        },
        riskLevel: overdueTasks.length >= 3 ? 'high' : 'medium'
      }
    });
    toolsUsed.push('createReassignmentProposal');
  }

  return {
    department: snap.department,
    mlDurationUsed,
    summary: {
      totalActive: snap.tasks.length,
      overdueCount: overdueTasks.length,
      unassignedCount: unassignedTasks.length,
      urgentCount: urgentTasks.length
    },
    triageItems: triageRecommendations,
    recommendations: proposedActions,
    explanation: buildTriageExplanation({
      overdueCount: overdueTasks.length,
      unassignedCount: unassignedTasks.length,
      urgentCount: urgentTasks.length,
      proposedActions,
      mlDurationUsed
    }),
    proposalId: proposal ? proposal.proposalId : null,
    proposal,
    toolsUsed
  };
}

async function analyzeDepartment({ req = null, user, department = null }) {
  assertManagerOrAdmin(user, 'run department intelligence analysis');
  const [workload, triage] = await Promise.all([
    analyzeWorkload({ req, user, department, createProposalFlag: false }),
    analyzeTasks({ req, user, department, createProposalFlag: false })
  ]);

  return {
    department: workload.department,
    mlAvailable: workload.mlAvailable || triage.mlDurationUsed,
    workloadSummary: workload.summary,
    taskSummary: triage.summary,
    overloadedEmployees: workload.overloadedEmployees,
    availableEmployees: workload.availableEmployees,
    triageItems: triage.triageItems,
    recommendations: [...workload.recommendations, ...triage.recommendations].slice(0, 10),
    explanation: `${workload.explanation} ${triage.explanation}`,
    toolsUsed: Array.from(new Set([...workload.toolsUsed, ...triage.toolsUsed]))
  };
}

async function handleChat({ req = null, user, message, conversationId = null }) {
  const injectionErr = validateAgentMessage(message);
  if (injectionErr) {
    const err = new Error(injectionErr);
    err.statusCode = 400;
    throw err;
  }

  const intent = classifyAgentIntent(message);
  const providerInfo = getProviderStatus();
  const isEmployeeOnly = !user.isAdmin && String(user.role || '').toLowerCase() === 'employee';

  if (isEmployeeOnly) {
    const selfWorkload = await invokeTool('getEmployeeWorkload', { req, user, args: { employeeId: String(user._id) } });
    return {
      conversationId: conversationId || `conv-${Date.now()}`,
      intent: 'self_workload',
      provider: providerInfo.provider,
      toolsUsed: ['getEmployeeWorkload'],
      response: `You currently have ${selfWorkload.activeTaskCount} active task(s) (capacity ${selfWorkload.activeTaskCount}/${selfWorkload.maxConcurrentTasks}) and a productivity score of ${selfWorkload.productivityScore}/100. Department-wide analysis and task reassignment proposals require Manager or Administrator privileges.`,
      recommendations: [],
      proposalId: null
    };
  }

  if (intent === 'workload_rebalance') {
    const res = await analyzeWorkload({ req, user, createProposalFlag: true });
    return {
      conversationId: conversationId || `conv-${Date.now()}`,
      intent,
      provider: providerInfo.provider,
      toolsUsed: res.toolsUsed,
      response: res.proposalId
        ? `${res.explanation} Created proposal ${res.proposalId} (status: PENDING_APPROVAL) awaiting your explicit confirmation.`
        : res.explanation,
      recommendations: res.recommendations,
      proposalId: res.proposalId,
      proposal: res.proposal
    };
  }

  if (intent === 'workload_analysis') {
    const res = await analyzeWorkload({ req, user, createProposalFlag: false });
    return {
      conversationId: conversationId || `conv-${Date.now()}`,
      intent,
      provider: providerInfo.provider,
      toolsUsed: res.toolsUsed,
      response: res.explanation,
      recommendations: res.recommendations,
      proposalId: null,
      analysis: res
    };
  }

  if (intent === 'task_triage' || intent === 'overdue_triage' || intent === 'unassigned_triage' || intent === 'duration_prediction') {
    const createProp = /suggest|assign|plan|triage/.test(String(message).toLowerCase());
    const res = await analyzeTasks({ req, user, createProposalFlag: createProp });
    return {
      conversationId: conversationId || `conv-${Date.now()}`,
      intent,
      provider: providerInfo.provider,
      toolsUsed: res.toolsUsed,
      response: res.proposalId
        ? `${res.explanation} Created proposal ${res.proposalId} (PENDING_APPROVAL).`
        : res.explanation,
      recommendations: res.recommendations,
      proposalId: res.proposalId,
      proposal: res.proposal,
      triageItems: res.triageItems
    };
  }

  if (intent === 'proposal_status') {
    const history = await invokeTool('getAgentExecutionHistory', { req, user, args: { page: 1, limit: 5 } });
    return {
      conversationId: conversationId || `conv-${Date.now()}`,
      intent,
      provider: providerInfo.provider,
      toolsUsed: ['getAgentExecutionHistory'],
      response: `Found ${history.total} execution record(s) in your authorized scope.`,
      recommendations: [],
      proposalId: null,
      executions: history.items
    };
  }

  const deptRes = await analyzeDepartment({ req, user });
  return {
    conversationId: conversationId || `conv-${Date.now()}`,
    intent,
    provider: providerInfo.provider,
    toolsUsed: selectToolsForIntent(intent),
    response: deptRes.explanation,
    recommendations: deptRes.recommendations,
    proposalId: null,
    analysis: deptRes
  };
}

module.exports = {
  analyzeWorkload,
  analyzeTasks,
  analyzeDepartment,
  handleChat
};
