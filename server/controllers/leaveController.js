const mongoose = require('mongoose');
const Leave = require('../models/Leave');
const LeavePolicy = require('../models/LeavePolicy');
const LeaveLedger = require('../models/LeaveLedger');
const PermissionRequest = require('../models/PermissionRequest');
const Holiday = require('../models/Holiday');
const WorkSchedule = require('../models/WorkSchedule');
const Employee = require('../models/Employee');
const NotificationLog = require('../models/NotificationLog');
const { isAdmin, isManager } = require('../middleware/auth');
const { logAuditEvent } = require('../utils/auditLogger');
const { sendLeaveApplicationAlert, sendLeaveStatusNotification } = require('../utils/emailService');
const { withTransaction: runDbTransaction } = require('../utils/dbTransaction');

const withTransaction = async (workFn) => {
  const { result } = await runDbTransaction(workFn);
  return result;
};

/**
 * Helper: Seed default statutory holidays if none exist
 */
const seedDefaultHolidaysIfEmpty = async () => {
  const count = await Holiday.countDocuments();
  if (count > 0) return;

  const curYear = new Date().getFullYear();
  const holidays = [
    { name: "New Year's Day", date: `${curYear}-01-01`, year: curYear, isMandatory: true, description: 'National Holiday' },
    { name: 'Labor Day', date: `${curYear}-05-01`, year: curYear, isMandatory: true, description: 'International Workers Day' },
    { name: 'Independence Day', date: `${curYear}-08-15`, year: curYear, isMandatory: true, description: 'National Holiday' },
    { name: 'Christmas Day', date: `${curYear}-12-25`, year: curYear, isMandatory: true, description: 'Public Holiday' }
  ];

  await Holiday.insertMany(holidays);
};

/**
 * Helper: Calculate working days excluding employee non-working days AND public holidays
 * Phase 5 Final Hardening: Supports half-day leave and cross-year split
 */
const calculateWorkingDays = async (startDate, endDate, employeeId = null, isHalfDay = false) => {
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (start > end) return { totalDays: 0, yearBreakdown: {} };

  // Resolve employee's schedule working days (default Mon-Fri: [1, 2, 3, 4, 5])
  let workingDaysOfWeek = [1, 2, 3, 4, 5];
  if (employeeId) {
    const personal = await WorkSchedule.findOne({ employee: employeeId, active: true });
    if (personal && personal.workingDays?.length) {
      workingDaysOfWeek = personal.workingDays;
    } else {
      const def = await WorkSchedule.findOne({ isDefault: true, active: true });
      if (def && def.workingDays?.length) workingDaysOfWeek = def.workingDays;
    }
  }

  // Generate list of all calendar date strings in range
  const dateStrings = [];
  const cur = new Date(start);
  while (cur <= end) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    dateStrings.push(`${y}-${m}-${d}`);
    cur.setDate(cur.getDate() + 1);
  }

  // Query public holidays overlapping with these dates
  await seedDefaultHolidaysIfEmpty();
  const holidays = await Holiday.find({ date: { $in: dateStrings }, active: true });
  const holidayDates = new Set(holidays.map(h => h.date));

  const yearBreakdown = {};
  let count = 0;

  dateStrings.forEach(dateStr => {
    const dt = new Date(`${dateStr}T00:00:00Z`);
    const dayOfWeek = dt.getUTCDay(); // 0 = Sun, 6 = Sat
    const year = parseInt(dateStr.split('-')[0]);

    // Must be in scheduled working days AND not a public holiday
    const isScheduledWorkDay = workingDaysOfWeek.includes(dayOfWeek);
    const isHoliday = holidayDates.has(dateStr);

    if (isScheduledWorkDay && !isHoliday) {
      const inc = isHalfDay ? 0.5 : 1;
      count += inc;
      yearBreakdown[year] = Number(((yearBreakdown[year] || 0) + inc).toFixed(2));
    }
  });

  return { totalDays: Number(count.toFixed(2)), yearBreakdown };
};

/**
 * Helper: Seed default policies if empty
 * PART A ITEM 1: Default policies are seeded as INACTIVE (active: false)
 * until an administrator explicitly reviews and activates them.
 */
const seedDefaultPoliciesIfEmpty = async (adminId) => {
  const count = await LeavePolicy.countDocuments();
  if (count > 0) return;

  const defaults = [
    {
      name: 'Annual Leave',
      code: 'AL',
      description: 'Standard paid annual vacation leave entitlement.',
      annualEntitlement: 18,
      accrualFrequency: 'monthly',
      carryForwardLimit: 5,
      maxConsecutiveDays: 14,
      eligibility: 'all',
      probationRestricted: false,
      isPaid: true,
      requiresAttachment: false,
      leaveYearStart: '01-01',
      leaveYearEnd: '12-31',
      approvalLevels: ['Department Manager', 'HR'],
      active: false, // Inactive until admin reviews & activates (Part A Item 1)
      configuredBy: adminId
    },
    {
      name: 'Sick Leave',
      code: 'SL',
      description: 'Paid medical leave for health recovery and illness.',
      annualEntitlement: 12,
      accrualFrequency: 'annual',
      carryForwardLimit: 0,
      maxConsecutiveDays: 7,
      eligibility: 'all',
      probationRestricted: false,
      isPaid: true,
      requiresAttachment: true,
      attachmentMinDays: 2,
      leaveYearStart: '01-01',
      leaveYearEnd: '12-31',
      approvalLevels: ['Department Manager', 'HR'],
      active: false, // Inactive until admin reviews & activates (Part A Item 1)
      configuredBy: adminId
    },
    {
      name: 'Casual Leave',
      code: 'CL',
      description: 'Short-duration leave for personal emergencies and urgent affairs.',
      annualEntitlement: 10,
      accrualFrequency: 'annual',
      carryForwardLimit: 0,
      maxConsecutiveDays: 3,
      eligibility: 'all',
      probationRestricted: false,
      isPaid: true,
      requiresAttachment: false,
      leaveYearStart: '01-01',
      leaveYearEnd: '12-31',
      approvalLevels: ['Department Manager'],
      active: false, // Inactive until admin reviews & activates (Part A Item 1)
      configuredBy: adminId
    },
    {
      name: 'Unpaid Leave',
      code: 'UL',
      description: 'Approved leave of absence without payroll compensation.',
      annualEntitlement: 30,
      accrualFrequency: 'none',
      carryForwardLimit: 0,
      maxConsecutiveDays: 30,
      eligibility: 'all',
      probationRestricted: false,
      isPaid: false,
      requiresAttachment: false,
      leaveYearStart: '01-01',
      leaveYearEnd: '12-31',
      approvalLevels: ['Department Manager', 'HR', 'Administrator'],
      active: false, // Inactive until admin reviews & activates (Part A Item 1)
      configuredBy: adminId
    }
  ];

  await LeavePolicy.insertMany(defaults);
};

