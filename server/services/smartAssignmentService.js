const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const Task = require('../models/Task');
const Leave = require('../models/Leave');
const { isAdmin, isManager } = require('../middleware/auth');
const { logAuditEvent } = require('../utils/auditLogger');

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'task', 'work',
  'project', 'update', 'create', 'review', 'fix', 'build', 'new', 'phase', 'system'
]);

/**
 * Extract normalized skill/competency tokens from explicit requiredSkills and task text.
 */
function extractRequiredSkills(requiredSkills = [], title = '', description = '') {
  const tokens = new Set();
  if (Array.isArray(requiredSkills)) {
    for (const s of requiredSkills) {
      const clean = String(s || '').trim().toLowerCase();
      if (clean) tokens.add(clean);
    }
  }
  const text = `${title || ''} ${description || ''}`.toLowerCase();
  const words = text.split(/[^a-z0-9+#.-]+/).filter(w => w.length >= 3 && !STOP_WORDS.has(w));
  for (const w of words) {
    tokens.add(w);
  }
  return Array.from(tokens);
}

/**
 * Determine which employees are currently on approved leave.
 */
async function getOnLeaveEmployeeIds(referenceDate = new Date()) {
  const activeLeaves = await Leave.find({
    status: 'Approved',
    startDate: { $lte: referenceDate },
    endDate: { $gte: referenceDate }
  }).select('employee').lean();

  return new Set(activeLeaves.map(l => String(l.employee)));
}

/**
 * Recommend ranked employees for a task using skills, workload, priority/duration,
 * availability, department/project association, and historical completion performance.
 */
async function recommendAssignees({
  user,
  taskId = null,
  title = '',
  description = '',
  priority = 'medium',
  plannedHours = 8,
  department = null,
  project = null,
  requiredSkills = [],
  limit = 5
}) {
  if (!isAdmin(user) && !isManager(user)) {
    const err = new Error('Forbidden: Only Administrators or Department Managers can request task assignment recommendations.');
    err.statusCode = 403;
    throw err;
  }

  let existingTask = null;
  if (taskId) {
    if (mongoose.Types.ObjectId.isValid(taskId)) {
      existingTask = await Task.findById(taskId).lean();
    }
    if (!existingTask) {
      existingTask = await Task.findOne({ externalId: taskId }).lean();
    }
    if (!existingTask) {
      const err = new Error('Task not found.');
      err.statusCode = 404;
      throw err;
    }
    title = title || existingTask.title;
    description = description || existingTask.description || '';
    priority = priority || existingTask.priority || 'medium';
    plannedHours = plannedHours || existingTask.plannedHours || 8;
    department = department || existingTask.department || null;
    project = project || existingTask.project || null;
    if ((!requiredSkills || requiredSkills.length === 0) && Array.isArray(existingTask.requiredSkills)) {
      requiredSkills = existingTask.requiredSkills;
    }
  }

  // Enforce strict department isolation for Managers
  let targetDepartment = department ? String(department).trim() : null;
  if (!isAdmin(user)) {
    if (targetDepartment && user.department && targetDepartment !== user.department) {
      const err = new Error(`Forbidden: Managers cannot query assignment candidates outside their department (${user.department}).`);
      err.statusCode = 403;
      throw err;
    }
    targetDepartment = user.department;
  }

  const empQuery = {
    status: { $nin: ['disabled', 'terminated'] }
  };
  if (targetDepartment) {
    empQuery.department = targetDepartment;
  }

  // Cap candidate pool for performance on 20k+ dataset while prioritizing active/department staff
  const candidates = await Employee.find(empQuery)
    .select('name email role department status skills competencyLevel maxConcurrentTasks productivityScore tasksAssigned tasksDone')
    .sort({ status: 1, productivityScore: -1 })
    .limit(200)
    .lean();

  if (candidates.length === 0) {
    return {
      recommendations: [],
      excludedUnavailableCount: 0,
      departmentScope: targetDepartment || 'ALL',
      message: 'No eligible employees found in the specified scope.'
    };
  }

  const candidateIds = candidates.map(c => c._id);
  const [onLeaveSet, activeTaskAgg, projectHistoryAgg] = await Promise.all([
    getOnLeaveEmployeeIds(new Date()),
    Task.aggregate([
      {
        $match: {
          assignedTo: { $in: candidateIds },
          status: { $in: ['pending', 'in-progress', 'overdue'] }
        }
      },
      {
        $group: {
          _id: '$assignedTo',
          activeCount: { $sum: 1 },
          overdueCount: { $sum: { $cond: [{ $eq: ['$status', 'overdue'] }, 1, 0] } },
          pendingHours: { $sum: { $ifNull: ['$plannedHours', 4] } }
        }
      }
    ]),
    project
      ? Task.aggregate([
          {
            $match: {
              assignedTo: { $in: candidateIds },
              project: project
            }
          },
          {
            $group: {
              _id: '$assignedTo',
              projectTasks: { $sum: 1 }
            }
          }
        ])
      : Promise.resolve([])
  ]);

  const workloadMap = new Map();
  for (const row of activeTaskAgg) {
    workloadMap.set(String(row._id), row);
  }

  const projectMap = new Map();
  for (const row of projectHistoryAgg) {
    projectMap.set(String(row._id), row.projectTasks);
  }

  const skillTokens = extractRequiredSkills(requiredSkills, title, description);
  let excludedUnavailableCount = 0;
  const scored = [];

  for (const emp of candidates) {
    const empIdStr = String(emp._id);
    if (onLeaveSet.has(empIdStr)) {
      excludedUnavailableCount++;
      continue;
    }

    const workload = workloadMap.get(empIdStr) || { activeCount: 0, overdueCount: 0, pendingHours: 0 };
    const maxTasks = emp.maxConcurrentTasks || 5;
    const reasons = [];

    // 1. Skill & Competency Match (0 - 30)
    const empSkills = Array.isArray(emp.skills) ? emp.skills.map(s => String(s).toLowerCase()) : [];
    const roleTokens = String(emp.role || '').toLowerCase().split(/[^a-z0-9+#.-]+/).filter(Boolean);
    const empSkillSet = new Set([...empSkills, ...roleTokens]);

    const matchedSkills = skillTokens.filter(tok =>
      empSkillSet.has(tok) || empSkills.some(s => s.includes(tok) || tok.includes(s))
    );

    let skillScore = 10; // baseline domain competency
    if (skillTokens.length > 0 && matchedSkills.length > 0) {
      const ratio = Math.min(1, matchedSkills.length / Math.max(1, Math.min(skillTokens.length, 4)));
      skillScore = Math.round(12 + ratio * 18);
      reasons.push(`Matches skills/role: ${matchedSkills.slice(0, 3).join(', ')}`);
    } else if (empSkills.length > 0) {
      skillScore = 12;
    }

    if (priority === 'high' && (emp.competencyLevel === 'senior' || emp.competencyLevel === 'lead')) {
      skillScore = Math.min(30, skillScore + 4);
      reasons.push(`${emp.competencyLevel} competency suited for high-priority task`);
    }

    // 2. Current Workload & Capacity (0 - 25)
    const capacityRatio = workload.activeCount / maxTasks;
    let workloadScore = Math.max(0, Math.round(25 * (1 - Math.min(1, capacityRatio))));
    if (workload.overdueCount > 0) {
      workloadScore = Math.max(0, workloadScore - workload.overdueCount * 4);
    }
    if (Number(plannedHours) >= 16 && workload.pendingHours > 30) {
      workloadScore = Math.max(0, workloadScore - 5);
    }
    reasons.push(`Current workload: ${workload.activeCount}/${maxTasks} active tasks (${workload.pendingHours}h pending)`);

    // 3. Historical Task Completion Performance (0 - 20)
    const assigned = emp.tasksAssigned || 0;
    const done = emp.tasksDone || 0;
    const completionRate = assigned > 0 ? Math.min(1, done / assigned) : 0.7; // neutral prior for new staff
    const prodNorm = Math.min(1, (emp.productivityScore || 50) / 100);
    const performanceScore = Math.round(completionRate * 12 + prodNorm * 8);
    if (assigned > 0) {
      reasons.push(`${Math.round(completionRate * 100)}% historical completion rate (${done}/${assigned})`);
    } else {
      reasons.push(`Productivity score ${emp.productivityScore || 0}/100`);
    }

    // 4. Department & Project Association (0 - 15)
    let associationScore = 0;
    if (!targetDepartment || emp.department === targetDepartment) {
      associationScore += 10;
      if (targetDepartment) reasons.push(`Member of ${emp.department} department`);
    }
    if (project && (projectMap.get(empIdStr) || 0) > 0) {
      associationScore += 5;
      reasons.push(`Prior experience on project ${project}`);
    }

    // 5. Availability (0 - 10)
    let availabilityScore = 2;
    if (emp.status === 'active') {
      availabilityScore = 10;
      reasons.push('Currently active and available');
    } else if (emp.status === 'break') {
      availabilityScore = 5;
      reasons.push('Currently on short break');
    } else {
      reasons.push('Available (currently offline/inactive)');
    }

    const totalScore = Math.min(100, skillScore + workloadScore + performanceScore + associationScore + availabilityScore);

    scored.push({
      employee: {
        _id: emp._id,
        name: emp.name,
        email: emp.email,
        role: emp.role,
        department: emp.department,
        status: emp.status,
        competencyLevel: emp.competencyLevel || 'mid',
        skills: emp.skills || []
      },
      score: totalScore,
      breakdown: {
        skillScore,
        workloadScore,
        performanceScore,
        associationScore,
        availabilityScore
      },
      workload: {
        activeTasks: workload.activeCount,
        maxConcurrentTasks: maxTasks,
        overdueTasks: workload.overdueCount,
        pendingHours: workload.pendingHours
      },
      reasons
    });
  }

  scored.sort((a, b) => b.score - a.score);

  const safeLimit = Math.min(Math.max(1, Number(limit) || 5), 20);
  return {
    recommendations: scored.slice(0, safeLimit),
    totalEligibleEvaluated: scored.length,
    excludedUnavailableCount,
    departmentScope: targetDepartment || 'ALL',
    extractedSkills: skillTokens.slice(0, 8)
  };
}

/**
 * Validate and execute a task assignment (smart recommendation approval or manager override).
 */
async function assignTaskToEmployee({
  req,
  taskId,
  employeeId,
  mode = 'smart_recommended',
  score = null,
  reason = ''
}) {
  const user = req.user;
  if (!isAdmin(user) && !isManager(user)) {
    const err = new Error('Forbidden: Only Administrators or Department Managers can assign tasks.');
    err.statusCode = 403;
    throw err;
  }

  if (!employeeId || !mongoose.Types.ObjectId.isValid(employeeId)) {
    const err = new Error('Valid employeeId is required.');
    err.statusCode = 400;
    throw err;
  }

  let task = null;
  if (mongoose.Types.ObjectId.isValid(taskId)) {
    task = await Task.findById(taskId);
  }
  if (!task) {
    task = await Task.findOne({ externalId: taskId });
  }
  if (!task) {
    const err = new Error('Task not found.');
    err.statusCode = 404;
    throw err;
  }

  const targetEmp = await Employee.findById(employeeId);
  if (!targetEmp) {
    const err = new Error('Target employee not found.');
    err.statusCode = 404;
    throw err;
  }

  // Enforce RBAC department isolation for Managers
  if (!isAdmin(user)) {
    if (user.department && targetEmp.department !== user.department) {
      const err = new Error(`Forbidden: Cannot assign tasks to employees outside your department (${user.department}).`);
      err.statusCode = 403;
      throw err;
    }
    if (user.department && task.department && task.department !== user.department) {
      const err = new Error(`Forbidden: Cannot modify tasks outside your department (${user.department}).`);
      err.statusCode = 403;
      throw err;
    }
  }

  // Prevent assigning to disabled/terminated employees
  if (targetEmp.status === 'disabled' || targetEmp.status === 'terminated') {
    const err = new Error(`Assignment blocked: Employee ${targetEmp.name} is ${targetEmp.status}.`);
    err.statusCode = 400;
    throw err;
  }

  // Prevent assigning to employees on approved leave
  const onLeaveSet = await getOnLeaveEmployeeIds(new Date());
  if (onLeaveSet.has(String(targetEmp._id))) {
    const err = new Error(`Assignment blocked: Employee ${targetEmp.name} is currently on approved leave.`);
    err.statusCode = 400;
    throw err;
  }

  // Prevent duplicate assignment to the exact same employee
  if (task.assignedTo && String(task.assignedTo) === String(targetEmp._id)) {
    const err = new Error(`Duplicate assignment blocked: Task is already assigned to ${targetEmp.name}.`);
    err.statusCode = 409;
    throw err;
  }

  const previousAssignee = task.assignedTo;
  const allowedModes = ['smart_recommended', 'manager_override', 'manual', 'approved'];
  const normalizedMode = allowedModes.includes(mode) ? mode : 'smart_recommended';

  task.assignedTo = targetEmp._id;
  task.assignedBy = user._id;
  if (!task.department) {
    task.department = targetEmp.department;
  }

  task.assignmentHistory = task.assignmentHistory || [];
  task.assignmentHistory.push({
    employeeId: targetEmp._id,
    employeeName: targetEmp.name,
    assignedBy: user._id,
    assignedByName: user.name,
    mode: normalizedMode,
    score: typeof score === 'number' ? score : undefined,
    reason: reason ? String(reason).substring(0, 300) : `Assigned via ${normalizedMode}`,
    timestamp: new Date()
  });

  await task.save();

  // Update employee task counters cleanly
  await Employee.findByIdAndUpdate(targetEmp._id, { $inc: { tasksAssigned: 1 } });
  if (previousAssignee && String(previousAssignee) !== String(targetEmp._id)) {
    await Employee.findOneAndUpdate(
      { _id: previousAssignee, tasksAssigned: { $gt: 0 } },
      { $inc: { tasksAssigned: -1 } }
    );
  }

  await task.populate('assignedTo', 'name email role department status');

  await logAuditEvent(req, {
    action: normalizedMode === 'manager_override' ? 'TASK_ASSIGNMENT_OVERRIDE' : 'TASK_SMART_ASSIGNED',
    targetModel: 'Task',
    targetId: task._id,
    description: `Task "${task.title}" assigned to ${targetEmp.name} (${normalizedMode}) by ${user.name}`
  });

  if (req.io) {
    req.io.to(`user_${targetEmp._id}`).emit('task_assigned', task);
    if (targetEmp.department) {
      req.io.to(`dept_${targetEmp.department}`).emit('department_task_updated', {
        taskId: task._id,
        assignedTo: targetEmp.name,
        mode: normalizedMode
      });
    }
  }

  return task;
}

module.exports = {
  recommendAssignees,
  assignTaskToEmployee,
  extractRequiredSkills
};
