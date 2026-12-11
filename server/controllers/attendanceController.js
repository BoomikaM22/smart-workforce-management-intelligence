const Attendance = require('../models/Attendance');
const WorkSchedule = require('../models/WorkSchedule');
const Employee = require('../models/Employee');
const Leave = require('../models/Leave');
const { isAdmin, isManager } = require('../middleware/auth');
const { sendAttendanceCorrectionNotification } = require('../utils/emailService');

// Helper: Get YYYY-MM-DD from Date
const getTodayDateString = (d = new Date()) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// Helper: Find applicable work schedule
const findApplicableSchedule = async (employeeId, department) => {
  if (employeeId) {
    const personal = await WorkSchedule.findOne({ employee: employeeId, active: true });
    if (personal) return personal;
  }
  if (department) {
    const dept = await WorkSchedule.findOne({ department, active: true });
    if (dept) return dept;
  }
  return await WorkSchedule.findOne({ isDefault: true, active: true });
};

/**
 * Check-In
 * POST /api/attendance/check-in
 */
exports.checkIn = async (req, res) => {
  try {
    const employeeId = req.user._id;
    const todayStr = getTodayDateString();
    const now = new Date();

    // Prevent duplicate check-in on the same calendar day
    const existing = await Attendance.findOne({
      employee: employeeId,
      attendanceDate: todayStr
    });

    if (existing) {
      return res.status(400).json({
        success: false,
        message: 'Attendance record already exists for today. Duplicate check-ins are prohibited.',
        attendance: existing
      });
    }

    // Resolve schedule
    const schedule = await findApplicableSchedule(employeeId, req.user.department);

    let lateArrivalMinutes = 0;
    let initialStatus = 'present';

    if (schedule && schedule.expectedStartTime) {
      const [expH, expM] = schedule.expectedStartTime.split(':').map(Number);
      const expectedTime = new Date(now);
      expectedTime.setHours(expH, expM, 0, 0);

      const graceMinutes = schedule.gracePeriodMinutes || 0;
      const expectedWithGrace = new Date(expectedTime.getTime() + graceMinutes * 60000);

      if (now > expectedWithGrace) {
        lateArrivalMinutes = Math.max(0, Math.round((now - expectedTime) / 60000));
        initialStatus = 'late';
      }
    }

    const attendance = new Attendance({
      employee: employeeId,
      employeeName: req.user.name,
      department: req.user.department || 'General',
      attendanceDate: todayStr,
      checkInTime: now,
      status: initialStatus,
      lateArrivalMinutes,
      source: req.body.source || 'web',
      notes: req.body.notes || '',
      workSchedule: schedule ? schedule._id : null,
      auditTrail: [{
        action: 'check-in',
        timestamp: now,
        performedBy: employeeId,
        performedByName: req.user.name,
        newState: {
          status: initialStatus,
          checkInTime: now,
          lateArrivalMinutes
        }
      }]
    });

    await attendance.save();

    // Update Employee status
    await Employee.findByIdAndUpdate(employeeId, {
      status: 'active',
      lastSeen: now,
      loginTime: now.toLocaleTimeString()
    });

    return res.status(201).json({
      success: true,
      message: initialStatus === 'late' ? `Checked in (Late by ${lateArrivalMinutes} mins)` : 'Checked in successfully',
      attendance
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'Attendance record already exists for today. Duplicate check-ins are prohibited.'
      });
    }
    console.error('Error during check-in:', err);
    return res.status(500).json({ success: false, message: 'Server error during check-in', error: err.message });
  }
};

/**
 * Check-Out
 * POST /api/attendance/check-out
 */