/**
 * Helper: Calculate employee balances directly from ledger
 * PART A ITEM 4: Clearly separate Accrued, Consumed, Reserved/Pending, and Available
 */
const calculateLedgerBalances = async (employeeId, year = new Date().getFullYear()) => {
  const policies = await LeavePolicy.find().sort('name');

  const balances = await Promise.all(policies.map(async (policy) => {
    const transactions = await LeaveLedger.find({
      employee: employeeId,
      leavePolicy: policy._id,
      year
    });

    let accrued = 0;
    let carryForward = 0;
    let consumed = 0;
    let reversed = 0;

    transactions.forEach(t => {
      if (['initial_entitlement', 'monthly_accrual', 'annual_accrual'].includes(t.transactionType)) {
        accrued += t.amount;
      } else if (t.transactionType === 'carry_forward') {
        carryForward += t.amount;
        accrued += t.amount;
      } else if (t.transactionType === 'manual_adjustment') {
        accrued += t.amount;
      } else if (t.transactionType === 'leave_consumption') {
        consumed += Math.abs(t.amount);
      } else if (t.transactionType === 'leave_reversal') {
        reversed += Math.abs(t.amount);
      }
    });

    const netConsumed = Math.max(0, consumed - reversed);

    // Pending applications in approval pipeline (Reserved/Pending)
    const pendingLeaves = await Leave.find({
      employee: employeeId,
      leavePolicy: policy._id,
      status: { $in: ['Pending', 'Info_Requested'] },
      startDate: {
        $gte: new Date(year, 0, 1),
        $lte: new Date(year, 11, 31, 23, 59, 59)
      }
    });

    const reservedPending = pendingLeaves.reduce((acc, l) => acc + (l.days || 0), 0);
    const calculatedAvailable = policy.isPaid
      ? Number((accrued - netConsumed - reservedPending).toFixed(2))
      : policy.annualEntitlement;
    const available = policy.allowNegativeBalance
      ? calculatedAvailable
      : Math.max(0, calculatedAvailable);

    return {
      policyId: policy._id,
      name: policy.name,
      code: policy.code,
      description: policy.description,
      isPaid: policy.isPaid,
      active: policy.active,
      annualEntitlement: policy.annualEntitlement,
      totalEntitlement: policy.annualEntitlement,
      accrualFrequency: policy.accrualFrequency,
      maxConsecutiveDays: policy.maxConsecutiveDays,
      carryForwardLimit: policy.carryForwardLimit,
      allowPastCancellation: policy.allowPastCancellation,
      allowHalfDay: policy.allowHalfDay !== false,
      allowNegativeBalance: !!policy.allowNegativeBalance,
      maxNegativeBalance: policy.maxNegativeBalance || 0,
      accrued: Number(accrued.toFixed(2)),
      accruedBalance: Number(accrued.toFixed(2)),
      credited: Number(accrued.toFixed(2)),
      carryForward: Number(carryForward.toFixed(2)),
      consumed: Number(netConsumed.toFixed(2)),
      consumedLeave: Number(netConsumed.toFixed(2)),
      reservedPending: Number(reservedPending.toFixed(2)),
      pendingReservations: Number(reservedPending.toFixed(2)),
      available: Number(available.toFixed(2)),
      availableBalance: Number(available.toFixed(2))
    };
  }));

  return balances;
};

/**
 * ── POLICIES ──
 * GET /api/leaves/policies
 */
