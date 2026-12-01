const Employee = require('../../models/Employee');
const Task = require('../../models/Task');
const Leave = require('../../models/Leave');
const { resolveAgentScope } = require('./agentPolicyService');

async function getOnLeaveEmployeeSet(referenceDate = new Date()) {
  const activeLeaves = await Leave.find({
    status: 'Approved',
    startDate: { $lte: referenceDate },
    endDate: { $gte: referenceDate }
  }).select('employee').lean();
  return new Set(activeLeaves.map((l) => String(l.employee)));
}

async function getAuthorizedDepartmentSnapshot(user, requestedDepartment = null) {
  const scope = resolveAgentScope(user, requestedDepartment);
  const deptFilter = scope.department ? { department: scope.department } : {};

  // Exclude disabled/terminated employees; never return password or refreshTokenHash
  const empFilter = scope.employeeId
    ? { _id: scope.employeeId, status: { $nin: ['disabled', 'terminated'] } }
    : { ...deptFilter, status: { $nin: ['disabled', 'terminated'] } };

  const employees = await Employee.find(empFilter)
    .select('name email role department status skills competencyLevel maxConcurrentTasks productivityScore totalLoginHours tasksAssigned tasksDone')
    .lean();

  const empIds = employees.map((e) => e._id);
  const taskFilter = scope.employeeId
    ? { assignedTo: scope.employeeId }
    : scope.department
      ? { $or: [{ department: scope.department }, { assignedTo: { $in: empIds } }] }
      : {};

  const tasks = await Task.find({
    ...taskFilter,
    status: { $in: ['pending', 'in-progress', 'overdue'] }
  })
    .select('title description priority status dueDate plannedHours project isContainer assignedTo department requiredSkills mlPredictedHours updatedAt createdAt')
    .sort({ dueDate: 1, priority: -1 })
    .limit(500)
    .lean();

  const onLeaveSet = await getOnLeaveEmployeeSet(new Date());

  const activeCountByEmp = new Map();
  const plannedHoursByEmp = new Map();
  for (const t of tasks) {
    if (t.assignedTo) {
      const id = String(t.assignedTo);
      activeCountByEmp.set(id, (activeCountByEmp.get(id) || 0) + 1);
      plannedHoursByEmp.set(id, (plannedHoursByEmp.get(id) || 0) + (Number(t.plannedHours) || 0));
    }
  }

  const enrichedEmployees = employees.map((e) => {
    const id = String(e._id);
    const activeTaskCount = activeCountByEmp.get(id) || 0;
    const maxTasks = e.maxConcurrentTasks || 5;
    const capacityRatio = Math.round((activeTaskCount / Math.max(1, maxTasks)) * 100) / 100;
    return {
      ...e,
      activeTaskCount,
      openPlannedHours: Math.round((plannedHoursByEmp.get(id) || 0) * 10) / 10,
      capacityRatio,
      onApprovedLeave: onLeaveSet.has(id),
      availableCapacity: Math.max(0, maxTasks - activeTaskCount)
    };
  });

  return {
    scope,
    department: scope.department || 'Organization',
    employees: enrichedEmployees,
    tasks,
    onLeaveSet
  };
}

module.exports = {
  getOnLeaveEmployeeSet,
  getAuthorizedDepartmentSnapshot
};
