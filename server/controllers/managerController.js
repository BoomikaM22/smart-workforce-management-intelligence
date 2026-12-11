const Employee              = require('../models/Employee');
const Attendance            = require('../models/Attendance');
const Leave                 = require('../models/Leave');
const PermissionRequest     = require('../models/PermissionRequest');
const Task                  = require('../models/Task');
const Project               = require('../models/Project');
const Activity              = require('../models/Activity');
const WorkDocument          = require('../models/WorkDocument');
const WorkSchedule          = require('../models/WorkSchedule');
const NotificationLog       = require('../models/NotificationLog');
const { isAdmin, isManager } = require('../middleware/auth');
const mongoose              = require('mongoose');

const getTodayDateString = (d = new Date()) => {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const shiftYMD = (ymd, deltaDays) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return getTodayDateString(dt);
};

const enumerateDays = (startYmd, endYmd, maxDays = 62) => {
  const out = [];
  let cur = startYmd;
  let guard = 0;
  while (cur <= endYmd && guard < maxDays) {
    out.push(cur);
    cur = shiftYMD(cur, 1);
    guard++;
  }
  return out;
};

/**
 * Resolve target department securely based on caller role.
 * Managers are strictly locked to req.user.department (rejecting cross-department overrides with 403).
 * Admins can optionally inspect a specific department via ?department= query.
 */
const resolveDepartment = (req) => {
  const requested = req.query.department && req.query.department !== 'all'
    ? String(req.query.department).trim()
    : null;

  if (!isAdmin(req.user)) {
    if (requested && req.user?.department && requested !== req.user.department) {
      const err = new Error(`Forbidden: Department Managers can only access ${req.user.department} records.`);
      err.statusCode = 403;
      throw err;
    }
    return req.user?.department;
  }
  return requested || req.user?.department || 'Engineering';
};

function resolveDateRange(req) {
  const todayStr = getTodayDateString();
  const range = String(req.query.range || 'week').toLowerCase();
  let startDate = req.query.startDate ? String(req.query.startDate).slice(0, 10) : null;
  let endDate = req.query.endDate ? String(req.query.endDate).slice(0, 10) : null;

  if (range === 'today' && !startDate && !endDate) {
    startDate = todayStr;
    endDate = todayStr;
  } else if ((range === '2months' || range === '60d') && !startDate && !endDate) {
    startDate = shiftYMD(todayStr, -59);
    endDate = todayStr;
  } else if (range === 'month' && !startDate && !endDate) {
    startDate = shiftYMD(todayStr, -29);
    endDate = todayStr;
  } else if (!startDate || !endDate) {
    startDate = startDate || shiftYMD(todayStr, -6);
    endDate = endDate || todayStr;
  }

  if (startDate > endDate) {
    const tmp = startDate;
    startDate = endDate;
    endDate = tmp;
  }

  const startDt = new Date(`${startDate}T00:00:00.000Z`);
  const endDt = new Date(`${endDate}T23:59:59.999Z`);
  return { range, todayStr, startDate, endDate, startDt, endDt };
}

/**
 * GET /api/manager/overview
 * Real-time operational dashboard overview scoped to manager's department.
 */
