function classifyAgentIntent(message) {
  const q = String(message || '').toLowerCase();

  if (/(redistribut|rebalanc|rebalance\s+plan|shift\s+tasks|transfer\s+tasks)/.test(q)) {
    return 'workload_rebalance';
  }
  if (/(overload|overloaded|burnout|unusual\s+workload|anomal|capacity|available)/.test(q)) {
    return 'workload_analysis';
  }
  if (/(triage|immediate\s+attention|urgent|approaching\s+deadline|unrealistic)/.test(q)) {
    return 'task_triage';
  }
  if (/(overdue)/.test(q)) {
    return 'overdue_triage';
  }
  if (/(unassigned|suggest\s+employee|who\s+should\s+take)/.test(q)) {
    return 'unassigned_triage';
  }
  if (/(predict|duration|completion\s+time|how\s+long)/.test(q)) {
    return 'duration_prediction';
  }
  if (/(proposal|execution|history|approved|pending\s+approval)/.test(q)) {
    return 'proposal_status';
  }
  return 'general_overview';
}

function selectToolsForIntent(intent) {
  switch (intent) {
    case 'workload_rebalance':
      return ['getDepartmentWorkload', 'detectWorkloadAnomalies', 'recommendTaskAssignees', 'predictTaskDuration', 'createReassignmentProposal'];
    case 'workload_analysis':
      return ['getDepartmentWorkload', 'detectWorkloadAnomalies', 'getEmployeeAvailability'];
    case 'task_triage':
    case 'overdue_triage':
    case 'unassigned_triage':
    case 'duration_prediction':
      return ['getDepartmentTaskSummary', 'getOverdueTasks', 'getUnassignedTasks', 'predictTaskDuration', 'recommendTaskAssignees'];
    case 'proposal_status':
      return ['getAgentExecutionHistory'];
    default:
      return ['getDepartmentTaskSummary', 'getDepartmentWorkload'];
  }
}

module.exports = {
  classifyAgentIntent,
  selectToolsForIntent
};