exports.checkOut = async (req, res) => {
  try {
    const employeeId = req.user._id;
    const todayStr = getTodayDateString();
    const now = new Date();

    const attendance = await Attendance.findOne({
      employee: employeeId,
      attendanceDate: todayStr
    });

    if (!attendance) {
      return res.status(400).json({
        success: false,
        message: 'No active attendance record found for today. Please check in first.'
      });
    }

    if (attendance.checkOutTime) {
      return res.status(400).json({
        success: false,
        message: 'You have already checked out for today.'
      });
    }

    // Auto-close any active break session
    if (attendance.breaks && attendance.breaks.length > 0) {
      const activeBreak = attendance.breaks.find(b => !b.breakEnd);
      if (activeBreak) {
        activeBreak.breakEnd = now;
        activeBreak.durationMinutes = Math.max(1, Math.round((now - activeBreak.breakStart) / 60000));
      }
    }

    // Calculate total break minutes
    const totalBreakMinutes = attendance.breaks.reduce((acc, b) => acc + (b.durationMinutes || 0), 0);
    attendance.totalBreakMinutes = totalBreakMinutes;

    // Calculate total elapsed and working minutes
    const totalElapsedMinutes = Math.max(0, Math.round((now - attendance.checkInTime) / 60000));
    const totalWorkingMinutes = Math.max(0, totalElapsedMinutes - totalBreakMinutes);
    attendance.totalWorkingMinutes = totalWorkingMinutes;
    attendance.checkOutTime = now;

    // Check against schedule for early departure & overtime
    const schedule = attendance.workSchedule
      ? await WorkSchedule.findById(attendance.workSchedule)
      : await findApplicableSchedule(employeeId, req.user.department);

    if (schedule) {
      if (schedule.expectedEndTime) {
        const [expH, expM] = schedule.expectedEndTime.split(':').map(Number);
        const expectedEndTime = new Date(now);
        expectedEndTime.setHours(expH, expM, 0, 0);

        if (now < expectedEndTime) {
          attendance.earlyDepartureMinutes = Math.max(0, Math.round((expectedEndTime - now) / 60000));
        }
      }

      if (schedule.expectedWorkingMinutes && totalWorkingMinutes > schedule.expectedWorkingMinutes) {
        attendance.overtimeMinutes = totalWorkingMinutes - schedule.expectedWorkingMinutes;
      }
    }

    // Assign final status
    if (totalWorkingMinutes < 240) {
      // Under 4 hours is categorized as half-day
      attendance.status = 'half-day';
    } else {
      attendance.status = 'checked-out';
    }

    // Record audit trail
    attendance.auditTrail.push({
      action: 'check-out',
      timestamp: now,
      performedBy: employeeId,
      performedByName: req.user.name,
      newState: {
        checkOutTime: now,
        totalWorkingMinutes,
        totalBreakMinutes,
        overtimeMinutes: attendance.overtimeMinutes,
        earlyDepartureMinutes: attendance.earlyDepartureMinutes,
        status: attendance.status
      }
    });

    await attendance.save();

    // Update Employee status and cumulative hours
    const additionalHours = Number((totalWorkingMinutes / 60).toFixed(2));
    await Employee.findByIdAndUpdate(employeeId, {
      status: 'inactive',
      lastSeen: now,
      $inc: { totalLoginHours: additionalHours }
    });

    return res.status(200).json({
      success: true,
      message: 'Checked out successfully',
      attendance
    });
  } catch (err) {
    console.error('Error during check-out:', err);
    return res.status(500).json({ success: false, message: 'Server error during check-out', error: err.message });
  }
};

/**
 * Start Break
 * POST /api/attendance/break/start
 */
