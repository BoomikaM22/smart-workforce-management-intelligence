const mongoose = require('mongoose');
const Task = require('../../models/Task');
const Employee = require('../../models/Employee');
const Activity = require('../../models/Activity');
const mlService = require('../mlService');
const smartAssignmentService = require('../smartAssignmentService');
const { getAuthorizedDepartmentSnapshot } = require('./agentContextService');
const { assertManagerOrAdmin, assertDepartmentAccess } = require('./agentPolicyService');
const {
  createProposal,
  approveProposal,
  rejectProposal,
  getProposalById
} = require('./agentApprovalService');
const { executeProposal, listExecutions } = require('./agentExecutionService');

function assertValidObjectId(id, label = 'ID') {
  if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
    const err = new Error(`Invalid ${label}: must be a valid MongoDB ObjectId.`);
    err.statusCode = 400;
    throw err;
  }
}

const TOOL_REGISTRY = {
  // ── READ-ONLY TOOLS (1–10) ────────────────────────────────────────────────
  getDepartmentWorkload: {
    name: 'getDepartmentWorkload',
    type: 'read',
    roles: ['admin', 'manager'],
    description: 'Retrieve authorized department employees with active task counts, planned hours, and capacity ratios.',
    execute: async ({ user, args = {} }) => {
      assertManagerOrAdmin(user, 'inspect department workload');
      const snap = await getAuthorizedDepartmentSnapshot(user, args.department || null);
      return {
        department: snap.department,
        employeeCount: snap.employees.length,
        activeTaskCount: snap.tasks.length,
        employees: snap.employees.map((e) => ({
          employeeId: String(e._id),
          name: e.name,
          role: e.role,
          department: e.department,
          activeTaskCount: e.activeTaskCount,
          maxConcurrentTasks: e.maxConcurrentTasks || 5,
          openPlannedHours: e.openPlannedHours,
          capacityRatio: e.capacityRatio,
          availableCapacity: e.availableCapacity,
          onApprovedLeave: e.onApprovedLeave,
          productivityScore: e.productivityScore || 0
        }))
      };
    }
  },

  getEmployeeWorkload: {
    name: 'getEmployeeWorkload',
    type: 'read',
    roles: ['admin', 'manager', 'employee'],
    description: 'Retrieve workload summary for a specific authorized employee.',
    execute: async ({ user, args = {} }) => {
      const targetId = args.employeeId || String(user._id);
      assertValidObjectId(targetId, 'employeeId');
      const isSelf = String(user._id) === String(targetId);
      if (!isSelf) {
        assertManagerOrAdmin(user, 'view another employee workload');
      }
      const emp = await Employee.findById(targetId)
        .select('name email role department status maxConcurrentTasks productivityScore tasksAssigned tasksDone')
        .lean();
      if (!emp) {
        const err = new Error('Employee not found.');
        err.statusCode = 404;
        throw err;
      }
      if (!isSelf) {
        assertDepartmentAccess(user, emp.department);
      }
      const activeTasks = await Task.find({
        assignedTo: emp._id,
        status: { $in: ['pending', 'in-progress', 'overdue'] }
      }).select('title status priority plannedHours dueDate').lean();

      return {
        employeeId: String(emp._id),
        name: emp.name,
        department: emp.department,
        activeTaskCount: activeTasks.length,
        maxConcurrentTasks: emp.maxConcurrentTasks || 5,
        productivityScore: emp.productivityScore || 0,
        activeTasks
      };
    }
  },

  getOverdueTasks: {
    name: 'getOverdueTasks',
    type: 'read',
    roles: ['admin', 'manager'],
    description: 'List overdue tasks within the authorized department scope.',
    execute: async ({ user, args = {} }) => {
      assertManagerOrAdmin(user, 'list overdue tasks');
      const snap = await getAuthorizedDepartmentSnapshot(user, args.department || null);
      const now = new Date();
      const overdue = snap.tasks.filter(
        (t) => t.status === 'overdue' || (t.dueDate && new Date(t.dueDate) < now)
      );
      return {
        department: snap.department,
        count: overdue.length,
        tasks: overdue.slice(0, Number(args.limit) || 25)
      };
    }
  },

  getUnassignedTasks: {
    name: 'getUnassignedTasks',
    type: 'read',
    roles: ['admin', 'manager'],
    description: 'List unassigned active tasks within the authorized department scope.',
    execute: async ({ user, args = {} }) => {
      assertManagerOrAdmin(user, 'list unassigned tasks');
      const snap = await getAuthorizedDepartmentSnapshot(user, args.department || null);
      const unassigned = snap.tasks.filter((t) => !t.assignedTo);
      return {
        department: snap.department,
        count: unassigned.length,
        tasks: unassigned.slice(0, Number(args.limit) || 25)
      };
    }
  },

  getTaskDetails: {
    name: 'getTaskDetails',
    type: 'read',
    roles: ['admin', 'manager', 'employee'],
    description: 'Retrieve detailed metadata for a single authorized task.',
    execute: async ({ user, args = {} }) => {
      assertValidObjectId(args.taskId, 'taskId');
      const task = await Task.findById(args.taskId)
        .populate('assignedTo', 'name email department role')
        .lean();
      if (!task) {
        const err = new Error('Task not found.');
        err.statusCode = 404;
        throw err;
      }
      if (String(user.role).toLowerCase() === 'employee' && !user.isAdmin) {
        if (!task.assignedTo || String(task.assignedTo._id) !== String(user._id)) {
          const err = new Error('Forbidden: Cannot view another employee task.');
          err.statusCode = 403;
          throw err;
        }
      } else {
        assertDepartmentAccess(user, task.department || task.assignedTo?.department);
      }
      return task;
    }
  },

  predictTaskDuration: {
    name: 'predictTaskDuration',
    type: 'read',
    roles: ['admin', 'manager'],
    description: 'Call existing FastAPI HistGradientBoostingRegressor to predict task duration.',
    execute: async ({ user, args = {} }) => {
      assertManagerOrAdmin(user, 'predict task duration');
      const payload = {
        task_title: args.taskTitle || 'Untitled Task',
        planned_hours: Number(args.plannedHours) || 0,
        project_id: args.projectId || null,
        is_container: Boolean(args.isContainer),
        has_parent: Boolean(args.hasParent),
        department: args.department || user.department || 'Engineering'
      };
      try {
        const pred = await mlService.predictTaskDuration(payload);
        return { available: true, prediction: pred };
      } catch (err) {
        return { available: false, prediction: null, error: `ML duration service unavailable: ${err.message}` };
      }
    }
  },

  detectWorkloadAnomalies: {
    name: 'detectWorkloadAnomalies',
    type: 'read',
    roles: ['admin', 'manager'],
    description: 'Call existing FastAPI IsolationForest anomaly detector for authorized employees.',
    execute: async ({ user, args = {} }) => {
      assertManagerOrAdmin(user, 'detect workload anomalies');
      const snap = await getAuthorizedDepartmentSnapshot(user, args.department || null);
      const targetEmps = snap.employees.slice(0, Number(args.limit) || 20);
      const empIds = targetEmps.map((e) => e._id);

      const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
      const actAgg = await Activity.aggregate([
        { $match: { employee: { $in: empIds }, createdAt: { $gte: since } } },
        {
          $group: {
            _id: { emp: '$employee', day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } } },
            dayHours: { $sum: { $divide: [{ $ifNull: ['$durationMinutes', 0] }, 60] } }
          }
        },
        {
          $group: {
            _id: '$_id.emp',
            dailyMean: { $avg: '$dayHours' },
            dailyMax: { $max: '$dayHours' },
            weeklyHours: { $sum: '$dayHours' },
            daysLogged: { $sum: 1 }
          }
        }
      ]);
      const actMap = new Map(actAgg.map((r) => [String(r._id), r]));

      let mlAvailable = true;
      const results = [];
      for (const emp of targetEmps) {
        const stats = actMap.get(String(emp._id));
        const dailyMean = stats ? Number(stats.dailyMean.toFixed(2)) : Number(((emp.openPlannedHours || 0) / 5).toFixed(2));
        const dailyMax = stats ? Number(stats.dailyMax.toFixed(2)) : dailyMean;
        const weeklyHours = stats ? Number(stats.weeklyHours.toFixed(2)) : Number((emp.openPlannedHours || 0).toFixed(2));
        const daysLogged = stats ? stats.daysLogged : 0;

        if (!mlAvailable) {
          results.push({
            employeeId: String(emp._id),
            name: emp.name,
            mlAvailable: false,
            anomaly_category: null,
            anomaly_score: null,
            is_anomaly: false
          });
          continue;
        }

        try {
          const mlRes = await mlService.detectWorkloadAnomaly({
            user_id: String(emp._id),
            department: emp.department || snap.department,
            daily_mean_hours: dailyMean,
            daily_std_hours: Number((Math.max(0, dailyMax - dailyMean) / 2).toFixed(2)),
            daily_max_hours: dailyMax,
            weekly_hours: weeklyHours,
            overtime_ratio: dailyMean > 8 ? Math.min(1, Number(((dailyMean - 8) / 8).toFixed(2))) : 0,
            weekend_ratio: 0,
            days_logged: daysLogged
          });
          results.push({
            employeeId: String(emp._id),
            name: emp.name,
            mlAvailable: true,
            anomaly_score: mlRes.anomaly_score,
            anomaly_category: mlRes.anomaly_category,
            is_anomaly: mlRes.is_anomaly,
            contributing_indicators: mlRes.contributing_indicators || [],
            is_cold_start_fallback: mlRes.is_cold_start_fallback
          });
        } catch (err) {
          mlAvailable = false;
          results.push({
            employeeId: String(emp._id),
            name: emp.name,
            mlAvailable: false,
            anomaly_category: null,
            anomaly_score: null,
            is_anomaly: false,
            error: `ML anomaly service unavailable: ${err.message}`
          });
        }
      }

      return { department: snap.department, mlAvailable, results };
    }
  },

  recommendTaskAssignees: {
    name: 'recommendTaskAssignees',
    type: 'read',
    roles: ['admin', 'manager'],
    description: 'Use smartAssignmentService to rank up to 3 suitable candidates for a task.',
    execute: async ({ user, args = {} }) => {
      assertManagerOrAdmin(user, 'recommend task assignees');
      if (args.taskId) assertValidObjectId(args.taskId, 'taskId');
      return smartAssignmentService.recommendAssignees({
        user,
        taskId: args.taskId || null,
        title: args.title || '',
        description: args.description || '',
        priority: args.priority || 'medium',
        plannedHours: Number(args.plannedHours) || 8,
        department: args.department || null,
        requiredSkills: args.requiredSkills || [],
        limit: Math.min(3, Number(args.limit) || 3)
      });
    }
  },

  getDepartmentTaskSummary: {
    name: 'getDepartmentTaskSummary',
    type: 'read',
    roles: ['admin', 'manager'],
    description: 'Aggregate pending, in-progress, overdue, and unassigned task counts in department.',
    execute: async ({ user, args = {} }) => {
      assertManagerOrAdmin(user, 'view department task summary');
      const snap = await getAuthorizedDepartmentSnapshot(user, args.department || null);
      const now = new Date();
      let pending = 0;
      let inProgress = 0;
      let overdue = 0;
      let unassigned = 0;
      for (const t of snap.tasks) {
        if (t.status === 'pending') pending++;
        if (t.status === 'in-progress') inProgress++;
        if (t.status === 'overdue' || (t.dueDate && new Date(t.dueDate) < now)) overdue++;
        if (!t.assignedTo) unassigned++;
      }
      return {
        department: snap.department,
        totalActive: snap.tasks.length,
        pending,
        inProgress,
        overdue,
        unassigned
      };
    }
  },

  getEmployeeAvailability: {
    name: 'getEmployeeAvailability',
    type: 'read',
    roles: ['admin', 'manager'],
    description: 'List employees with available capacity who are not on approved leave.',
    execute: async ({ user, args = {} }) => {
      assertManagerOrAdmin(user, 'inspect employee availability');
      const snap = await getAuthorizedDepartmentSnapshot(user, args.department || null);
      const available = snap.employees.filter((e) => !e.onApprovedLeave && e.availableCapacity > 0);
      return {
        department: snap.department,
        availableCount: available.length,
        employees: available.map((e) => ({
          employeeId: String(e._id),
          name: e.name,
          availableCapacity: e.availableCapacity,
          activeTaskCount: e.activeTaskCount,
          maxConcurrentTasks: e.maxConcurrentTasks || 5
        }))
      };
    }
  },

  // ── ACTION TOOLS (11–16) ──────────────────────────────────────────────────
  createReassignmentProposal: {
    name: 'createReassignmentProposal',
    type: 'action',
    roles: ['admin', 'manager'],
    description: 'Create a human-in-the-loop AgentProposal for task reassignment (requires approval).',
    execute: async ({ req, user, args = {} }) => createProposal({ req, user, ...args })
  },

  approveReassignment: {
    name: 'approveReassignment',
    type: 'action',
    roles: ['admin', 'manager'],
    description: 'Approve a PENDING_APPROVAL proposal after human review.',
    execute: async ({ req, user, args = {} }) => approveProposal({ req, user, proposalId: args.proposalId })
  },

  rejectReassignment: {
    name: 'rejectReassignment',
    type: 'action',
    roles: ['admin', 'manager'],
    description: 'Reject a PENDING_APPROVAL proposal.',
    execute: async ({ req, user, args = {} }) => rejectProposal({ req, user, proposalId: args.proposalId, reason: args.reason })
  },

  executeApprovedReassignment: {
    name: 'executeApprovedReassignment',
    type: 'action',
    roles: ['admin', 'manager'],
    description: 'Execute an APPROVED proposal via smartAssignmentService and AuditLog.',
    execute: async ({ req, user, args = {} }) => executeProposal({ req, user, proposalId: args.proposalId })
  },

  getProposalStatus: {
    name: 'getProposalStatus',
    type: 'read',
    roles: ['admin', 'manager'],
    description: 'Retrieve status and integrity details of an AgentProposal.',
    execute: async ({ user, args = {} }) => getProposalById(user, args.proposalId)
  },

  getAgentExecutionHistory: {
    name: 'getAgentExecutionHistory',
    type: 'read',
    roles: ['admin', 'manager'],
    description: 'List paginated execution history for the authorized scope.',
    execute: async ({ user, args = {} }) => listExecutions(user, args)
  }
};

function getAllowedToolNames() {
  return Object.keys(TOOL_REGISTRY);
}

async function invokeTool(toolName, { req = null, user, args = {} }) {
  const tool = TOOL_REGISTRY[toolName];
  if (!tool) {
    const err = new Error(`Unauthorized or unknown tool: "${toolName}". Only allowlisted tools may be invoked.`);
    err.statusCode = 400;
    throw err;
  }
  return tool.execute({ req, user, args });
}

module.exports = {
  TOOL_REGISTRY,
  getAllowedToolNames,
  invokeTool
};
