const Employee   = require('../models/Employee');
const Attendance = require('../models/Attendance');
const Leave      = require('../models/Leave');
const Task       = require('../models/Task');
const Activity   = require('../models/Activity');
const mongoose   = require('mongoose');

const getTodayDateString = () => {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Resolve target department securely based on caller role.
 * Managers are strictly locked to req.user.department.
 * Admins can optionally inspect a specific department via ?department= query.
 */
const resolveDepartment = (req) => {
  const isAdm = req.user?.isAdmin === true || String(req.user?.role).toLowerCase() === 'admin';
  if (!isAdm) {
    return req.user?.department;
  }
  return req.query.department || req.user?.department || 'Engineering';
};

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

    const todayStr = getTodayDateString();

    // 1. Fetch department team members (excluding historical synthetic bulk accounts)
    const teamMembers = await Employee.find({
      department,
      isSyntheticAccount: false,
      isSyntheticProfile: false
    })
      .select('-password')
      .sort({ name: 1 })
      .lean();

    const memberIds = teamMembers.map(m => m._id);
    const totalTeamMembers = teamMembers.length;

    // 2. Fetch today's attendance records for this department
    const todayAttendances = await Attendance.find({
      attendanceDate: todayStr,
      $or: [
        { department },
        { employee: { $in: memberIds } }
      ]
    }).populate('employee', 'name email role status').lean();

    const attendanceMap = new Map();
    todayAttendances.forEach(att => {
      const empIdStr = String(att.employee?._id || att.employee);
      attendanceMap.set(empIdStr, att);
    });

    let presentCount = 0;
    let onBreakCount = 0;
    let checkedOutCount = 0;
    let lateCount = 0;

    todayAttendances.forEach(att => {
      if (att.checkOutTime) {
        checkedOutCount++;
      } else if (att.status === 'on-break') {
        onBreakCount++;
      } else if (att.status === 'present' || att.status === 'late') {
        presentCount++;
      }
      if (att.lateArrivalMinutes > 0) {
        lateCount++;
      }
    });

    const activeAtWork = presentCount + onBreakCount + checkedOutCount;
    const absentCount = Math.max(0, totalTeamMembers - activeAtWork);

    // 3. Fetch pending leave requests for this department
    const pendingLeaves = await Leave.find({
      department,
      status: 'Pending'
    })
      .populate('employee', 'name email role department')
      .populate('leavePolicy', 'name code isPaid')
      .sort({ createdAt: -1 })
      .lean();

    // 4. Fetch department tasks
    const tasks = await Task.find({
      $or: [
        { department },
        { assignedTo: { $in: memberIds } }
      ]
    })
      .populate('assignedTo', 'name email role department')
      .sort({ createdAt: -1 })
      .lean();

    const tasksSummary = {
      total: tasks.length,
      pending: tasks.filter(t => t.status === 'pending').length,
      inProgress: tasks.filter(t => t.status === 'in-progress').length,
      completed: tasks.filter(t => t.status === 'completed').length,
      overdue: tasks.filter(t => t.status === 'overdue').length
    };

    // 5. Workload distribution per team member
    const taskCountMap = new Map();
    tasks.forEach(t => {
      const assigneeId = String(t.assignedTo?._id || t.assignedTo);
      const curr = taskCountMap.get(assigneeId) || { total: 0, active: 0, completed: 0 };
      curr.total++;
      if (t.status === 'completed') {
        curr.completed++;
      } else {
        curr.active++;
      }
      taskCountMap.set(assigneeId, curr);
    });

    const workloadDistribution = teamMembers.map(m => {
      const empIdStr = String(m._id);
      const taskStats = taskCountMap.get(empIdStr) || { total: 0, active: 0, completed: 0 };
      const att = attendanceMap.get(empIdStr);
      let liveStatus = 'offline';
      if (att) {
        if (att.checkOutTime) liveStatus = 'checked-out';
        else if (att.status === 'on-break') liveStatus = 'on-break';
        else liveStatus = 'active';
      }

      return {
        id: m._id,
        name: m.name,
        email: m.email,
        role: m.role,
        productivityScore: m.productivityScore || 0,
        liveStatus,
        checkInTime: att?.checkInTime || null,
        workingMinutes: att?.totalWorkingMinutes || 0,
        activeTasks: taskStats.active,
        completedTasks: taskStats.completed,
        totalTasks: taskStats.total
      };
    });

    // 6. Recent team activity (department-scoped using indexed employee field)
    const recentActivityDocs = await Activity.find({
      employee: { $in: memberIds }
    })
      .populate('employee', 'name email role')
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();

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
      manager: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
        isAdmin: !!req.user.isAdmin
      },
      metrics: {
        totalTeamMembers,
        presentCount,
        onBreakCount,
        absentCount,
        lateCount,
        checkedOutCount,
        pendingLeavesCount: pendingLeaves.length,
        tasksSummary
      },
      teamMembers: workloadDistribution,
      pendingLeaves,
      departmentTasks: tasks.slice(0, 20),
      workloadDistribution,
      recentActivity
    });
  } catch (err) {
    console.error('getManagerOverview Error:', err);
    res.status(500).json({ success: false, message: err.message });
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

    const team = await Employee.find({
      department,
      isSyntheticAccount: false,
      isSyntheticProfile: false
    })
      .select('-password')
      .sort({ name: 1 })
      .lean();

    res.json({
      success: true,
      department,
      count: team.length,
      employees: team
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/manager/leaves/pending
 * Pending leave applications strictly for manager's department.
 */
exports.getDepartmentPendingLeaves = async (req, res) => {
  try {
    const department = resolveDepartment(req);
    if (!department) {
      return res.status(400).json({ success: false, message: 'No department assigned.' });
    }

    const leaves = await Leave.find({
      department,
      status: 'Pending'
    })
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
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/manager/tasks
 * Tasks scoped strictly to manager's department.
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
      $or: [
        { department },
        { assignedTo: { $in: memberIds } }
      ]
    };

    if (req.query.status && req.query.status !== 'all') {
      filter.status = req.query.status;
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
    res.status(500).json({ success: false, message: err.message });
  }
};