exports.startBreak = async (req, res) => {
  try {
    const employeeId = req.user._id;
    const todayStr = getTodayDateString();
    const now = new Date();

    const attendance = await Attendance.findOne({
      employee: employeeId,
      attendanceDate: todayStr
    });

    if (!attendance) {
      return res.status(400).json({ success: false, message: 'No active attendance check-in found for today.' });
    }

    if (attendance.checkOutTime) {
      return res.status(400).json({ success: false, message: 'Already checked out for today. Cannot start break.' });
    }

    // Check if break already active
    const hasActiveBreak = attendance.breaks.some(b => !b.breakEnd);
    if (hasActiveBreak) {
      return res.status(400).json({ success: false, message: 'A break session is already active.' });
    }

    attendance.breaks.push({
      breakStart: now,
      reason: req.body.reason || 'Standard Break'
    });
    attendance.status = 'on-break';

    attendance.auditTrail.push({
      action: 'break-start',
      timestamp: now,
      performedBy: employeeId,
      performedByName: req.user.name,
      newState: { status: 'on-break' }
    });

    await attendance.save();

    await Employee.findByIdAndUpdate(employeeId, { status: 'break', lastSeen: now });

    return res.status(200).json({
      success: true,
      message: 'Break session started',
      attendance
    });
  } catch (err) {
    console.error('Error starting break:', err);
    return res.status(500).json({ success: false, message: 'Server error starting break', error: err.message });
  }
};

/**
 * End Break
 * POST /api/attendance/break/end
 */
exports.endBreak = async (req, res) => {
  try {
    const employeeId = req.user._id;
    const todayStr = getTodayDateString();
    const now = new Date();

    const attendance = await Attendance.findOne({
      employee: employeeId,
      attendanceDate: todayStr
    });

    if (!attendance) {
      return res.status(400).json({ success: false, message: 'No active attendance check-in found for today.' });
    }

    const activeBreak = attendance.breaks.find(b => !b.breakEnd);
    if (!activeBreak) {
      return res.status(400).json({ success: false, message: 'No active break session found to end.' });
    }

    activeBreak.breakEnd = now;
    activeBreak.durationMinutes = Math.max(1, Math.round((now - activeBreak.breakStart) / 60000));

    attendance.totalBreakMinutes = attendance.breaks.reduce((acc, b) => acc + (b.durationMinutes || 0), 0);
    attendance.status = attendance.lateArrivalMinutes > 0 ? 'late' : 'present';

    attendance.auditTrail.push({
      action: 'break-end',
      timestamp: now,
      performedBy: employeeId,
      performedByName: req.user.name,
      newState: {
        status: attendance.status,
        durationMinutes: activeBreak.durationMinutes,
        totalBreakMinutes: attendance.totalBreakMinutes
      }
    });

    await attendance.save();

    await Employee.findByIdAndUpdate(employeeId, { status: 'active', lastSeen: now });

    return res.status(200).json({
      success: true,
      message: `Break ended (${activeBreak.durationMinutes} mins)`,
      attendance
    });
  } catch (err) {
    console.error('Error ending break:', err);
    return res.status(500).json({ success: false, message: 'Server error ending break', error: err.message });
  }
};

/**
 * Get Today's Live Attendance Status
 * GET /api/attendance/today
 */
exports.getTodayAttendance = async (req, res) => {
  try {
    const employeeId = req.user._id;
    const todayStr = getTodayDateString();

    const attendance = await Attendance.findOne({
      employee: employeeId,
      attendanceDate: todayStr
    }).populate('workSchedule');

    const schedule = attendance?.workSchedule || await findApplicableSchedule(employeeId, req.user.department);

    const isCheckedIn = Boolean(attendance && attendance.checkInTime);
    const isCheckedOut = Boolean(attendance && attendance.checkOutTime);
    const activeBreak = attendance ? attendance.breaks.find(b => !b.breakEnd) : null;
    const isOnBreak = Boolean(activeBreak);

    return res.status(200).json({
      success: true,
      attendanceDate: todayStr,
      attendance,
      schedule,
      isCheckedIn,
      isCheckedOut,
      isOnBreak,
      activeBreak
    });
  } catch (err) {
    console.error('Error fetching today attendance:', err);
    return res.status(500).json({ success: false, message: 'Server error fetching today attendance', error: err.message });
  }
};

/**
 * Get Employee's Attendance History
 * GET /api/attendance/my-history
 */
