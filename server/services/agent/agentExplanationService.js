function buildWorkloadExplanation({
  overloadedEmployees,
  availableEmployees,
  proposedActions,
  mlAnomalyUsed,
  mlDurationUsed
}) {
  const lines = [];

  if (overloadedEmployees.length === 0) {
    lines.push('No employees in the authorized scope currently exceed overload or anomaly thresholds.');
  } else {
    lines.push(
      `Identified ${overloadedEmployees.length} overloaded employee(s) based on ${
        mlAnomalyUsed ? 'IsolationForest ML anomaly scores and active task capacity' : 'heuristic active task capacity (ML anomaly service unavailable)'
      }.`
    );
  }

  if (availableEmployees.length > 0) {
    lines.push(`${availableEmployees.length} eligible teammate(s) have available task capacity and are not on approved leave.`);
  }

  if (proposedActions.length > 0) {
    lines.push(
      `Prepared ${proposedActions.length} reassignment recommendation(s) using deterministic Smart Assignment suitability scoring${
        mlDurationUsed ? ' enriched with HistGradientBoosting ML task-duration predictions' : ''
      }.`
    );
  }

  return lines.join(' ');
}

function buildTriageExplanation({ overdueCount, unassignedCount, urgentCount, proposedActions, mlDurationUsed }) {
  return (
    `Scanned active backlog: ${overdueCount} overdue, ${unassignedCount} unassigned, and ${urgentCount} high-priority/approaching-deadline task(s). ` +
    `Generated ${proposedActions.length} candidate recommendation(s) via Smart Assignment suitability scoring` +
    `${mlDurationUsed ? ' with HistGradientBoosting ML duration estimates.' : ' (ML duration service unavailable; heuristic planned hours shown).'}`
  );
}

module.exports = {
  buildWorkloadExplanation,
  buildTriageExplanation
};