exports.getLeavePolicies = async (req, res) => {
  try {
    await seedDefaultPoliciesIfEmpty(req.user?._id);
    const policies = await LeavePolicy.find().sort({ active: -1, name: 1 });
    res.json({ success: true, count: policies.length, policies });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /api/leaves/policies
 * Create or update leave policy (Admin/HR only)
 */
exports.upsertLeavePolicy = async (req, res) => {
  try {
    if (!req.user.isAdmin && req.user.role !== 'HR') {
      return res.status(403).json({ success: false, message: 'Only HR or Administrators can configure leave policies.' });
    }

    const { id, name, code, active } = req.body;

    let policy;
    if (id) {
      policy = await LeavePolicy.findByIdAndUpdate(id, { ...req.body, configuredBy: req.user._id }, { new: true });
    } else {
      policy = new LeavePolicy({
        ...req.body,
        code: (code || name.slice(0, 3)).toUpperCase(),
        configuredBy: req.user._id
      });
      await policy.save();
    }

    res.json({ success: true, message: 'Leave policy saved successfully.', policy });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

/**
 * PATCH /api/leaves/policies/:id/status
 * Explicitly activate or deactivate a policy (Part A Item 1)
 */
exports.togglePolicyStatus = async (req, res) => {
  try {
    if (!req.user.isAdmin && req.user.role !== 'HR') {
      return res.status(403).json({ success: false, message: 'Only HR or Administrators can activate or deactivate leave policies.' });
    }

    const { active } = req.body;
    const policy = await LeavePolicy.findByIdAndUpdate(
      req.params.id,
      { active: Boolean(active), configuredBy: req.user._id },
      { new: true }
    );

    if (!policy) return res.status(404).json({ success: false, message: 'Policy not found.' });

    res.json({
      success: true,
      message: `Policy ${policy.name} is now ${policy.active ? 'ACTIVE' : 'INACTIVE'}.`,
      policy
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * ── HOLIDAYS ──
 * GET /api/leaves/holidays
 */
exports.getHolidays = async (req, res) => {
  try {
    await seedDefaultHolidaysIfEmpty();
    const year = parseInt(req.query.year) || new Date().getFullYear();
    const holidays = await Holiday.find({ year, active: true }).sort('date');
    res.json({ success: true, year, count: holidays.length, holidays });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /api/leaves/holidays
 * Add public holiday (Part A Item 5)
 */
exports.addHoliday = async (req, res) => {
  try {
    if (!req.user.isAdmin && req.user.role !== 'HR') {
      return res.status(403).json({ success: false, message: 'Only HR or Administrators can add holidays.' });
    }

    const { name, date, description, isMandatory } = req.body;
    if (!name || !date) {
      return res.status(400).json({ success: false, message: 'Name and date (YYYY-MM-DD) are required.' });
    }

    const year = new Date(date).getFullYear();
    const holiday = new Holiday({ name, date, year, description, isMandatory: isMandatory !== false, active: true });
    await holiday.save();

    res.status(201).json({ success: true, message: 'Public holiday added successfully.', holiday });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

/**
 * ── BALANCES & LEDGER ──
 * GET /api/leaves/balances
 */
exports.getLeaveBalances = async (req, res) => {
  try {
    const targetEmployeeId = req.query.employeeId || req.user._id;
    const isSelf = String(targetEmployeeId) === String(req.user._id);

    if (!isSelf && !isAdmin(req.user) && !isManager(req.user) && req.user.role !== 'HR') {
      return res.status(403).json({ success: false, message: 'Unauthorized to view balances for other employees.' });
    }
    if (!isSelf && isManager(req.user) && !isAdmin(req.user) && req.user.role !== 'HR') {
      const targetEmp = await Employee.findById(targetEmployeeId).select('department').lean();
      if (!targetEmp) return res.status(404).json({ success: false, message: 'Employee not found.' });
      if (targetEmp.department !== req.user.department) {
        return res.status(403).json({ success: false, message: `Forbidden: Cannot view leave balances outside ${req.user.department}.` });
      }
    }

    await seedDefaultPoliciesIfEmpty(req.user._id);
    const year = parseInt(req.query.year) || new Date().getFullYear();
    const balances = await calculateLedgerBalances(targetEmployeeId, year);

    res.json({ success: true, year, employeeId: targetEmployeeId, balances });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/leaves/transactions
 * View immutable transaction ledger
 */
exports.getLeaveTransactions = async (req, res) => {
  try {
    const targetEmployeeId = req.query.employeeId || req.user._id;
    const isSelf = String(targetEmployeeId) === String(req.user._id);

    if (!isSelf && !isAdmin(req.user) && !isManager(req.user) && req.user.role !== 'HR') {
      return res.status(403).json({ success: false, message: 'Unauthorized to view transactions.' });
    }
    if (!isSelf && isManager(req.user) && !isAdmin(req.user) && req.user.role !== 'HR') {
      const targetEmp = await Employee.findById(targetEmployeeId).select('department').lean();
      if (!targetEmp) return res.status(404).json({ success: false, message: 'Employee not found.' });
      if (targetEmp.department !== req.user.department) {
        return res.status(403).json({ success: false, message: `Forbidden: Cannot view leave transactions outside ${req.user.department}.` });
      }
    }

    const query = { employee: targetEmployeeId };
    if (req.query.policyId) query.leavePolicy = req.query.policyId;
    if (req.query.year) query.year = parseInt(req.query.year);

    const transactions = await LeaveLedger.find(query)
      .sort({ createdAt: -1 })
      .populate('leavePolicy', 'name code')
      .populate('leave', 'startDate endDate status reason');

    res.json({ success: true, count: transactions.length, transactions });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /api/leaves/accrue
 * Trigger monthly/annual accrual with strict deduplication
 */
exports.processAccruals = async (req, res) => {
  try {
    if (!req.user.isAdmin && req.user.role !== 'HR') {
      return res.status(403).json({ success: false, message: 'Only HR or Administrators can trigger accruals.' });
    }

    const { employeeId, year = new Date().getFullYear(), month = new Date().getMonth() + 1 } = req.body;
    await seedDefaultPoliciesIfEmpty(req.user._id);

    const empFilter = { isSyntheticAccount: false, isSyntheticProfile: false };
    if (employeeId) empFilter._id = employeeId;

    const employees = await Employee.find(empFilter).select('_id name email department');
    // Only accrue for ACTIVE policies
    const policies = await LeavePolicy.find({ active: true });

    let addedCount = 0;
    let skippedCount = 0;

    for (const emp of employees) {
      for (const pol of policies) {
        if (pol.accrualFrequency === 'none') continue;

        let amount = 0;
        let transType = 'monthly_accrual';
        let dedupKey = '';

        if (pol.accrualFrequency === 'monthly') {
          amount = Number((pol.annualEntitlement / 12).toFixed(2));
          transType = 'monthly_accrual';
          dedupKey = `${emp._id}_${pol._id}_accrual_${year}_${month}`;
        } else if (pol.accrualFrequency === 'annual') {
          amount = pol.annualEntitlement;
          transType = 'annual_accrual';
          dedupKey = `${emp._id}_${pol._id}_annual_${year}`;
        }

        if (amount <= 0) continue;

        const exists = await LeaveLedger.findOne({ dedupKey });
        if (exists) {
          skippedCount++;
          continue;
        }

        const ledger = new LeaveLedger({
          employee: emp._id,
          leavePolicy: pol._id,
          leaveType: pol.name,
          year,
          transactionType: transType,
          amount,
          reason: `${transType === 'monthly_accrual' ? `Monthly accrual (${month}/${year})` : `Annual entitlement (${year})`} for ${pol.name}`,
          dedupKey,
          performedBy: req.user._id,
          performedByName: req.user.name
        });

        await ledger.save();
        addedCount++;
      }
    }

    res.json({
      success: true,
      message: `Accrual processing completed. Added ${addedCount} transactions (${skippedCount} skipped as already accrued).`,
      addedCount,
      skippedCount
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /api/leaves/adjust-balance
 * Manual HR balance adjustment
 */
exports.adjustBalance = async (req, res) => {
  try {
    if (!req.user.isAdmin && req.user.role !== 'HR') {
      return res.status(403).json({ success: false, message: 'Only HR or Administrators can manually adjust leave balances.' });
    }

    const { employeeId, leavePolicyId, amount, reason } = req.body;

    if (!employeeId || !leavePolicyId || amount === undefined || !reason) {
      return res.status(400).json({ success: false, message: 'employeeId, leavePolicyId, amount, and reason are required.' });
    }

    const policy = await LeavePolicy.findById(leavePolicyId);
    if (!policy) return res.status(404).json({ success: false, message: 'Policy not found.' });

    const year = parseInt(req.body.year) || new Date().getFullYear();

    const ledger = new LeaveLedger({
      employee: employeeId,
      leavePolicy: policy._id,
      leaveType: policy.name,
      year,
      transactionType: 'manual_adjustment',
      amount: Number(amount),
      reason: `Manual HR Adjustment: ${reason.trim()}`,
      performedBy: req.user._id,
      performedByName: req.user.name
    });

    await ledger.save();

    res.json({ success: true, message: 'Balance adjusted successfully.', ledger });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * ── LEAVE APPLICATIONS ──
 * POST /api/leaves/apply
 */
exports.applyLeave = async (req, res) => {
  try {
    const employeeId = req.user._id;
    const { leavePolicyId, startDate, endDate, reason, attachmentUrl, attachmentName, isHalfDay, halfDayType } = req.body;

    if (!leavePolicyId || !startDate || !endDate || !reason?.trim()) {
      return res.status(400).json({ success: false, message: 'Leave policy, start date, end date, and reason are required.' });
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (start > end) {
      return res.status(400).json({ success: false, message: 'Start date cannot be after end date.' });
    }

    // 1. Resolve policy
    const policy = await LeavePolicy.findById(leavePolicyId);
    if (!policy) {
      return res.status(404).json({ success: false, message: 'Leave policy not found.' });
    }
    if (!policy.active) {
      return res.status(400).json({ success: false, message: `The '${policy.name}' policy is currently inactive. An administrator must activate it before applications can be submitted.` });
    }

    // Half-day validation
    if (isHalfDay) {
      const sDay = start.toISOString().split('T')[0];
      const eDay = end.toISOString().split('T')[0];
      if (sDay !== eDay) {
        return res.status(400).json({ success: false, message: 'Half-day leave can only be requested for a single calendar date.' });
      }
      if (policy.allowHalfDay === false) {
        return res.status(400).json({ success: false, message: `Half-day leaves are not permitted under the '${policy.name}' policy.` });
      }
    }

    // 2. Calculate working days excluding scheduled off-days AND public holidays (Phase 5 Hardening)
    const { totalDays, yearBreakdown } = await calculateWorkingDays(start, end, employeeId, !!isHalfDay);

    if (totalDays <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Selected date range contains no scheduled working days or consists entirely of public holidays.'
      });
    }

    // 3. Max consecutive days validation
    if (policy.maxConsecutiveDays && totalDays > policy.maxConsecutiveDays) {
      return res.status(400).json({
        success: false,
        message: `Maximum consecutive leave allowed for ${policy.name} is ${policy.maxConsecutiveDays} days. Requested: ${totalDays} days.`
      });
    }

    // 4. Overlapping request check
    const overlapping = await Leave.findOne({
      employee: employeeId,
      status: { $in: ['Pending', 'Approved', 'Info_Requested'] },
      startDate: { $lte: end },
      endDate: { $gte: start }
    });

    if (overlapping) {
      return res.status(400).json({
        success: false,
        message: `Overlapping ${overlapping.status.toLowerCase()} leave request already exists (${overlapping.startDate.toISOString().split('T')[0]} to ${overlapping.endDate.toISOString().split('T')[0]}).`
      });
    }

    // 5. Balance check against persistent ledger (including multi-year split)
    if (policy.isPaid) {
      for (const [yr, yrDays] of Object.entries(yearBreakdown)) {
        const balances = await calculateLedgerBalances(employeeId, parseInt(yr));
        const policyBal = balances.find(b => String(b.policyId) === String(policy._id));

        if (policyBal) {
          const avail = policyBal.available;
          const deficit = avail - yrDays;
          if (deficit < 0) {
            if (!policy.allowNegativeBalance || deficit < -(policy.maxNegativeBalance || 0)) {
              return res.status(400).json({
                success: false,
                message: `Insufficient leave balance for ${policy.name} in ${yr}. Available: ${avail} days, Requested: ${yrDays} days.`
              });
            }
          }
        }
      }
    }

    const crossYearSplit = Object.entries(yearBreakdown).map(([y, d]) => ({ year: Number(y), days: d }));

    // 6. Create Leave record
    const leave = new Leave({
      employee: employeeId,
      employeeName: req.user.name,
      employeeEmail: req.user.email,
      department: req.user.department || 'General',
      leavePolicy: policy._id,
      leaveType: policy.name,
      startDate: start,
      endDate: end,
      days: totalDays,
      isHalfDay: !!isHalfDay,
      halfDayType: isHalfDay ? (halfDayType || 'first_half') : null,
      crossYearSplit,
      reason: reason.trim(),
      attachmentUrl: attachmentUrl || '',
      attachmentName: attachmentName || '',
      status: 'Pending',
      approvalWorkflow: {
        requiredLevels: policy.approvalLevels?.length ? policy.approvalLevels : ['Department Manager', 'HR'],
        currentLevelIndex: 0
      }
    });

    await leave.save();

    // 7. Dispatch email asynchronously
    const startStr = start.toISOString().split('T')[0];
    const endStr = end.toISOString().split('T')[0];

    const manager = await Employee.findOne({
      department: req.user.department,
      role: 'Manager',
      isSyntheticAccount: false
    });

    const notifyEmail = manager?.email || process.env.ADMIN_EMAIL || 'admin@company.com';
    sendLeaveApplicationAlert({
      managerEmail: notifyEmail,
      managerName: manager?.name || 'Leave Approver',
      employeeName: req.user.name,
      leaveType: policy.name,
      startDate: startStr,
      endDate: endStr,
      days: totalDays,
      reason: reason.trim(),
      leaveId: leave._id
    }).catch(e => console.error('Error dispatching leave application email:', e));

    // Phase 3 Real-time Notification Log & Socket.IO Dispatch
    try {
      const notif = await NotificationLog.create({
        recipient: notifyEmail,
        employee: req.user._id,
        employeeName: req.user.name,
        department: req.user.department,
        notificationType: 'leave_application',
        emailSubject: `New Leave Application: ${req.user.name} (${policy.name})`,
        emailBodyPreview: `Requested ${totalDays} day(s) from ${startStr} to ${endStr}: ${reason.trim()}`,
        deliveryStatus: 'sent',
        sentAt: new Date()
      });
      if (req.io) {
        if (req.user.department) req.io.to(`dept_${req.user.department}`).emit('notification', notif);
        req.io.to('admin_room').emit('notification', notif);
      }
    } catch (e) {
      console.warn('Notification log notice:', e.message);
    }

    await logAuditEvent(req, {
      action: 'LEAVE_APPLY',
      targetModel: 'Leave',
      targetId: leave._id,
      description: `Applied for ${totalDays} day(s) of ${policy.name}`
    });

    res.status(201).json({
      success: true,
      message: `Leave application submitted successfully for ${totalDays} working day(s).`,
      leave
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * ── APPROVAL WORKFLOW ──
 * PATCH /api/leaves/:id/approve
 * Part A Items 2, 3 & 6:
 * - Atomic approval & consumption
 * - Prevent duplicate/concurrent approvals
 * - Prevent self-approval
 * - Prevent negative balances
 */
exports.approveLeave = async (req, res) => {
  try {
    const { comments } = req.body;
    const leaveId = req.params.id;

    // Fetch existing leave to inspect ownership and role
    const leave = await Leave.findById(leaveId).populate('leavePolicy');
    if (!leave) return res.status(404).json({ success: false, message: 'Leave record not found.' });

    // PART A ITEM 6: Prevent self-approval strictly!
    if (String(leave.employee) === String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Self-approval is strictly prohibited. An administrator or designated supervisor must review your leave request.'
      });
    }

    // Role verification
    const mgr = isManager(req.user);
    const adm = isAdmin(req.user);
    const userRole = adm ? 'Administrator' : req.user.role === 'HR' ? 'HR' : mgr ? 'Department Manager' : null;
    if (!userRole) {
      return res.status(403).json({ success: false, message: 'Unauthorized. Only managers, HR, and administrators can approve leave.' });
    }

    // Manager department restriction: prevent reviewing unrelated employees
    if (mgr && !adm && req.user.role !== 'HR') {
      if (req.user.department && leave.department && req.user.department !== leave.department) {
        return res.status(403).json({
          success: false,
          message: `Unauthorized. Department Managers can only review leave applications within their assigned department (${req.user.department}). Employee is in ${leave.department}.`
        });
      }
    }

    if (['Approved', 'Rejected', 'Cancelled'].includes(leave.status)) {
      return res.status(400).json({ success: false, message: `Leave request is already ${leave.status.toLowerCase()}.` });
    }

    const requiredLevels = leave.approvalWorkflow?.requiredLevels?.length
      ? leave.approvalWorkflow.requiredLevels
      : ['Department Manager', 'HR'];
    const curIdx = leave.approvalWorkflow?.currentLevelIndex || 0;
    const expectedLevel = requiredLevels[curIdx];

    if (!adm) {
      if (expectedLevel === 'HR' && req.user.role !== 'HR') {
        return res.status(403).json({ success: false, message: 'Unauthorized. Current approval tier requires HR review.' });
      }
      if ((expectedLevel === 'Department Manager' || expectedLevel === 'Reporting Manager') && !mgr) {
        return res.status(403).json({ success: false, message: 'Unauthorized. Current approval tier requires Manager review.' });
      }
    }

    const isFinalApproval = curIdx >= requiredLevels.length - 1 || adm;

    // PART A ITEM 3: Prevent duplicate/concurrent approvals using atomic conditional update
    const updatePayload = {
      $push: {
        approvalHistory: {
          level: userRole,
          approver: req.user._id,
          approverName: req.user.name,
          approverRole: userRole,
          action: 'Approved',
          comments: comments || 'Approved',
          timestamp: new Date()
        }
      }
    };

    if (isFinalApproval) {
      updatePayload.$set = {
        status: 'Approved',
        reviewedBy: req.user.name,
        reviewedAt: new Date(),
        comments: comments || 'Approved'
      };
    } else {
      updatePayload.$inc = { 'approvalWorkflow.currentLevelIndex': 1 };
    }

    const updatedLeave = await Leave.findOneAndUpdate(
      {
        _id: leaveId,
        status: { $in: ['Pending', 'Info_Requested'] },
        consumptionTransaction: { $exists: false }
      },
      updatePayload,
      { new: true }
    );

    if (!updatedLeave) {
      return res.status(409).json({
        success: false,
        message: 'Leave request has already been processed or status is no longer pending.'
      });
    }

    if (isFinalApproval) {
      const splits = updatedLeave.crossYearSplit?.length
        ? updatedLeave.crossYearSplit
        : [{ year: updatedLeave.startDate.getFullYear(), days: updatedLeave.days }];

      // Balance check for all year splits before consumption
      if (updatedLeave.leavePolicy?.isPaid) {
        for (const split of splits) {
          const balances = await calculateLedgerBalances(updatedLeave.employee, split.year);
          const policyBal = balances.find(b => String(b.policyId) === String(updatedLeave.leavePolicy?._id || updatedLeave.leavePolicy));
          if (policyBal && policyBal.available < split.days && !updatedLeave.leavePolicy?.allowNegativeBalance) {
            updatedLeave.status = 'Info_Requested';
            updatedLeave.comments = `Approval held: Insufficient leave balance in ${split.year} (Available: ${policyBal.available}d, Requested: ${split.days}d).`;
            await updatedLeave.save();

            return res.status(400).json({
              success: false,
              message: `Approval failed: Insufficient balance for ${policyBal.name} in ${split.year}. Available: ${policyBal.available} days, Requested: ${split.days} days.`
            });
          }
        }
      }

      // Atomic ledger consumption (Part A Item 2 & 3)
      await withTransaction(async (session) => {
        const startStr = updatedLeave.startDate.toISOString().split('T')[0];
        const endStr = updatedLeave.endDate.toISOString().split('T')[0];
        let firstLedgerId = null;

        for (const split of splits) {
          const ledger = new LeaveLedger({
            employee: updatedLeave.employee,
            leavePolicy: updatedLeave.leavePolicy?._id || updatedLeave.leavePolicy,
            leaveType: updatedLeave.leaveType,
            year: split.year,
            transactionType: 'leave_consumption',
            amount: -split.days,
            leave: updatedLeave._id,
            reason: `Approved Leave #${updatedLeave._id} (${startStr} to ${endStr}, ${split.days}d in ${split.year})`,
            performedBy: req.user._id,
            performedByName: req.user.name
          });

          if (session) {
            await ledger.save({ session });
          } else {
            await ledger.save();
          }
          if (!firstLedgerId) firstLedgerId = ledger._id;
        }

        updatedLeave.consumptionTransaction = firstLedgerId;
        if (session) {
          await updatedLeave.save({ session });
        } else {
          await updatedLeave.save();
        }
      });
    }

    // Dispatch status email
    if (updatedLeave.employeeEmail) {
      sendLeaveStatusNotification({
        employeeEmail: updatedLeave.employeeEmail,
        employeeName: updatedLeave.employeeName,
        leaveType: updatedLeave.leaveType,
        startDate: updatedLeave.startDate.toISOString().split('T')[0],
        endDate: updatedLeave.endDate.toISOString().split('T')[0],
        days: updatedLeave.days,
        status: updatedLeave.status,
        comments: comments || 'Approved',
        reviewerName: req.user.name
      }).catch(e => console.error('Error dispatching leave approval email:', e));
    }

    // Phase 3 Real-time Notification Log & Socket.IO Dispatch
    try {
      const notif = await NotificationLog.create({
        recipient: updatedLeave.employeeEmail || 'employee@company.com',
        employee: updatedLeave.employee,
        employeeName: updatedLeave.employeeName || 'Staff Member',
        department: updatedLeave.department || req.user.department,
        notificationType: 'leave_status_update',
        emailSubject: `Leave Request Approved: ${updatedLeave.leaveType || 'Leave'}`,
        emailBodyPreview: `Your leave request for ${updatedLeave.days || updatedLeave.totalDays} day(s) was approved by ${req.user.name}.`,
        deliveryStatus: 'sent',
        sentAt: new Date()
      });
      if (req.io) {
        req.io.to(`user_${updatedLeave.employee}`).emit('notification', notif);
      }
    } catch (e) {
      console.warn('Notification log notice:', e.message);
    }

    await logAuditEvent(req, {
      action: 'LEAVE_APPROVE',
      targetModel: 'Leave',
      targetId: updatedLeave._id,
      description: `Approved leave application for ${updatedLeave.employeeName || 'Employee'}`
    });

    res.json({
      success: true,
      message: isFinalApproval ? 'Leave fully approved and balance deducted.' : 'Leave approved and moved to next approval tier.',
      leave: updatedLeave
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * PATCH /api/leaves/:id/reject
 */
exports.rejectLeave = async (req, res) => {
  try {
    const { comments } = req.body;
    const leave = await Leave.findById(req.params.id);

    if (!leave) return res.status(404).json({ success: false, message: 'Leave record not found.' });

    // PART A ITEM 6: Prevent self-rejection/approval bypass
    if (String(leave.employee) === String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Self-review is prohibited.' });
    }

    const mgr = isManager(req.user);
    const adm = isAdmin(req.user);

    // Role check
    if (!adm && !mgr && req.user.role !== 'HR') {
      return res.status(403).json({ success: false, message: 'Unauthorized to reject leaves.' });
    }

    // Manager department restriction
    if (mgr && !adm && req.user.role !== 'HR') {
      if (req.user.department && leave.department && req.user.department !== leave.department) {
        return res.status(403).json({
          success: false,
          message: `Unauthorized. Department Managers can only review leave applications within their assigned department (${req.user.department}). Employee is in ${leave.department}.`
        });
      }
    }

    if (!['Pending', 'Info_Requested'].includes(leave.status)) {
      return res.status(400).json({ success: false, message: `Cannot reject leave with status '${leave.status}'.` });
    }

    leave.status = 'Rejected';
    leave.reviewedBy = req.user.name;
    leave.reviewedAt = new Date();
    leave.comments = comments || 'Rejected by management';

    leave.approvalHistory.push({
      level: req.user.isAdmin ? 'Administrator' : req.user.role === 'HR' ? 'HR' : 'Department Manager',
      approver: req.user._id,
      approverName: req.user.name,
      approverRole: req.user.role,
      action: 'Rejected',
      comments: comments || 'Rejected by management',
      timestamp: new Date()
    });

    await leave.save();

    if (leave.employeeEmail) {
      sendLeaveStatusNotification({
        employeeEmail: leave.employeeEmail,
        employeeName: leave.employeeName,
        leaveType: leave.leaveType,
        startDate: leave.startDate.toISOString().split('T')[0],
        endDate: leave.endDate.toISOString().split('T')[0],
        days: leave.days,
        status: 'Rejected',
        comments: comments || 'Rejected by management',
        reviewerName: req.user.name,
        leaveId: leave._id
      }).catch(e => console.error('Error dispatching rejection email:', e));
    }

    // Phase 3 Real-time Notification Log & Socket.IO Dispatch
    try {
      const notif = await NotificationLog.create({
        recipient: leave.employeeEmail || 'employee@company.com',
        employee: leave.employee,
        employeeName: leave.employeeName || 'Staff Member',
        department: leave.department || req.user.department,
        notificationType: 'leave_status_update',
        emailSubject: `Leave Request Rejected: ${leave.leaveType || 'Leave'}`,
        emailBodyPreview: `Your leave request for ${leave.days || leave.totalDays} day(s) was rejected by ${req.user.name}. Reason: ${comments || 'No comment provided'}`,
        deliveryStatus: 'sent',
        sentAt: new Date()
      });
      if (req.io) {
        req.io.to(`user_${leave.employee}`).emit('notification', notif);
      }
    } catch (e) {
      console.warn('Notification log notice:', e.message);
    }

    await logAuditEvent(req, {
      action: 'LEAVE_REJECT',
      targetModel: 'Leave',
      targetId: leave._id,
      description: `Rejected leave application for ${leave.employeeName || 'Employee'}`
    });

    res.json({ success: true, message: 'Leave request rejected.', leave });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * PATCH /api/leaves/:id/request-info
 */
exports.requestInfoLeave = async (req, res) => {
  try {
    const { comments } = req.body;
    const leave = await Leave.findById(req.params.id);

    if (!leave) return res.status(404).json({ success: false, message: 'Leave record not found.' });

    if (String(leave.employee) === String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Self-review is prohibited.' });
    }

    const mgr = isManager(req.user);
    const adm = isAdmin(req.user);

    // Role check
    if (!adm && !mgr && req.user.role !== 'HR') {
      return res.status(403).json({ success: false, message: 'Unauthorized to review leaves.' });
    }

    // Manager department restriction
    if (mgr && !adm && req.user.role !== 'HR') {
      if (req.user.department && leave.department && req.user.department !== leave.department) {
        return res.status(403).json({
          success: false,
          message: `Unauthorized. Department Managers can only review leave applications within their assigned department (${req.user.department}). Employee is in ${leave.department}.`
        });
      }
    }

    if (leave.status !== 'Pending') {
      return res.status(400).json({ success: false, message: 'Can only request info on pending leaves.' });
    }

    leave.status = 'Info_Requested';
    leave.comments = comments || 'Additional information or documentation requested.';

    leave.approvalHistory.push({
      level: req.user.isAdmin ? 'Administrator' : req.user.role === 'HR' ? 'HR' : 'Department Manager',
      approver: req.user._id,
      approverName: req.user.name,
      approverRole: req.user.role,
      action: 'Info_Requested',
      comments: comments || 'Additional details requested',
      timestamp: new Date()
    });

    await leave.save();

    if (leave.employeeEmail) {
      sendLeaveStatusNotification({
        employeeEmail: leave.employeeEmail,
        employeeName: leave.employeeName,
        leaveType: leave.leaveType,
        startDate: leave.startDate.toISOString().split('T')[0],
        endDate: leave.endDate.toISOString().split('T')[0],
        days: leave.days,
        status: 'Info_Requested',
        comments: comments || 'Additional details requested',
        reviewerName: req.user.name,
        leaveId: leave._id
      }).catch(e => console.error('Error dispatching info requested email:', e));
    }

    res.json({ success: true, message: 'Information requested from employee.', leave });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /api/leaves/:id/cancel
 * Part A Item 8: Safe cancellation rules based on configured policies
 */
exports.cancelLeave = async (req, res) => {
  try {
    const leave = await Leave.findById(req.params.id).populate('leavePolicy');
    if (!leave) return res.status(404).json({ success: false, message: 'Leave record not found.' });

    const isOwner = String(leave.employee) === String(req.user._id);
    const isAuthorized = isOwner || req.user.isAdmin || req.user.role === 'Manager' || req.user.role === 'HR';

    if (!isAuthorized) {
      return res.status(403).json({ success: false, message: 'Unauthorized to cancel this leave.' });
    }

    // Manager department restriction
    if (!isOwner && req.user.role === 'Manager' && !req.user.isAdmin && req.user.role !== 'HR') {
      if (req.user.department && leave.department && req.user.department !== leave.department) {
        return res.status(403).json({
          success: false,
          message: 'Unauthorized. Department Managers can only cancel leave applications within their assigned department.'
        });
      }
    }

    if (leave.status === 'Cancelled' || leave.status === 'Rejected') {
      return res.status(400).json({ success: false, message: `Leave is already ${leave.status.toLowerCase()}.` });
    }

    const policy = leave.leavePolicy;
    const now = new Date();

    // Check cancellation permissions on policy
    if (policy && policy.allowCancellation === false && !req.user.isAdmin) {
      return res.status(400).json({ success: false, message: `Cancellation is disabled for ${policy.name} under current company policy.` });
    }

    // Check past leave cancellation rule
    if (leave.status === 'Approved' && leave.startDate < now) {
      if (policy && !policy.allowPastCancellation && !req.user.isAdmin) {
        return res.status(400).json({
          success: false,
          message: 'Past leaves cannot be cancelled once the leave date has commenced. Contact HR for manual adjustment.'
        });
      }
    }

    const wasApproved = leave.status === 'Approved';
    leave.status = 'Cancelled';
    leave.cancelledAt = new Date();
    leave.cancellationReason = req.body.reason || 'Leave cancelled';

    // Atomic refund reversal (Phase 5 Hardening)
    if (wasApproved) {
      await withTransaction(async (session) => {
        const splits = leave.crossYearSplit?.length
          ? leave.crossYearSplit
          : [{ year: leave.startDate.getFullYear(), days: leave.days }];

        let firstReversalId = null;
        for (const split of splits) {
          const reversal = new LeaveLedger({
            employee: leave.employee,
            leavePolicy: leave.leavePolicy?._id || leave.leavePolicy,
            leaveType: leave.leaveType,
            year: split.year,
            transactionType: 'leave_reversal',
            amount: split.days, // positive credit refund
            leave: leave._id,
            reason: `Reversal for cancelled approved leave #${leave._id} (${split.days}d restored in ${split.year})`,
            performedBy: req.user._id,
            performedByName: req.user.name
          });

          if (session) {
            await reversal.save({ session });
          } else {
            await reversal.save();
          }
          if (!firstReversalId) firstReversalId = reversal._id;
        }

        leave.reversalTransaction = firstReversalId;
        if (session) {
          await leave.save({ session });
        } else {
          await leave.save();
        }
      });
    } else {
      await leave.save();
    }

    if (leave.employeeEmail) {
      sendLeaveStatusNotification({
        employeeEmail: leave.employeeEmail,
        employeeName: leave.employeeName,
        leaveType: leave.leaveType,
        startDate: leave.startDate.toISOString().split('T')[0],
        endDate: leave.endDate.toISOString().split('T')[0],
        days: leave.days,
        status: 'Cancelled',
        comments: req.body.reason || 'Leave cancelled',
        reviewerName: req.user.name,
        leaveId: leave._id
      }).catch(e => console.error('Error dispatching cancellation email:', e));
    }

    res.json({
      success: true,
      message: wasApproved ? `Leave cancelled and ${leave.days} day(s) refunded to balance.` : 'Leave request cancelled successfully.',
      leave
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * ── QUERIES ──
 * GET /api/leaves/my
 */
exports.getMyLeaves = async (req, res) => {
  try {
    const { status, year } = req.query;
    const filter = { employee: req.user._id };

    if (status && status !== 'all') filter.status = status;
    if (year) {
      const y = parseInt(year);
      filter.startDate = {
        $gte: new Date(y, 0, 1),
        $lte: new Date(y, 11, 31, 23, 59, 59)
      };
    }

    const leaves = await Leave.find(filter)
      .sort({ createdAt: -1 })
      .populate('leavePolicy', 'name code isPaid active');

    res.json({ success: true, count: leaves.length, leaves });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/leaves
 * Overview list with filters
 */
exports.getLeaves = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
    if (req.query.type && req.query.type !== 'all') filter.leaveType = req.query.type;
    if (req.query.employeeId) filter.employee = req.query.employeeId;

    if (req.query.startDate || req.query.endDate) {
      filter.startDate = {};
      if (req.query.startDate) filter.startDate.$gte = new Date(req.query.startDate);
      if (req.query.endDate) filter.startDate.$lte = new Date(req.query.endDate);
    }

    const adm = isAdmin(req.user) || req.user.role === 'HR';
    const mgr = isManager(req.user);

    if (!adm) {
      if (mgr) {
        if (req.query.department && req.query.department !== 'all' && req.query.department !== req.user.department) {
          return res.status(403).json({ success: false, message: `Forbidden: Managers can only view leaves in ${req.user.department}.` });
        }
        filter.department = req.user.department;
      } else {
        filter.employee = req.user._id;
      }
    } else if (req.query.department && req.query.department !== 'all') {
      filter.department = req.query.department;
    }

    if (req.query.search) {
      const q = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { employeeName: { $regex: q, $options: 'i' } },
        { employeeEmail: { $regex: q, $options: 'i' } },
        { reason: { $regex: q, $options: 'i' } }
      ];
    }

    const leaves = await Leave.find(filter)
      .sort({ createdAt: -1 })
      .populate('leavePolicy', 'name code isPaid')
      .populate('employee', 'name email department role employeeIdCode');

    res.json(leaves);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/leaves/team-calendar
 */
exports.getTeamLeaveCalendar = async (req, res) => {
  try {
    const { month, department } = req.query;
    const currentMonth = month || new Date().toISOString().slice(0, 7);

    const [yearNum, monthNum] = currentMonth.split('-').map(Number);
    const startOfMonth = new Date(Date.UTC(yearNum, monthNum - 1, 1));
    const endOfMonth = new Date(Date.UTC(yearNum, monthNum, 0, 23, 59, 59));

    const filter = {
      status: { $in: ['Approved', 'Pending'] },
      startDate: { $lte: endOfMonth },
      endDate: { $gte: startOfMonth }
    };

    const adm = isAdmin(req.user) || req.user.role === 'HR';
    const mgr = isManager(req.user);

    if (!adm) {
      if (mgr) {
        if (department && department !== 'all' && department !== req.user.department) {
          return res.status(403).json({ success: false, message: `Forbidden: Cannot access leave calendar for ${department}.` });
        }
        filter.department = req.user.department;
      } else {
        filter.department = req.user.department;
      }
    } else if (department && department !== 'all') {
      filter.department = department;
    }

    const leaves = await Leave.find(filter)
      .sort({ startDate: 1 })
      .populate('employee', 'name email department');

    res.json({ success: true, month: currentMonth, count: leaves.length, leaves });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * ── SHORT / HOURLY PERMISSION REQUESTS ──
 * POST /api/leaves/permissions
 */
exports.submitPermissionRequest = async (req, res) => {
  try {
    const { date, startTime, endTime, permissionType = 'personal', reason, attachmentName = '' } = req.body || {};
    if (!date || !startTime || !endTime || !reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'date, startTime, endTime, and reason are required.' });
    }

    const [sh, sm] = String(startTime).split(':').map(Number);
    const [eh, em] = String(endTime).split(':').map(Number);
    if (!Number.isFinite(sh) || !Number.isFinite(sm) || !Number.isFinite(eh) || !Number.isFinite(em)) {
      return res.status(400).json({ success: false, message: 'startTime and endTime must be valid HH:mm times.' });
    }
    const durationMinutes = (eh * 60 + em) - (sh * 60 + sm);
    if (durationMinutes < 15 || durationMinutes > 480) {
      return res.status(400).json({ success: false, message: 'Permission duration must be between 15 minutes and 8 hours.' });
    }

    const perm = await PermissionRequest.create({
      employee: req.user._id,
      employeeName: req.user.name,
      employeeEmail: req.user.email,
      department: req.user.department || 'General',
      date,
      startTime,
      endTime,
      durationMinutes,
      permissionType,
      reason: String(reason).trim().slice(0, 500),
      attachmentName: String(attachmentName || '').trim().slice(0, 200),
      status: 'Pending'
    });

    try {
      const notif = await NotificationLog.create({
        employee: req.user._id,
        employeeName: req.user.name,
        employeeEmail: req.user.email,
        department: req.user.department || 'General',
        recipient: req.user.email || 'manager@company.com',
        notificationType: 'permission_request',
        emailSubject: `New Permission Request: ${req.user.name} (${date}, ${startTime}-${endTime})`,
        emailBodyPreview: String(reason).trim().slice(0, 140),
        deliveryStatus: 'sent',
        sentAt: new Date()
      });
      if (req.io) {
        req.io.to(`dept_${perm.department}`).to('admin_room').emit('notification', notif);
      }
    } catch (e) { /* non-blocking */ }

    await logAuditEvent(req, {
      action: 'PERMISSION_REQUESTED',
      targetModel: 'PermissionRequest',
      targetId: perm._id,
      description: `${req.user.name} requested ${durationMinutes}m permission on ${date}`
    });

    res.status(201).json({ success: true, permission: perm });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/leaves/permissions
 */
exports.getPermissionRequests = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
    if (req.query.employeeId) filter.employee = req.query.employeeId;
    if (req.query.startDate || req.query.endDate) {
      filter.date = {};
      if (req.query.startDate) filter.date.$gte = req.query.startDate;
      if (req.query.endDate) filter.date.$lte = req.query.endDate;
    }

    const adm = isAdmin(req.user) || req.user.role === 'HR';
    const mgr = isManager(req.user);

    if (!adm) {
      if (mgr) {
        if (req.query.department && req.query.department !== 'all' && req.query.department !== req.user.department) {
          return res.status(403).json({ success: false, message: `Forbidden: Managers can only view permission requests in ${req.user.department}.` });
        }
        filter.department = req.user.department;
      } else {
        filter.employee = req.user._id;
      }
    } else if (req.query.department && req.query.department !== 'all') {
      filter.department = req.query.department;
    }

    const permissions = await PermissionRequest.find(filter)
      .populate('employee', 'name email role department employeeIdCode')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    res.json({ success: true, count: permissions.length, permissions });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * PATCH /api/leaves/permissions/:id/review
 */
exports.reviewPermissionRequest = async (req, res) => {
  try {
    const adm = isAdmin(req.user) || req.user.role === 'HR';
    const mgr = isManager(req.user);
    if (!adm && !mgr) {
      return res.status(403).json({ success: false, message: 'Forbidden: Manager, HR, or Admin required to review permission requests.' });
    }

    const { decision, comments = '' } = req.body || {};
    if (!['Approved', 'Rejected'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'decision must be "Approved" or "Rejected".' });
    }
    if (decision === 'Rejected' && (!comments || !String(comments).trim())) {
      return res.status(400).json({ success: false, message: 'Rejection reason is required.' });
    }

    const existing = await PermissionRequest.findById(req.params.id);
    if (!existing) return res.status(404).json({ success: false, message: 'Permission request not found.' });

    if (String(existing.employee) === String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Self-approval of permission requests is prohibited.' });
    }
    if (!adm && mgr && existing.department !== req.user.department) {
      return res.status(403).json({ success: false, message: `Forbidden: Cannot review permission requests outside ${req.user.department}.` });
    }
    if (existing.status !== 'Pending') {
      return res.status(409).json({ success: false, message: `Permission request has already been ${existing.status.toLowerCase()}.` });
    }

    const updated = await PermissionRequest.findOneAndUpdate(
      { _id: req.params.id, status: 'Pending' },
      {
        $set: {
          status: decision,
          reviewedBy: req.user._id,
          reviewedByName: req.user.name,
          reviewedAt: new Date(),
          decisionComments: String(comments || '').trim().slice(0, 500)
        }
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({ success: false, message: 'Permission request already processed.' });
    }

    try {
      const notif = await NotificationLog.create({
        employee: updated.employee,
        employeeName: updated.employeeName,
        employeeEmail: updated.employeeEmail,
        department: updated.department,
        recipient: updated.employeeEmail || 'employee@company.com',
        notificationType: 'permission_status_update',
        emailSubject: `Permission Request ${decision}: ${updated.date} (${updated.startTime}-${updated.endTime})`,
        emailBodyPreview: updated.decisionComments || `${decision} by ${req.user.name}`,
        deliveryStatus: 'sent',
        sentAt: new Date()
      });
      if (req.io) {
        req.io.to(`user_${updated.employee}`).emit('notification', notif);
      }
    } catch (e) { /* non-blocking */ }

    await logAuditEvent(req, {
      action: `PERMISSION_${decision.toUpperCase()}`,
      targetModel: 'PermissionRequest',
      targetId: updated._id,
      description: `${req.user.name} ${decision.toLowerCase()} permission request for ${updated.employeeName}`
    });

    res.json({ success: true, permission: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * DELETE /api/leaves/:id
 */
exports.deleteLeave = async (req, res) => {
  try {
    if (!req.user.isAdmin) {
      return res.status(403).json({ success: false, message: 'Only administrators can hard-delete leave records.' });
    }

    const leave = await Leave.findByIdAndDelete(req.params.id);
    if (!leave) return res.status(404).json({ success: false, message: 'Leave record not found.' });

    res.json({ success: true, message: 'Leave record deleted successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