exports.getMyHistory = async (req, res) => {
  try {
    const employeeId = req.user._id;
    const { startDate, endDate, page = 1, limit = 20 } = req.query;

    const query = { employee: employeeId };
    if (startDate || endDate) {
      query.attendanceDate = {};
      if (startDate) query.attendanceDate.$gte = startDate;
      if (endDate) query.attendanceDate.$lte = endDate;
    }

    const pageNum = parseInt(page, 10) || 1;
    const limitNum = parseInt(limit, 10) || 20;
    const skip = (pageNum - 1) * limitNum;

    const [records, total] = await Promise.all([
      Attendance.find(query)
        .sort({ attendanceDate: -1 })
        .skip(skip)
        .limit(limitNum)
        .populate('workSchedule'),
      Attendance.countDocuments(query)
    ]);

    return res.status(200).json({
      success: true,
      records,
      pagination: {
        total,
        page: pageNum,
        pages: Math.ceil(total / limitNum) || 1,
        limit: limitNum
      }
    });
  } catch (err) {
    console.error('Error fetching attendance history:', err);
    return res.status(500).json({ success: false, message: 'Server error fetching history', error: err.message });
  }
};

/**
 * Monthly Attendance Calendar
 * GET /api/attendance/monthly
 */
exports.getMonthlyCalendar = async (req, res) => {
  try {
    const { month, employeeId: targetId } = req.query;
    // Default to current month YYYY-MM
    const currentMonth = month || getTodayDateString().slice(0, 7);
    const employeeId = targetId || req.user._id;

    const employee = await Employee.findById(employeeId).select('name email department role');
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    // Role-based authorization & department isolation:
    if (!req.user.isAdmin) {
      const isMgr = req.user.role === 'Manager' || req.user.role === 'Department Manager' || String(req.user.role).toLowerCase() === 'manager';
      if (isMgr) {
        if (employee.department !== req.user.department) {
          return res.status(403).json({
            success: false,
            message: `Unauthorized. Department Managers can only view attendance for employees in their assigned department (${req.user.department}).`
          });
        }
      } else if (String(employeeId) !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Unauthorized to view other employee attendance calendar.' });
      }
    }

    const schedule = await findApplicableSchedule(employeeId, employee.department);
    const workingDays = schedule?.workingDays || [1, 2, 3, 4, 5];

    // Find attendance records for this month
    const attendanceRecords = await Attendance.find({
      employee: employeeId,
      attendanceDate: { $regex: `^${currentMonth}` }
    });

    const attendanceMap = new Map();
    attendanceRecords.forEach(att => attendanceMap.set(att.attendanceDate, att));

    // Find relevant leaves for this month (Approved & Pending)
    const [yearNum, monthNum] = currentMonth.split('-').map(Number);
    const startOfMonth = new Date(Date.UTC(yearNum, monthNum - 1, 1));
    const endOfMonth = new Date(Date.UTC(yearNum, monthNum, 0, 23, 59, 59));

    const monthLeaves = await Leave.find({
      employee: employeeId,
      status: { $in: ['Approved', 'Pending'] },
      startDate: { $lte: endOfMonth },
      endDate: { $gte: startOfMonth }
    });

    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
    const todayStr = getTodayDateString();

    const days = [];
    let presentDays = 0;
    let lateDays = 0;
    let leaveDays = 0;
    let pendingLeaveDays = 0;
    let totalWorkingMinutes = 0;
    let totalWorkingDays = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const dayStr = `${currentMonth}-${String(day).padStart(2, '0')}`;
      const dayDate = new Date(`${dayStr}T00:00:00Z`);
      const dayOfWeek = dayDate.getUTCDay(); // 0 = Sunday, 6 = Saturday
      const isWorkingDay = workingDays.includes(dayOfWeek);

      if (isWorkingDay) totalWorkingDays++;

      const isFuture = dayStr > todayStr;
      const isToday = dayStr === todayStr;

      // Check attendance
      const att = attendanceMap.get(dayStr);

      // Check leave
      const leave = monthLeaves.find(l => {
        const lStart = getTodayDateString(new Date(l.startDate));
        const lEnd = getTodayDateString(new Date(l.endDate));
        return dayStr >= lStart && dayStr <= lEnd;
      });

      let dayStatus = 'no-record';
      if (att) {
        dayStatus = att.status;
        if (att.status === 'present' || att.status === 'checked-out') presentDays++;
        if (att.status === 'late') {
          lateDays++;
          presentDays++;
        }
        totalWorkingMinutes += (att.totalWorkingMinutes || 0);
      } else if (leave) {
        if (leave.status === 'Approved') {
          dayStatus = 'on-leave';
          leaveDays++;
        } else {
          dayStatus = 'leave-pending';
          pendingLeaveDays++;
        }
      } else if (!isWorkingDay) {
        dayStatus = 'weekend';
      } else if (isFuture) {
        dayStatus = 'upcoming';
      } else {
        dayStatus = 'absent';
      }

      days.push({
        date: dayStr,
        dayOfMonth: day,
        dayOfWeek,
        isWorkingDay,
        isToday,
        isFuture,
        status: dayStatus,
        attendance: att ? {
          id: att._id,
          checkInTime: att.checkInTime,
          checkOutTime: att.checkOutTime,
          totalWorkingMinutes: att.totalWorkingMinutes,
          totalBreakMinutes: att.totalBreakMinutes,
          lateArrivalMinutes: att.lateArrivalMinutes,
          overtimeMinutes: att.overtimeMinutes,
          status: att.status,
          correctionStatus: att.correctionStatus
        } : null,
        leave: leave ? {
          id: leave._id,
          leaveType: leave.leaveType,
          status: leave.status,
          reason: leave.reason
        } : null
      });
    }

    return res.status(200).json({
      success: true,
      month: currentMonth,
      employee: {
        id: employee._id,
        name: employee.name,
        department: employee.department
      },
      schedule: schedule ? {
        expectedStartTime: schedule.expectedStartTime,
        expectedEndTime: schedule.expectedEndTime,
        workingDays: schedule.workingDays,
        expectedWorkingMinutes: schedule.expectedWorkingMinutes
      } : null,
      summary: {
        totalWorkingDays,
        presentDays,
        lateDays,
        leaveDays,
        absentDays: Math.max(0, totalWorkingDays - presentDays - leaveDays),
        totalWorkingHours: Number((totalWorkingMinutes / 60).toFixed(1))
      },
      days
    });
  } catch (err) {
    console.error('Error fetching monthly calendar:', err);
    return res.status(500).json({ success: false, message: 'Server error fetching calendar', error: err.message });
  }
};