exports.getManagerOverview = async (req, res) => {
  try {
    const department = resolveDepartment(req);
    if (!department) {
      return res.status(400).json({
        success: false,
        message: 'No department assigned to this manager account.'
      });
    }

    const { range, todayStr, startDate, endDate, startDt, endDt } = resolveDateRange(req);
    const todayStart = new Date(`${todayStr}T00:00:00.000Z`);
    const todayEnd = new Date(`${todayStr}T23:59:59.999Z`);

    // 1. Fetch department team members (excluding historical synthetic bulk accounts)
    const teamMembers = await Employee.find({
      department,
      isSyntheticAccount: false,
      isSyntheticProfile: false
    })
      .select('-password -refreshTokens -activationTokenHash -passwordResetTokenHash')
      .sort({ name: 1 })
      .lean();

    const memberIds = teamMembers.map(m => m._id);
    const totalTeamMembers = teamMembers.length;

    // 2. Fetch today's attendance, range attendance, leaves, permissions, tasks, projects, notifications
    const [
      todayAttendances,
      rangeAttendances,
      pendingLeaves,
      approvedLeavesToday,
      rangeLeaves,
      pendingPermissions,
      rangePermissions,
      tasks,
      projects,
      recentActivityDocs,
      unreadNotificationsCount
    ] = await Promise.all([
      Attendance.find({
        attendanceDate: todayStr,
        $or: [{ department }, { employee: { $in: memberIds } }]
      }).populate('employee', 'name email role status').lean(),
      Attendance.find({
        attendanceDate: { $gte: startDate, $lte: endDate },
        $or: [{ department }, { employee: { $in: memberIds } }]
      }).lean(),
      Leave.find({ department, status: 'Pending' })
        .populate('employee', 'name email role department employeeIdCode')
        .populate('leavePolicy', 'name code isPaid')
        .sort({ createdAt: -1 })
        .lean(),
      Leave.find({
        department,
        status: 'Approved',
        startDate: { $lte: todayEnd },
        endDate: { $gte: todayStart }
      }).select('employee employeeName').lean(),
      Leave.find({
        department,
        startDate: { $lte: endDt },
        endDate: { $gte: startDt }
      }).select('status leaveType days startDate').lean(),
      PermissionRequest.find({ department, status: 'Pending' })
        .populate('employee', 'name email role department employeeIdCode')
        .sort({ createdAt: -1 })
        .lean(),
      PermissionRequest.find({
        department,
        date: { $gte: startDate, $lte: endDate }
      }).select('status permissionType durationMinutes date').lean(),
      Task.find({
        $or: [{ department }, { assignedTo: { $in: memberIds } }]
      })
        .populate('assignedTo', 'name email role department employeeIdCode')
        .sort({ createdAt: -1 })
        .lean(),
      Project.find({ department, status: { $ne: 'archived' } })
        .sort({ updatedAt: -1 })
        .limit(30)
        .lean(),
      Activity.find({ employee: { $in: memberIds } })
        .populate('employee', 'name email role')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
      NotificationLog.countDocuments({
        read: { $ne: true },
        $or: [
          { employee: req.user._id },
          { recipient: req.user.email },
          { department }
        ]
      })
    ]);

    const attendanceMap = new Map();
    todayAttendances.forEach(att => {
      const empIdStr = String(att.employee?._id || att.employee);
      attendanceMap.set(empIdStr, att);
    });

    const onLeaveSet = new Set(approvedLeavesToday.map(l => String(l.employee)));
    let presentCount = 0;
    let onBreakCount = 0;
    let checkedOutCount = 0;
    let lateCount = 0;
    let currentlyWorkingCount = 0;

    todayAttendances.forEach(att => {
      if (att.checkOutTime) {
        checkedOutCount++;
      } else if (att.status === 'on-break') {
        onBreakCount++;
      } else if (att.status === 'present' || att.status === 'late') {
        presentCount++;
        currentlyWorkingCount++;
      }
      if (att.lateArrivalMinutes > 0) {
        lateCount++;
      }
    });

    const presentTotalToday = presentCount + onBreakCount + checkedOutCount;
    const onLeaveCount = onLeaveSet.size;
    const absentCount = Math.max(0, totalTeamMembers - presentTotalToday - onLeaveCount);

    // Task breakdown
    const now = new Date();
    const isTaskOverdue = (t) =>
      t.status === 'overdue' ||
      (t.dueDate && new Date(t.dueDate) < now && !['completed', 'accepted'].includes(t.status));

    const tasksSummary = {
      total: tasks.length,
      pending: tasks.filter(t => t.status === 'pending' || t.status === 'reopened').length,
      inProgress: tasks.filter(t => t.status === 'in-progress').length,
      submitted: tasks.filter(t => t.status === 'submitted').length,
      completed: tasks.filter(t => t.status === 'completed' || t.status === 'accepted').length,
      overdue: tasks.filter(isTaskOverdue).length
    };

    const activeProjectsCount = projects.filter(p => p.status === 'active' || p.status === 'planning').length;
    const departmentProductivityAvg = totalTeamMembers > 0
      ? Number((teamMembers.reduce((sum, m) => sum + (m.productivityScore || 0), 0) / totalTeamMembers).toFixed(1))
      : 0;

    // 5. Workload distribution per team member
    const taskCountMap = new Map();
    tasks.forEach(t => {
      const assigneeId = String(t.assignedTo?._id || t.assignedTo);
      const curr = taskCountMap.get(assigneeId) || { total: 0, active: 0, completed: 0, overdue: 0 };
      curr.total++;
      if (t.status === 'completed' || t.status === 'accepted') {
        curr.completed++;
      } else {
        curr.active++;
        if (isTaskOverdue(t)) curr.overdue++;
      }
      taskCountMap.set(assigneeId, curr);
    });

    const workloadDistribution = teamMembers.map(m => {
      const empIdStr = String(m._id);
      const taskStats = taskCountMap.get(empIdStr) || { total: 0, active: 0, completed: 0, overdue: 0 };
      const att = attendanceMap.get(empIdStr);
      let liveStatus = 'offline';
      if (att) {
        if (att.checkOutTime) liveStatus = 'checked-out';
        else if (att.status === 'on-break') liveStatus = 'on-break';
        else liveStatus = 'active';
      } else if (onLeaveSet.has(empIdStr)) {
        liveStatus = 'on-leave';
      }

      return {
        id: m._id,
        employeeIdCode: m.employeeIdCode || m.externalId || null,
        name: m.name,
        email: m.email,
        role: m.role,
        designation: m.designation || m.role,
        productivityScore: m.productivityScore || 0,
        liveStatus,
        checkInTime: att?.checkInTime || null,
        workingMinutes: att?.totalWorkingMinutes || 0,
        activeTasks: taskStats.active,
        completedTasks: taskStats.completed,
        overdueTasks: taskStats.overdue,
        totalTasks: taskStats.total
      };
    });

    // 6. Real Charts Data (scoped to range)
    const dayKeys = enumerateDays(startDate, endDate, 65);
    const attByDay = new Map();
    rangeAttendances.forEach(a => {
      const k = a.attendanceDate;
      const cur = attByDay.get(k) || { date: k, present: 0, late: 0, minutes: 0 };
      cur.present += 1;
      if (a.lateArrivalMinutes > 0) cur.late += 1;
      cur.minutes += (a.totalWorkingMinutes || 0);
      attByDay.set(k, cur);
    });

    const tasksDoneByDay = new Map();
    const completionHrsByDay = new Map();
    let totalTurnaroundHours = 0;
    let turnaroundCount = 0;
    let onTimeCount = 0;

    tasks.forEach(t => {
      const isDone = ['completed', 'accepted'].includes(t.status);
      const dt = t.completedAt || (isDone ? t.updatedAt : null);
      if (!dt || !isDone) return;
      const doneMs = new Date(dt).getTime();
      const k = new Date(dt).toISOString().slice(0, 10);
      tasksDoneByDay.set(k, (tasksDoneByDay.get(k) || 0) + 1);

      const startMs = t.createdAt ? new Date(t.createdAt).getTime() : doneMs;
      const elapsedHrs = Math.max(0.5, Number(((doneMs - startMs) / 3600000).toFixed(1)));
      const hrs = Number.isFinite(elapsedHrs) ? elapsedHrs : (t.plannedHours || 8);
      totalTurnaroundHours += hrs;
      turnaroundCount += 1;
      const bucket = completionHrsByDay.get(k) || { sum: 0, n: 0 };
      bucket.sum += hrs;
      bucket.n += 1;
      completionHrsByDay.set(k, bucket);

      if (!t.dueDate || doneMs <= new Date(t.dueDate).getTime()) {
        onTimeCount += 1;
      }
    });

    const avgTaskCompletionHours = turnaroundCount > 0
      ? Number((totalTurnaroundHours / turnaroundCount).toFixed(1))
      : 0;
    const onTimeDeliveryPct = turnaroundCount > 0
      ? Number(((onTimeCount / turnaroundCount) * 100).toFixed(1))
      : 0;

    const attendanceTrends = dayKeys.map(d => {
      const row = attByDay.get(d);
      return {
        date: d,
        label: d.slice(5),
        present: row ? row.present : 0,
        late: row ? row.late : 0,
        hoursWorked: row ? Number((row.minutes / 60).toFixed(1)) : 0
      };
    });

    const productivityTrend = dayKeys.map(d => {
      const row = attByDay.get(d);
      const completed = tasksDoneByDay.get(d) || 0;
      const hours = row ? Number((row.minutes / 60).toFixed(1)) : 0;
      const compBucket = completionHrsByDay.get(d);
      const avgCompletionHours = compBucket && compBucket.n > 0
        ? Number((compBucket.sum / compBucket.n).toFixed(1))
        : 0;
      let dailyProd = 0;
      if (row && row.present > 0) {
        const expectedHrs = Math.max(1, row.present * 8);
        const adherence = Math.min(100, (hours / expectedHrs) * 100);
        const onTimePenalty = (row.late / row.present) * 12;
        const deliveryBonus = Math.min(14, completed * 6);
        dailyProd = Math.round(Math.max(40, Math.min(98, departmentProductivityAvg * 0.55 + adherence * 0.35 + deliveryBonus - onTimePenalty)));
      } else if (completed > 0) {
        dailyProd = Math.round(Math.min(95, departmentProductivityAvg));
      }
      return {
        date: d,
        label: d.slice(5),
        hoursWorked: hours,
        completedTasks: completed,
        avgProductivity: dailyProd,
        avgCompletionHours
      };
    });

    const taskCompletionChart = [
      { stage: 'Assigned', count: tasksSummary.pending, fill: '#64748b' },
      { stage: 'In Progress', count: tasksSummary.inProgress, fill: '#3b82f6' },
      { stage: 'Pending Approval', count: tasksSummary.submitted, fill: '#f59e0b' },
      { stage: 'Completed', count: tasksSummary.completed, fill: '#10b981' },
      { stage: 'Overdue', count: tasksSummary.overdue, fill: '#ef4444' }
    ];

    const projectProgress = projects.slice(0, 8).map(p => {
      const projTasks = tasks.filter(t =>
        (p.name && t.project === p.name) || (p.externalId && t.projectId === p.externalId)
      );
      const totalProjTasks = projTasks.length;
      const doneProjTasks = projTasks.filter(t => ['completed', 'accepted'].includes(t.status)).length;
      const progressPercent = totalProjTasks > 0 ? Math.round((doneProjTasks / totalProjTasks) * 100) : (p.status === 'completed' ? 100 : 0);
      return {
        id: p._id,
        name: p.name,
        status: p.status,
        totalTasks: totalProjTasks,
        completedTasks: doneProjTasks,
        progressPercent,
        dueDate: p.dueDate || null
      };
    });

    const leaveByStatusMap = new Map([['Approved', 0], ['Pending', 0], ['Rejected', 0]]);
    const permByStatusMap = new Map([['Approved', 0], ['Pending', 0], ['Rejected', 0]]);
    const leaveByTypeMap = new Map();
    rangeLeaves.forEach(l => {
      if (leaveByStatusMap.has(l.status)) {
        leaveByStatusMap.set(l.status, leaveByStatusMap.get(l.status) + 1);
      }
      const lt = l.leaveType || 'General';
      leaveByTypeMap.set(lt, (leaveByTypeMap.get(lt) || 0) + (l.days || 1));
    });
    rangePermissions.forEach(p => {
      if (permByStatusMap.has(p.status)) {
        permByStatusMap.set(p.status, permByStatusMap.get(p.status) + 1);
      }
    });

    const leaveStats = {
      byStatus: ['Approved', 'Pending', 'Rejected'].map((status) => {
        const leaves = leaveByStatusMap.get(status) || 0;
        const permissions = permByStatusMap.get(status) || 0;
        return {
          status,
          leaves,
          permissions,
          count: leaves + permissions
        };
      }),
      byType: Array.from(leaveByTypeMap.entries()).map(([type, days]) => ({ type, days })),
      pendingLeavesCount: pendingLeaves.length,
      pendingPermissionsCount: pendingPermissions.length
    };

    const recentActivity = recentActivityDocs.map(a => {
      const durationHours = a.durationHours ?? (a.durationNs ? Number((Number(BigInt(a.durationNs)) / 3.6e12).toFixed(2)) : 0);
      return {
        id: a._id,
        employeeName: a.employee?.name || a.employeeName || 'Team Member',
        employeeId: a.employee?._id || a.employee,
        taskId: a.taskId,
        message: a.message || `Work activity recorded (${durationHours}h)`,
        durationHours,
        createdAt: a.createdAt,
        type: a.type || 'task'
      };
    });

    res.json({
      success: true,
      department,
      dateRange: { range, startDate, endDate },
      manager: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
        employeeIdCode: req.user.employeeIdCode || req.user.externalId || null,
        isAdmin: !!req.user.isAdmin
      },
      metrics: {
        totalTeamMembers,
        presentCount: presentTotalToday,
        currentlyWorkingCount,
        onBreakCount,
        absentCount,
        onLeaveCount,
        lateCount,
        checkedOutCount,
        pendingLeavesCount: pendingLeaves.length,
        pendingPermissionsCount: pendingPermissions.length,
        pendingTaskApprovalsCount: tasksSummary.submitted,
        activeProjectsCount,
        overdueTasksCount: tasksSummary.overdue,
        departmentProductivityAvg,
        avgTaskCompletionHours,
        onTimeDeliveryPct,
        unreadNotificationsCount,
        tasksSummary
      },
      charts: {
        attendanceTrends,
        productivityTrend,
        taskCompletionChart,
        workloadDistribution,
        projectProgress,
        leaveStats
      },
      teamMembers: workloadDistribution,
      pendingLeaves,
      pendingPermissions,
      departmentTasks: tasks.slice(0, 20),
      workloadDistribution,
      recentActivity
    });
  } catch (err) {
    console.error('getManagerOverview Error:', err);
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/manager/team
 * Get all team members belonging strictly to this manager's department.
 */
exports.getDepartmentTeam = async (req, res) => {
  try {
    const department = resolveDepartment(req);
    if (!department) {
      return res.status(400).json({ success: false, message: 'No department assigned.' });
    }

    const filter = {
      department,
      isSyntheticAccount: false,
      isSyntheticProfile: false
    };
    if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
    if (req.query.designation && req.query.designation !== 'all') {
      filter.designation = new RegExp(`^${String(req.query.designation).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (req.query.teamId && req.query.teamId !== 'all') filter.teamId = req.query.teamId;
    if (req.query.search && req.query.search.trim()) {
      const q = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { employeeIdCode: { $regex: q, $options: 'i' } },
        { externalId: { $regex: q, $options: 'i' } }
      ];
    }

    const team = await Employee.find(filter)
      .select('-password -refreshTokens -activationTokenHash -passwordResetTokenHash -salary -phone')
      .sort({ name: 1 })
      .lean();

    res.json({
      success: true,
      department,
      count: team.length,
      employees: team
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/manager/employees/:id/profile
 * Comprehensive 8-part profile strictly scoped to Manager's department.
 */
exports.getEmployeeFullProfile = async (req, res) => {
  try {
    const id = req.params.id;
    let emp = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      emp = await Employee.findById(id)
        .select('-password -refreshTokens -activationTokenHash -passwordResetTokenHash')
        .lean();
    }
    if (!emp) {
      emp = await Employee.findOne({ $or: [{ employeeIdCode: id }, { externalId: id }] })
        .select('-password -refreshTokens -activationTokenHash -passwordResetTokenHash')
        .lean();
    }
    if (!emp) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    if (!isAdmin(req.user)) {
      if (emp.department !== req.user.department) {
        return res.status(403).json({
          success: false,
          message: `Forbidden: Department Managers can only view employee profiles within ${req.user.department}.`
        });
      }
      delete emp.salary;
      delete emp.phone;
    }

    const [
      attendanceRecords,
      tasks,
      leaves,
      permissions,
      activities,
      documents
    ] = await Promise.all([
      Attendance.find({ employee: emp._id }).sort({ attendanceDate: -1 }).limit(30).lean(),
      Task.find({ assignedTo: emp._id }).sort({ updatedAt: -1 }).limit(50).lean(),
      Leave.find({ employee: emp._id }).sort({ createdAt: -1 }).limit(20).lean(),
      PermissionRequest.find({ employee: emp._id }).sort({ createdAt: -1 }).limit(20).lean(),
      Activity.find({ $or: [{ employee: emp._id }, ...(emp.externalId ? [{ userId: emp.externalId }] : [])] })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      WorkDocument.find({
        $or: [
          { uploadedBy: emp._id },
          { allowedUsers: emp._id },
          { visibility: 'department', department: emp.department },
          { visibility: 'organization' }
        ]
      })
        .select('docId title fileName visibility department version sizeBytes createdAt uploadedBy')
        .sort({ createdAt: -1 })
        .limit(25)
        .lean()
    ]);

    const totalDays = attendanceRecords.length;
    const totalMinutes = attendanceRecords.reduce((s, r) => s + (r.totalWorkingMinutes || 0), 0);
    const totalBreakMinutes = attendanceRecords.reduce((s, r) => s + (r.totalBreakMinutes || 0), 0);
    const lateDays = attendanceRecords.filter(r => r.lateArrivalMinutes > 0).length;

    const projectNames = [...new Set(tasks.map(t => t.project).filter(Boolean))];
    const projects = projectNames.length
      ? await Project.find({ name: { $in: projectNames }, department: emp.department }).lean()
      : [];

    const completedTasks = tasks.filter(t => ['completed', 'accepted'].includes(t.status));
    const activeTasks = tasks.filter(t => !['completed', 'accepted'].includes(t.status));

    res.json({
      success: true,
      profile: {
        personalAndProfessional: {
          _id: emp._id,
          name: emp.name,
          status: emp.status,
          joiningDate: emp.joiningDate,
          skills: emp.skills || [],
          competencyLevel: emp.competencyLevel || 'mid',
          maxConcurrentTasks: emp.maxConcurrentTasks || 5,
          isEmailVerified: !!emp.isEmailVerified,
          reportingManagerName: emp.reportingManagerName || null
        },
        contactAndId: {
          employeeIdCode: emp.employeeIdCode || emp.externalId || String(emp._id).slice(-6),
          email: emp.email
        },
        departmentAndDesignation: {
          department: emp.department,
          role: emp.role,
          designation: emp.designation || emp.role,
          teamId: emp.teamId || null
        },
        attendanceSummary: {
          totalSessionsRecorded: totalDays,
          totalWorkingHours: Number((totalMinutes / 60).toFixed(1)),
          totalBreakHours: Number((totalBreakMinutes / 60).toFixed(1)),
          lateArrivals: lateDays,
          recentRecords: attendanceRecords.slice(0, 14)
        },
        tasksAndProjects: {
          totalAssigned: tasks.length,
          completedCount: completedTasks.length,
          activeCount: activeTasks.length,
          tasks: tasks.slice(0, 25),
          projects
        },
        leaveInformation: {
          totalRequests: leaves.length,
          approvedDays: leaves.filter(l => l.status === 'Approved').reduce((s, l) => s + (l.days || 0), 0),
          leaves,
          permissions
        },
        productivitySummary: {
          productivityScore: emp.productivityScore || 0,
          totalLoggedWorkHours: Math.round(emp.totalLoggedWorkHours || 0),
          tasksAssigned: emp.tasksAssigned || tasks.length,
          tasksDone: emp.tasksDone || completedTasks.length
        },
        recentActivities: activities.map(a => ({
          id: a._id,
          type: a.type || 'declaration',
          message: a.message || `Logged ${a.durationHours || 0}h`,
          durationHours: a.durationHours || 0,
          createdAt: a.createdAt
        })),
        documents
      }
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/manager/attendance
 * Department-scoped attendance table with daily/weekly/monthly filtering & early-departure computation.
 */
exports.getDepartmentAttendance = async (req, res) => {
  try {
    const department = resolveDepartment(req);
    if (!department) {
      return res.status(400).json({ success: false, message: 'No department assigned.' });
    }

    const { todayStr, startDate, endDate } = resolveDateRange({
      ...req,
      query: { ...req.query, range: req.query.range || 'today' }
    });

    const empFilter = {
      department,
      isSyntheticAccount: false,
      isSyntheticProfile: false
    };
    if (req.query.employeeId && req.query.employeeId !== 'all') {
      empFilter._id = req.query.employeeId;
    }

    const [teamMembers, schedule] = await Promise.all([
      Employee.find(empFilter).select('name email employeeIdCode role designation department').sort({ name: 1 }).lean(),
      WorkSchedule.findOne({ department, active: true }).lean()
        .then(s => s || WorkSchedule.findOne({ isDefault: true, active: true }).lean())
    ]);

    const memberIds = teamMembers.map(m => m._id);
    const attFilter = {
      attendanceDate: { $gte: startDate, $lte: endDate },
      $or: [{ department }, ...(memberIds.length ? [{ employee: { $in: memberIds } }] : [])]
    };
    if (req.query.employeeId && req.query.employeeId !== 'all') {
      attFilter.$and = [{ employee: req.query.employeeId }];
    }

    const [records, approvedLeaves] = await Promise.all([
      Attendance.find(attFilter)
        .populate('employee', 'name email employeeIdCode role designation department')
        .sort({ attendanceDate: -1, checkInTime: -1 })
        .lean(),
      Leave.find({
        department,
        status: 'Approved',
        startDate: { $lte: new Date(`${endDate}T23:59:59.999Z`) },
        endDate: { $gte: new Date(`${startDate}T00:00:00.000Z`) }
      }).select('employee employeeName startDate endDate leaveType').lean()
    ]);

    const expectedEndParts = String(schedule?.expectedEndTime || '17:00').split(':').map(Number);
    const expectedEndMinutes = (expectedEndParts[0] || 17) * 60 + (expectedEndParts[1] || 0);

    const enrichedRecords = records.map(r => {
      let earlyDepartureMinutes = 0;
      if (r.checkOutTime) {
        const co = new Date(r.checkOutTime);
        const coMins = co.getHours() * 60 + co.getMinutes();
        if (coMins < expectedEndMinutes) {
          earlyDepartureMinutes = expectedEndMinutes - coMins;
        }
      }
      return {
        ...r,
        earlyDepartureMinutes,
        workingHours: Number(((r.totalWorkingMinutes || 0) / 60).toFixed(2)),
        breakDurationMinutes: r.totalBreakMinutes || 0
      };
    });

    // If querying a single day (e.g. today), also compute absent / on-leave rows for visibility
    const presentEmpIds = new Set(
      enrichedRecords
        .filter(r => r.attendanceDate === endDate)
        .map(r => String(r.employee?._id || r.employee))
    );
    const onLeaveEmpIds = new Set(
      approvedLeaves
        .filter(l => {
          const s = new Date(l.startDate).toISOString().slice(0, 10);
          const e = new Date(l.endDate).toISOString().slice(0, 10);
          return endDate >= s && endDate <= e;
        })
        .map(l => String(l.employee))
    );

    const absentEmployees = teamMembers
      .filter(m => !presentEmpIds.has(String(m._id)) && !onLeaveEmpIds.has(String(m._id)))
      .map(m => ({
        _id: `absent_${m._id}_${endDate}`,
        employee: m,
        employeeName: m.name,
        department,
        attendanceDate: endDate,
        checkInTime: null,
        checkOutTime: null,
        totalWorkingMinutes: 0,
        workingHours: 0,
        breakDurationMinutes: 0,
        lateArrivalMinutes: 0,
        earlyDepartureMinutes: 0,
        status: 'absent',
        isDerivedAbsence: true
      }));

    let finalRecords = enrichedRecords;
    const statusFilter = req.query.status;
    if (statusFilter === 'absent') {
      finalRecords = absentEmployees;
    } else if (statusFilter === 'early_departure') {
      finalRecords = enrichedRecords.filter(r => r.earlyDepartureMinutes > 0);
    } else if (statusFilter === 'late') {
      finalRecords = enrichedRecords.filter(r => r.lateArrivalMinutes > 0 || r.status === 'late');
    } else if (statusFilter === 'active') {
      finalRecords = enrichedRecords.filter(r => (r.status === 'present' || r.status === 'late') && !r.checkOutTime);
    } else if (statusFilter === 'present') {
      finalRecords = enrichedRecords.filter(r => r.status !== 'absent');
    } else if (statusFilter && statusFilter !== 'all') {
      finalRecords = enrichedRecords.filter(r => r.status === statusFilter);
    } else if (startDate === endDate) {
      finalRecords = [...enrichedRecords, ...absentEmployees];
    }

    const summary = {
      department,
      startDate,
      endDate,
      todayStr,
      totalTeamMembers: teamMembers.length,
      presentCount: enrichedRecords.filter(r => r.attendanceDate === endDate).length,
      currentlyActiveCount: enrichedRecords.filter(r => r.attendanceDate === endDate && !r.checkOutTime && r.status !== 'on-break').length,
      onBreakCount: enrichedRecords.filter(r => r.attendanceDate === endDate && r.status === 'on-break').length,
      checkedOutCount: enrichedRecords.filter(r => r.attendanceDate === endDate && r.checkOutTime).length,
      lateCount: enrichedRecords.filter(r => r.lateArrivalMinutes > 0).length,
      earlyDepartureCount: enrichedRecords.filter(r => r.earlyDepartureMinutes > 0).length,
      absentCount: absentEmployees.length,
      onLeaveCount: onLeaveEmpIds.size,
      totalWorkingHours: Number((enrichedRecords.reduce((s, r) => s + (r.totalWorkingMinutes || 0), 0) / 60).toFixed(1)),
      totalBreakMinutes: enrichedRecords.reduce((s, r) => s + (r.breakDurationMinutes || 0), 0)
    };

    res.json({
      success: true,
      summary,
      employees: teamMembers,
      records: finalRecords
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/manager/leaves/pending
 */
exports.getDepartmentPendingLeaves = async (req, res) => {
  try {
    const department = resolveDepartment(req);
    if (!department) {
      return res.status(400).json({ success: false, message: 'No department assigned.' });
    }

    const leaves = await Leave.find({ department, status: 'Pending' })
      .populate('employee', 'name email role department')
      .populate('leavePolicy', 'name code isPaid')
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      department,
      count: leaves.length,
      leaves
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/manager/tasks
 */
exports.getDepartmentTasks = async (req, res) => {
  try {
    const department = resolveDepartment(req);
    if (!department) {
      return res.status(400).json({ success: false, message: 'No department assigned.' });
    }

    const team = await Employee.find({ department }).select('_id').lean();
    const memberIds = team.map(m => m._id);

    const filter = {
      $or: [{ department }, { assignedTo: { $in: memberIds } }]
    };

    if (req.query.status && req.query.status !== 'all') {
      if (req.query.status === 'pending_approval') filter.status = 'submitted';
      else filter.status = req.query.status;
    }

    const tasks = await Task.find(filter)
      .populate('assignedTo', 'name email role department')
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      department,
      count: tasks.length,
      tasks
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/manager/projects
 * Department-scoped projects with live task completion progress.
 */
exports.getDepartmentProjects = async (req, res) => {
  try {
    const department = resolveDepartment(req);
    if (!department) {
      return res.status(400).json({ success: false, message: 'No department assigned.' });
    }

    const [projects, tasks] = await Promise.all([
      Project.find({ department }).sort({ updatedAt: -1 }).limit(100).lean(),
      Task.find({ department }).select('project projectId status plannedHours').lean()
    ]);

    const enriched = projects.map(p => {
      const linked = tasks.filter(t =>
        (p.name && t.project === p.name) || (p.externalId && t.projectId === p.externalId)
      );
      const totalTasks = linked.length;
      const completedTasks = linked.filter(t => ['completed', 'accepted'].includes(t.status)).length;
      const progressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : (p.status === 'completed' ? 100 : 0);
      return {
        ...p,
        totalTasks,
        completedTasks,
        progressPercent
      };
    });

    res.json({ success: true, department, count: enriched.length, projects: enriched });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/manager/reports
 * Unified department-scoped reporting endpoint supporting all 7 Manager report types.
 */
exports.getManagerReports = async (req, res) => {
  try {
    const department = resolveDepartment(req);
    if (!department) {
      return res.status(400).json({ success: false, message: 'No department assigned.' });
    }

    const { startDate, endDate, startDt, endDt } = resolveDateRange({
      ...req,
      query: { ...req.query, range: req.query.range || 'month' }
    });

    const teamMembers = await Employee.find({
      department,
      isSyntheticAccount: false,
      isSyntheticProfile: false
    })
      .select('name email employeeIdCode role designation status productivityScore totalLoginHours totalLoggedWorkHours tasksAssigned tasksDone')
      .sort({ name: 1 })
      .lean();

    const memberIds = teamMembers.map(m => m._id);

    const [attendances, tasks, leaves, permissions, projects] = await Promise.all([
      Attendance.find({
        department,
        attendanceDate: { $gte: startDate, $lte: endDate }
      }).sort({ attendanceDate: -1 }).lean(),
      Task.find({
        $or: [{ department }, { assignedTo: { $in: memberIds } }],
        createdAt: { $gte: startDt, $lte: endDt }
      }).populate('assignedTo', 'name email employeeIdCode').sort({ createdAt: -1 }).lean(),
      Leave.find({
        department,
        startDate: { $lte: endDt },
        endDate: { $gte: startDt }
      }).sort({ startDate: -1 }).lean(),
      PermissionRequest.find({
        department,
        date: { $gte: startDate, $lte: endDate }
      }).sort({ date: -1 }).lean(),
      Project.find({ department }).sort({ updatedAt: -1 }).limit(50).lean()
    ]);

    // 1. Department Attendance Report
    const deptAttendanceReport = {
      department,
      dateRange: { startDate, endDate },
      totalSessions: attendances.length,
      onTimeSessions: attendances.filter(a => !a.lateArrivalMinutes).length,
      lateSessions: attendances.filter(a => a.lateArrivalMinutes > 0).length,
      totalWorkingHours: Number((attendances.reduce((s, a) => s + (a.totalWorkingMinutes || 0), 0) / 60).toFixed(1)),
      totalBreakMinutes: attendances.reduce((s, a) => s + (a.totalBreakMinutes || 0), 0),
      records: attendances.slice(0, 100)
    };

    // 2. Employee Attendance Report (aggregated per employee)
    const employeeAttendanceReport = teamMembers.map(m => {
      const empAtt = attendances.filter(a => String(a.employee) === String(m._id));
      const mins = empAtt.reduce((s, a) => s + (a.totalWorkingMinutes || 0), 0);
      const breaks = empAtt.reduce((s, a) => s + (a.totalBreakMinutes || 0), 0);
      const lateCount = empAtt.filter(a => a.lateArrivalMinutes > 0).length;
      return {
        employeeId: m._id,
        employeeIdCode: m.employeeIdCode || '-',
        name: m.name,
        role: m.designation || m.role,
        daysPresent: empAtt.length,
        lateDays: lateCount,
        totalWorkingHours: Number((mins / 60).toFixed(1)),
        totalBreakMinutes: breaks
      };
    });

    // 3. Task Completion Report
    const allDeptTasks = tasks.length ? tasks : await Task.find({ department }).populate('assignedTo', 'name email employeeIdCode').limit(200).lean();
    const taskCompletionReport = {
      total: allDeptTasks.length,
      completed: allDeptTasks.filter(t => ['completed', 'accepted'].includes(t.status)).length,
      submitted: allDeptTasks.filter(t => t.status === 'submitted').length,
      inProgress: allDeptTasks.filter(t => t.status === 'in-progress').length,
      pending: allDeptTasks.filter(t => ['pending', 'reopened'].includes(t.status)).length,
      overdue: allDeptTasks.filter(t => t.status === 'overdue' || (t.dueDate && new Date(t.dueDate) < new Date() && !['completed', 'accepted'].includes(t.status))).length,
      tasks: allDeptTasks.slice(0, 100)
    };

    // 4. Employee Productivity Report
    const employeeProductivityReport = teamMembers.map(m => {
      const empTasks = allDeptTasks.filter(t => String(t.assignedTo?._id || t.assignedTo) === String(m._id));
      const done = empTasks.filter(t => ['completed', 'accepted'].includes(t.status)).length;
      return {
        employeeId: m._id,
        employeeIdCode: m.employeeIdCode || '-',
        name: m.name,
        role: m.designation || m.role,
        productivityScore: m.productivityScore || 0,
        tasksAssigned: empTasks.length || m.tasksAssigned || 0,
        tasksCompleted: done || m.tasksDone || 0,
        completionRate: empTasks.length > 0 ? Math.round((done / empTasks.length) * 100) : 0,
        loggedHours: Math.round(m.totalLoggedWorkHours || 0)
      };
    });

    // 5. Leave & Permission Report
    const leaveReport = {
      totalLeaveRequests: leaves.length,
      approvedLeaves: leaves.filter(l => l.status === 'Approved').length,
      pendingLeaves: leaves.filter(l => l.status === 'Pending').length,
      rejectedLeaves: leaves.filter(l => l.status === 'Rejected').length,
      totalApprovedDays: leaves.filter(l => l.status === 'Approved').reduce((s, l) => s + (l.days || 0), 0),
      totalPermissionRequests: permissions.length,
      leaves,
      permissions
    };

    // 6. Project Progress Report
    const projectProgressReport = projects.map(p => {
      const pTasks = allDeptTasks.filter(t => (p.name && t.project === p.name) || (p.externalId && t.projectId === p.externalId));
      const done = pTasks.filter(t => ['completed', 'accepted'].includes(t.status)).length;
      return {
        projectId: p._id,
        name: p.name,
        status: p.status,
        totalTasks: pTasks.length,
        completedTasks: done,
        progressPercent: pTasks.length > 0 ? Math.round((done / pTasks.length) * 100) : (p.status === 'completed' ? 100 : 0),
        dueDate: p.dueDate || null
      };
    });

    // 7. Workload Report
    const workloadReport = teamMembers.map(m => {
      const empTasks = allDeptTasks.filter(t => String(t.assignedTo?._id || t.assignedTo) === String(m._id));
      const openTasks = empTasks.filter(t => !['completed', 'accepted'].includes(t.status));
      const plannedHours = openTasks.reduce((s, t) => s + (t.plannedHours || 0), 0);
      return {
        employeeId: m._id,
        name: m.name,
        role: m.designation || m.role,
        openTasksCount: openTasks.length,
        completedTasksCount: empTasks.length - openTasks.length,
        plannedOpenHours: Number(plannedHours.toFixed(1)),
        utilizationFlag: openTasks.length >= 5 ? 'High Load' : openTasks.length >= 2 ? 'Balanced' : 'Available Capacity'
      };
    });

    res.json({
      success: true,
      department,
      dateRange: { startDate, endDate },
      reports: {
        departmentAttendance: deptAttendanceReport,
        employeeAttendance: employeeAttendanceReport,
        taskCompletion: taskCompletionReport,
        employeeProductivity: employeeProductivityReport,
        leave: leaveReport,
        projectProgress: projectProgressReport,
        workload: workloadReport
      }
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};
