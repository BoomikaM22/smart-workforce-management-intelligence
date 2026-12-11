/**
 * Idempotent seed script for past 2 months (60 days) of realistic Attendance,
 * Leave requests, and PermissionRequest records across core staff.
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const Attendance = require('../models/Attendance');
const Leave = require('../models/Leave');
const LeavePolicy = require('../models/LeavePolicy');
const PermissionRequest = require('../models/PermissionRequest');
const { assertSafeSeedDb } = require('./assertSafeSeedDb');

function formatYMD(d) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDate(baseYmd, deltaDays) {
  const [y, m, d] = baseYmd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays));
}

function makeUtcTime(ymd, hour, minute) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hour, minute, 0));
}

(async () => {
  try {
    const safeUri = assertSafeSeedDb(process.env.MONGO_URI);
    await mongoose.connect(safeUri);

    const staffEmails = [
      'sarah@company.com',
      'john@company.com',
      'mboomika205@gmail.com',
      'eng.mgr@company.com',
      'alex@company.com',
      'sales.mgr@company.com',
      'admin@company.com'
    ];

    const staffDocs = await Employee.find({ email: { $in: staffEmails } }).lean();
    const byEmail = new Map(staffDocs.map((s) => [s.email, s]));

    const policies = await LeavePolicy.find({ active: true }).lean();
    const policyByCode = new Map(policies.map((p) => [p.code, p]));
    const defaultPolicy = policies[0] || null;

    const engMgr = byEmail.get('eng.mgr@company.com');
    const salesMgr = byEmail.get('sales.mgr@company.com');
    const adminUser = byEmail.get('admin@company.com');

    const todayStr = formatYMD(new Date());

    // 1. Seed Leaves across past 2 months + current week + near future
    const leaveSeeds = [
      // Engineering (Sarah, John, Boomika, Lisa)
      { email: 'sarah@company.com', code: 'AL', offsetStart: -52, days: 2, status: 'Approved', reason: 'Family travel break' },
      { email: 'sarah@company.com', code: 'SL', offsetStart: -26, days: 1, status: 'Approved', reason: 'Migraine rest day' },
      { email: 'sarah@company.com', code: 'CL', offsetStart: -4, days: 1, status: 'Approved', reason: 'Personal bank paperwork' },
      { email: 'sarah@company.com', code: 'AL', offsetStart: 3, days: 2, status: 'Pending', reason: 'Year-end personal trip' },

      { email: 'john@company.com', code: 'CL', offsetStart: -45, days: 1, status: 'Approved', reason: 'Home utility maintenance' },
      { email: 'john@company.com', code: 'SL', offsetStart: -19, days: 2, status: 'Approved', reason: 'Seasonal flu recovery' },
      { email: 'john@company.com', code: 'AL', offsetStart: -11, days: 1, status: 'Rejected', reason: 'Sprint release freeze conflict' },
      { email: 'john@company.com', code: 'CL', offsetStart: -2, days: 1, status: 'Pending', reason: 'Vehicle service appointment' },

      { email: 'mboomika205@gmail.com', code: 'AL', offsetStart: -38, days: 2, status: 'Approved', reason: 'Out-of-town family event' },
      { email: 'mboomika205@gmail.com', code: 'SL', offsetStart: -14, days: 1, status: 'Approved', reason: 'Dental surgery recovery' },
      { email: 'mboomika205@gmail.com', code: 'UL', offsetStart: -5, days: 1, status: 'Rejected', reason: 'Sprint QA coverage needed' },
      { email: 'mboomika205@gmail.com', code: 'CL', offsetStart: 2, days: 1, status: 'Pending', reason: 'Passport renewal slot' },

      { email: 'eng.mgr@company.com', code: 'AL', offsetStart: -31, days: 1, status: 'Approved', reason: 'Executive offsite travel' },
      { email: 'eng.mgr@company.com', code: 'CL', offsetStart: -6, days: 1, status: 'Approved', reason: 'Parent-teacher conference' },

      // Sales
      { email: 'sales.mgr@company.com', code: 'AL', offsetStart: -40, days: 2, status: 'Approved', reason: 'Regional client summit' },
      { email: 'sales.mgr@company.com', code: 'CL', offsetStart: -16, days: 1, status: 'Approved', reason: 'Personal errand' },
      { email: 'sales.mgr@company.com', code: 'SL', offsetStart: -3, days: 1, status: 'Pending', reason: 'Medical checkup' },
      { email: 'sales.mgr@company.com', code: 'UL', offsetStart: -22, days: 1, status: 'Rejected', reason: 'Quarter close week' },

      // Design
      { email: 'alex@company.com', code: 'AL', offsetStart: -48, days: 2, status: 'Approved', reason: 'Design conference trip' },
      { email: 'alex@company.com', code: 'SL', offsetStart: -9, days: 1, status: 'Approved', reason: 'Fever recovery' },
      { email: 'alex@company.com', code: 'CL', offsetStart: 1, days: 1, status: 'Pending', reason: 'Studio relocation move' },

      // Management
      { email: 'admin@company.com', code: 'AL', offsetStart: -35, days: 1, status: 'Approved', reason: 'Annual personal leave' },
      { email: 'admin@company.com', code: 'CL', offsetStart: -12, days: 1, status: 'Approved', reason: 'Legal documentation' },
      { email: 'admin@company.com', code: 'SL', offsetStart: -1, days: 1, status: 'Pending', reason: 'Routine clinic visit' }
    ];

    let leavesCreated = 0;
    const approvedLeaveDaysByEmp = new Map();

    for (const item of leaveSeeds) {
      const emp = byEmail.get(item.email);
      if (!emp) continue;
      const pol = policyByCode.get(item.code) || defaultPolicy;
      const startDate = shiftDate(todayStr, item.offsetStart);
      const endDate = shiftDate(todayStr, item.offsetStart + Math.max(0, item.days - 1));

      if (item.status === 'Approved') {
        if (!approvedLeaveDaysByEmp.has(String(emp._id))) {
          approvedLeaveDaysByEmp.set(String(emp._id), new Set());
        }
        for (let k = 0; k < item.days; k++) {
          approvedLeaveDaysByEmp.get(String(emp._id)).add(formatYMD(shiftDate(todayStr, item.offsetStart + k)));
        }
      }

      const exists = await Leave.findOne({
        employee: emp._id,
        startDate,
        endDate,
        leaveType: pol ? pol.name : 'Annual Leave'
      }).lean();
      if (exists) continue;

      const reviewer = emp.department === 'Engineering' ? engMgr : emp.department === 'Sales' ? salesMgr : adminUser;

      await Leave.create({
        employee: emp._id,
        employeeName: emp.name,
        employeeEmail: emp.email,
        department: emp.department,
        leavePolicy: pol ? pol._id : undefined,
        leaveType: pol ? pol.name : 'Annual Leave',
        startDate,
        endDate,
        days: item.days,
        reason: item.reason,
        status: item.status,
        reviewedBy: item.status !== 'Pending' ? (reviewer?.name || 'System Admin') : undefined,
        reviewedAt: item.status !== 'Pending' ? startDate : undefined,
        comments: item.status === 'Approved' ? 'Approved per department schedule' : item.status === 'Rejected' ? 'Reschedule after sprint milestone' : undefined
      });
      leavesCreated++;
    }

    // 2. Seed Permission Requests across past 2 months + current week
    const permissionSeeds = [
      { email: 'sarah@company.com', offset: -54, start: '16:00', end: '17:30', dur: 90, type: 'early_leave', status: 'Approved', reason: 'Evening dentist appointment' },
      { email: 'sarah@company.com', offset: -33, start: '09:30', end: '11:00', dur: 90, type: 'late_arrival', status: 'Approved', reason: 'Utility meter inspection' },
      { email: 'sarah@company.com', offset: -17, start: '13:30', end: '15:00', dur: 90, type: 'official_errand', status: 'Approved', reason: 'Client hardware pickup' },
      { email: 'sarah@company.com', offset: -3, start: '15:30', end: '17:00', dur: 90, type: 'early_leave', status: 'Pending', reason: 'Family clinic follow-up' },

      { email: 'john@company.com', offset: -49, start: '09:15', end: '10:30', dur: 75, type: 'late_arrival', status: 'Approved', reason: 'Metro rail delay' },
      { email: 'john@company.com', offset: -28, start: '14:00', end: '15:00', dur: 60, type: 'mid_day_break', status: 'Rejected', reason: 'Overlapped with deployment window' },
      { email: 'john@company.com', offset: -12, start: '16:30', end: '18:00', dur: 90, type: 'early_leave', status: 'Approved', reason: 'Bank KYC verification' },
      { email: 'john@company.com', offset: -1, start: '10:00', end: '11:15', dur: 75, type: 'personal', status: 'Pending', reason: 'Document notarization' },

      { email: 'mboomika205@gmail.com', offset: -41, start: '15:00', end: '16:30', dur: 90, type: 'early_leave', status: 'Approved', reason: 'Optical clinic visit' },
      { email: 'mboomika205@gmail.com', offset: -23, start: '09:30', end: '10:45', dur: 75, type: 'late_arrival', status: 'Approved', reason: 'Courier delivery wait' },
      { email: 'mboomika205@gmail.com', offset: -8, start: '13:00', end: '14:15', dur: 75, type: 'mid_day_break', status: 'Rejected', reason: 'Design sync scheduled at 13:30' },
      { email: 'mboomika205@gmail.com', offset: 0, start: '16:00', end: '17:30', dur: 90, type: 'early_leave', status: 'Pending', reason: 'Evening pharmacy pickup' },

      { email: 'eng.mgr@company.com', offset: -20, start: '11:00', end: '12:30', dur: 90, type: 'official_errand', status: 'Approved', reason: 'Partner technical briefing' },
      { email: 'eng.mgr@company.com', offset: -5, start: '16:30', end: '17:45', dur: 75, type: 'early_leave', status: 'Approved', reason: 'School pickup' },

      { email: 'sales.mgr@company.com', offset: -44, start: '14:30', end: '16:00', dur: 90, type: 'official_errand', status: 'Approved', reason: 'Enterprise client lunch' },
      { email: 'sales.mgr@company.com', offset: -21, start: '09:30', end: '10:30', dur: 60, type: 'late_arrival', status: 'Approved', reason: 'Morning prospect call' },
      { email: 'sales.mgr@company.com', offset: -4, start: '15:00', end: '16:30', dur: 90, type: 'personal', status: 'Pending', reason: 'Personal bank visit' },
      { email: 'sales.mgr@company.com', offset: -10, start: '12:00', end: '13:30', dur: 90, type: 'mid_day_break', status: 'Rejected', reason: 'Pipeline review conflict' },

      { email: 'alex@company.com', offset: -36, start: '16:00', end: '17:30', dur: 90, type: 'early_leave', status: 'Approved', reason: 'Ergonomic equipment pickup' },
      { email: 'alex@company.com', offset: -2, start: '09:30', end: '10:45', dur: 75, type: 'late_arrival', status: 'Pending', reason: 'Internet technician visit' },

      { email: 'admin@company.com', offset: -29, start: '14:00', end: '15:30', dur: 90, type: 'official_errand', status: 'Approved', reason: 'Compliance audit filing' },
      { email: 'admin@company.com', offset: -6, start: '16:30', end: '17:30', dur: 60, type: 'personal', status: 'Pending', reason: 'Personal errand' }
    ];

    let permsCreated = 0;
    for (const p of permissionSeeds) {
      const emp = byEmail.get(p.email);
      if (!emp) continue;
      const dateStr = formatYMD(shiftDate(todayStr, p.offset));
      const exists = await PermissionRequest.findOne({
        employee: emp._id,
        date: dateStr,
        startTime: p.start,
        endTime: p.end
      }).lean();
      if (exists) continue;

      const reviewer = emp.department === 'Engineering' ? engMgr : emp.department === 'Sales' ? salesMgr : adminUser;
      await PermissionRequest.create({
        employee: emp._id,
        employeeName: emp.name,
        employeeEmail: emp.email,
        department: emp.department,
        date: dateStr,
        startTime: p.start,
        endTime: p.end,
        durationMinutes: p.dur,
        permissionType: p.type,
        reason: p.reason,
        status: p.status,
        reviewedBy: p.status !== 'Pending' ? reviewer?._id || null : null,
        reviewedByName: p.status !== 'Pending' ? (reviewer?.name || 'System Admin') : undefined,
        reviewedAt: p.status !== 'Pending' ? shiftDate(todayStr, p.offset) : null,
        decisionComments: p.status === 'Approved' ? 'Approved' : p.status === 'Rejected' ? 'Reschedule requested' : undefined
      });
      permsCreated++;
    }

    // 3. Seed 60 days (past 2 months) of weekday Attendance for core staff
    let attCreated = 0;
    for (let offset = -59; offset <= 0; offset++) {
      const dt = shiftDate(todayStr, offset);
      const dow = dt.getUTCDay();
      if (dow === 0 || dow === 6) continue; // skip weekends
      const dateStr = formatYMD(dt);

      for (let i = 0; i < staffDocs.length; i++) {
        const emp = staffDocs[i];
        const empLeaveDates = approvedLeaveDaysByEmp.get(String(emp._id));
        if (empLeaveDates && empLeaveDates.has(dateStr)) continue;

        const existing = await Attendance.findOne({ employee: emp._id, attendanceDate: dateStr }).lean();
        if (existing) continue;

        // Deterministic realistic variation using offset + employee index
        const seed = Math.abs(offset * 7 + i * 13);
        const isAbsent = offset < 0 && seed % 29 === 0;
        if (isAbsent) continue;

        const isLate = seed % 5 === 0;
        const inHour = isLate ? 9 : 8;
        const inMin = isLate ? (32 + (seed % 26)) : (48 + (seed % 12));
        const normInHour = inMin >= 60 ? inHour + 1 : inHour;
        const normInMin = inMin % 60;
        const lateMinutes = isLate ? (normInHour === 9 ? Math.max(0, normInMin - 15) : 45) : 0;

        const checkInTime = makeUtcTime(dateStr, normInHour, normInMin);
        const breakMins = 30 + (seed % 2) * 15;

        if (offset === 0) {
          // Today: active checked-in record with partial working minutes
          await Attendance.create({
            employee: emp._id,
            employeeName: emp.name,
            department: emp.department,
            attendanceDate: dateStr,
            checkInTime,
            totalBreakMinutes: 15,
            totalWorkingMinutes: 270 + (i * 15),
            lateArrivalMinutes: lateMinutes,
            status: isLate ? 'late' : 'present',
            source: 'web'
          });
        } else {
          const workMins = 450 + (seed % 65);
          const totalElapsedMins = workMins + breakMins;
          const checkOutTime = new Date(checkInTime.getTime() + totalElapsedMins * 60000);
          await Attendance.create({
            employee: emp._id,
            employeeName: emp.name,
            department: emp.department,
            attendanceDate: dateStr,
            checkInTime,
            checkOutTime,
            totalBreakMinutes: breakMins,
            totalWorkingMinutes: workMins,
            overtimeMinutes: workMins > 480 ? workMins - 480 : 0,
            lateArrivalMinutes: lateMinutes,
            status: 'checked-out',
            source: 'web',
            breaks: [{
              breakStart: makeUtcTime(dateStr, 13, 0),
              breakEnd: makeUtcTime(dateStr, 13, breakMins),
              durationMinutes: breakMins,
              reason: 'Lunch Break'
            }]
          });
        }
        attCreated++;
      }
    }

    console.log('Seed summary:', { leavesCreated, permsCreated, attCreated });
    console.log('Totals:', {
      attendance: await Attendance.countDocuments(),
      leaves: await Leave.countDocuments(),
      permissions: await PermissionRequest.countDocuments()
    });
  } catch (err) {
    console.error('Seed error:', err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