/**
 * Attendance Summary (Organization / Department)
 * GET /api/attendance/summary
 */
exports.getAttendanceSummary = async (req, res) => {
  try {
    const { date, department } = req.query;
    const targetDate = date || getTodayDateString();

    const query = { attendanceDate: targetDate };
    const adm = isAdmin(req.user);
    const mgr = isManager(req.user);

    if (!adm) {
      if (mgr) {
        if (department && department !== 'all' && department !== req.user.department) {
          return res.status(403).json({ success: false, message: `Forbidden: Managers can only view attendance summary for ${req.user.department}.` });
        }
        query.department = req.user.department;
      } else {
        query.employee = req.user._id;
      }
    } else if (department && department !== 'all') {
      query.department = department;
    }

    const [todayRecords, totalEmployees] = await Promise.all([
      Attendance.find(query).sort({ checkInTime: -1 }),
      !adm && !mgr
        ? Promise.resolve(1)
        : Employee.countDocuments({
            isSyntheticAccount: false,
            isSyntheticProfile: false,
            ...(query.department ? { department: query.department } : {})
          })
    ]);

    const presentCount = todayRecords.length;
    const currentlyActive = todayRecords.filter(r => (r.status === 'present' || r.status === 'late') && !r.checkOutTime).length;
    const onBreakCount = todayRecords.filter(r => r.status === 'on-break').length;
    const checkedOutCount = todayRecords.filter(r => r.checkOutTime).length;
    const lateCount = todayRecords.filter(r => r.lateArrivalMinutes > 0).length;

    const totalWorkingMinutes = todayRecords.reduce((acc, r) => acc + (r.totalWorkingMinutes || 0), 0);
    const totalWorkingHours = Number((totalWorkingMinutes / 60).toFixed(1));

    return res.status(200).json({
      success: true,
      scope: adm ? (query.department || 'Organization') : (mgr ? req.user.department : 'self'),
      targetDate,
      totalEmployees,
      presentCount,
      currentlyActive,
      onBreakCount,
      checkedOutCount,
      lateCount,
      totalWorkingHours,
      recentRecords: todayRecords.slice(0, 15)
    });
  } catch (err) {
    console.error('Error generating attendance summary:', err);
    return res.status(500).json({ success: false, message: 'Server error generating summary', error: err.message });
  }
};

/**
 * Request Attendance Correction
 * POST /api/attendance/corrections
 */
exports.requestCorrection = async (req, res) => {
  try {
    const { attendanceDate, requestedCheckIn, requestedCheckOut, reason } = req.body;
    const employeeId = req.user._id;

    if (!attendanceDate || !reason) {
      return res.status(400).json({ success: false, message: 'attendanceDate and reason are mandatory for correction requests.' });
    }

    let attendance = await Attendance.findOne({
      employee: employeeId,
      attendanceDate
    });

    const now = new Date();

    if (!attendance) {
      // Create missing attendance record for past date to attach correction
      attendance = new Attendance({
        employee: employeeId,
        employeeName: req.user.name,
        department: req.user.department || 'General',
        attendanceDate,
        checkInTime: requestedCheckIn ? new Date(requestedCheckIn) : now,
        status: 'absent',
        source: 'correction',
        correctionStatus: 'pending'
      });
    }

    attendance.correctionStatus = 'pending';
    attendance.correctionRequest = {
      requestedCheckIn: requestedCheckIn ? new Date(requestedCheckIn) : attendance.checkInTime,
      requestedCheckOut: requestedCheckOut ? new Date(requestedCheckOut) : null,
      reason: reason.trim(),
      status: 'pending',
      requestedAt: now,
      originalCheckIn: attendance.checkInTime,
      originalCheckOut: attendance.checkOutTime
    };

    attendance.auditTrail.push({
      action: 'correction-requested',
      timestamp: now,
      performedBy: employeeId,
      performedByName: req.user.name,
      reason: reason.trim()
    });

    await attendance.save();

    return res.status(201).json({
      success: true,
      message: 'Correction request submitted for manager review.',
      attendance
    });
  } catch (err) {
    console.error('Error submitting correction request:', err);
    return res.status(500).json({ success: false, message: 'Server error submitting correction', error: err.message });
  }
};

/**
 * Get Correction Requests (Role-based)
 * GET /api/attendance/corrections
 */
exports.getCorrections = async (req, res) => {
  try {
    const { status = 'all' } = req.query;
    const query = {};

    if (status !== 'all') {
      query.correctionStatus = status;
    } else {
      query.correctionStatus = { $in: ['pending', 'approved', 'rejected'] };
    }

    if (!isAdmin(req.user) && !isManager(req.user)) {
      // Regular employee sees only own requests
      query.employee = req.user._id;
    } else if (isManager(req.user) && !isAdmin(req.user)) {
      // Manager sees their department
      query.department = req.user.department;
    }

    const corrections = await Attendance.find(query)
      .sort({ 'correctionRequest.requestedAt': -1 })
      .populate('employee', 'name email role department');

    return res.status(200).json({
      success: true,
      count: corrections.length,
      corrections
    });
  } catch (err) {
    console.error('Error fetching corrections:', err);
    return res.status(500).json({ success: false, message: 'Server error fetching corrections', error: err.message });
  }
};

/**
 * Approve Correction Request
 * PATCH /api/attendance/corrections/:id/approve
 */
exports.approveCorrection = async (req, res) => {
  try {
    const { id } = req.params;
    const { comments } = req.body;

    if (!isAdmin(req.user) && !isManager(req.user)) {
      return res.status(403).json({ success: false, message: 'Only managers and administrators can approve corrections.' });
    }

    const attendance = await Attendance.findById(id).populate('employee');
    if (!attendance || attendance.correctionStatus !== 'pending') {
      return res.status(404).json({ success: false, message: 'Pending correction request not found.' });
    }

    // Prevent self-approval of attendance correction
    if (String(attendance.employee?._id || attendance.employee) === String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Self-approval of attendance corrections is strictly prohibited.' });
    }

    // Manager department restriction
    if (isManager(req.user) && !isAdmin(req.user)) {
      if (req.user.department && attendance.department && req.user.department !== attendance.department) {
        return res.status(403).json({
          success: false,
          message: `Unauthorized. Department Managers can only review corrections within their assigned department (${req.user.department}).`
        });
      }
    }

    const now = new Date();
    const reqData = attendance.correctionRequest;

    const previousState = {
      checkInTime: attendance.checkInTime,
      checkOutTime: attendance.checkOutTime,
      totalWorkingMinutes: attendance.totalWorkingMinutes,
      status: attendance.status
    };

    // Apply corrected times
    if (reqData.requestedCheckIn) {
      attendance.checkInTime = reqData.requestedCheckIn;
    }
    if (reqData.requestedCheckOut) {
      attendance.checkOutTime = reqData.requestedCheckOut;
    }

    // Recalculate working duration
    if (attendance.checkInTime && attendance.checkOutTime) {
      const elapsed = Math.max(0, Math.round((attendance.checkOutTime - attendance.checkInTime) / 60000));
      attendance.totalWorkingMinutes = Math.max(0, elapsed - (attendance.totalBreakMinutes || 0));
      attendance.status = attendance.totalWorkingMinutes >= 240 ? 'checked-out' : 'half-day';
    } else {
      attendance.status = 'present';
    }

    attendance.correctionStatus = 'approved';
    attendance.correctionRequest.status = 'approved';
    attendance.correctionRequest.reviewedBy = req.user._id;
    attendance.correctionRequest.reviewedAt = now;
    attendance.correctionRequest.comments = comments || 'Approved by supervisor';

    attendance.auditTrail.push({
      action: 'correction-approved',
      timestamp: now,
      performedBy: req.user._id,
      performedByName: req.user.name,
      previousState,
      newState: {
        checkInTime: attendance.checkInTime,
        checkOutTime: attendance.checkOutTime,
        totalWorkingMinutes: attendance.totalWorkingMinutes,
        status: attendance.status
      },
      reason: comments || 'Supervisor approval'
    });

    await attendance.save();

    // Send notification email asynchronously
    if (attendance.employee?.email) {
      sendAttendanceCorrectionNotification({
        employeeName: attendance.employee.name,
        employeeEmail: attendance.employee.email,
        attendanceDate: attendance.attendanceDate,
        status: 'approved',
        comments: comments || 'Approved by supervisor',
        reviewerName: req.user.name
      }).catch(e => console.error('Error dispatching correction email:', e));
    }

    return res.status(200).json({
      success: true,
      message: 'Correction request approved and attendance updated.',
      attendance
    });
  } catch (err) {
    console.error('Error approving correction:', err);
    return res.status(500).json({ success: false, message: 'Server error approving correction', error: err.message });
  }
};

/**
 * Reject Correction Request
 * PATCH /api/attendance/corrections/:id/reject
 */
exports.rejectCorrection = async (req, res) => {
  try {
    const { id } = req.params;
    const { comments } = req.body;

    if (!isAdmin(req.user) && !isManager(req.user)) {
      return res.status(403).json({ success: false, message: 'Only managers and administrators can reject corrections.' });
    }

    const attendance = await Attendance.findById(id).populate('employee');
    if (!attendance || attendance.correctionStatus !== 'pending') {
      return res.status(404).json({ success: false, message: 'Pending correction request not found.' });
    }

    // Prevent self-approval of attendance correction
    if (String(attendance.employee?._id || attendance.employee) === String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Self-approval of attendance corrections is strictly prohibited.' });
    }

    // Manager department restriction
    if (isManager(req.user) && !isAdmin(req.user)) {
      if (req.user.department && attendance.department && req.user.department !== attendance.department) {
        return res.status(403).json({
          success: false,
          message: `Unauthorized. Department Managers can only review corrections within their assigned department (${req.user.department}).`
        });
      }
    }

    const now = new Date();

    attendance.correctionStatus = 'rejected';
    attendance.correctionRequest.status = 'rejected';
    attendance.correctionRequest.reviewedBy = req.user._id;
    attendance.correctionRequest.reviewedAt = now;
    attendance.correctionRequest.comments = comments || 'Rejected by supervisor';

    attendance.auditTrail.push({
      action: 'correction-rejected',
      timestamp: now,
      performedBy: req.user._id,
      performedByName: req.user.name,
      reason: comments || 'Supervisor rejected correction'
    });

    await attendance.save();

    // Send notification email asynchronously
    if (attendance.employee?.email) {
      sendAttendanceCorrectionNotification({
        employeeName: attendance.employee.name,
        employeeEmail: attendance.employee.email,
        attendanceDate: attendance.attendanceDate,
        status: 'rejected',
        comments: comments || 'Rejected by supervisor',
        reviewerName: req.user.name
      }).catch(e => console.error('Error dispatching correction rejection email:', e));
    }

    return res.status(200).json({
      success: true,
      message: 'Correction request rejected.',
      attendance
    });
  } catch (err) {
    console.error('Error rejecting correction:', err);
    return res.status(500).json({ success: false, message: 'Server error rejecting correction', error: err.message });
  }
};

/**
 * Get or Seed Work Schedules
 * GET /api/attendance/schedules
 */
exports.getSchedules = async (req, res) => {
  try {
    let schedules = await WorkSchedule.find().sort({ isDefault: -1, department: 1 });

    // Seed default schedule if none exists
    if (schedules.length === 0) {
      const defaultSchedule = new WorkSchedule({
        title: 'Standard Enterprise Schedule',
        isDefault: true,
        workingDays: [1, 2, 3, 4, 5],
        expectedStartTime: '09:00',
        expectedEndTime: '17:00',
        gracePeriodMinutes: 15,
        expectedWorkingMinutes: 480,
        expectedBreakMinutes: 60,
        flexibleHours: false,
        active: true
      });
      await defaultSchedule.save();
      schedules = [defaultSchedule];
    }

    return res.status(200).json({ success: true, schedules });
  } catch (err) {
    console.error('Error fetching schedules:', err);
    return res.status(500).json({ success: false, message: 'Server error fetching schedules', error: err.message });
  }
};

/**
 * Upsert Work Schedule (Admin only)
 * POST /api/attendance/schedules
 */
exports.upsertSchedule = async (req, res) => {
  try {
    if (!req.user.isAdmin) {
      return res.status(403).json({ success: false, message: 'Only administrators can configure work schedules.' });
    }

    const { id, title, department, expectedStartTime, expectedEndTime, gracePeriodMinutes, expectedWorkingMinutes, isDefault } = req.body;

    let schedule;
    if (id) {
      schedule = await WorkSchedule.findByIdAndUpdate(id, req.body, { new: true });
    } else {
      schedule = new WorkSchedule(req.body);
      await schedule.save();
    }

    return res.status(200).json({ success: true, message: 'Schedule saved successfully', schedule });
  } catch (err) {
    console.error('Error saving schedule:', err);
    return res.status(500).json({ success: false, message: 'Server error saving schedule', error: err.message });
  }
};

