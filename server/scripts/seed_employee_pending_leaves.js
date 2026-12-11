/**
 * Ensures 2026 LeaveLedger initial entitlements exist for core staff,
 * normalizes approvalWorkflow on pending leaves, and adds pending employee leave applications.
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const Leave = require('../models/Leave');
const LeavePolicy = require('../models/LeavePolicy');
const LeaveLedger = require('../models/LeaveLedger');
const { assertSafeSeedDb } = require('./assertSafeSeedDb');

function shiftDate(baseYmd, deltaDays) {
  const [y, m, d] = baseYmd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays));
}

(async () => {
  try {
    const safeUri = assertSafeSeedDb(process.env.MONGO_URI);
    await mongoose.connect(safeUri);

    const adminUser = await Employee.findOne({ email: 'admin@company.com' }).lean();
    const policies = await LeavePolicy.find({ active: true }).lean();
    const policyByCode = new Map(policies.map((p) => [p.code, p]));
    const year = new Date().getUTCFullYear();
    const todayStr = new Date().toISOString().slice(0, 10);

    const staffEmails = [
      'sarah@company.com',
      'john@company.com',
      'mboomika205@gmail.com',
      'alex@company.com',
      'eng.mgr@company.com',
      'sales.mgr@company.com',
      'admin@company.com'
    ];
    const staffDocs = await Employee.find({ email: { $in: staffEmails } }).lean();
    const byEmail = new Map(staffDocs.map((s) => [s.email, s]));

    // 1. Ensure 2026 LeaveLedger entitlements exist for paid policies
    let ledgerSeeded = 0;
    for (const emp of staffDocs) {
      for (const pol of policies) {
        if (!pol.isPaid) continue;
        const exists = await LeaveLedger.findOne({
          employee: emp._id,
          leavePolicy: pol._id,
          year,
          transactionType: { $in: ['initial_entitlement', 'annual_accrual'] }
        }).lean();
        if (!exists) {
          await LeaveLedger.create({
            employee: emp._id,
            leavePolicy: pol._id,
            leaveType: pol.name,
            year,
            transactionType: 'initial_entitlement',
            amount: pol.annualEntitlement,
            reason: `Annual ${year} entitlement for ${pol.name}`,
            performedBy: adminUser?._id,
            performedByName: adminUser?.name || 'System Administrator'
          });
          ledgerSeeded++;
        }
      }
    }

    // 2. Fix any existing Pending leaves with empty approvalWorkflow.requiredLevels
    const emptyWfLeaves = await Leave.find({
      status: 'Pending',
      $or: [
        { 'approvalWorkflow.requiredLevels': { $exists: false } },
        { 'approvalWorkflow.requiredLevels': { $size: 0 } }
      ]
    }).populate('leavePolicy');

    for (const lv of emptyWfLeaves) {
      const levels = lv.leavePolicy?.approvalLevels?.length
        ? lv.leavePolicy.approvalLevels
        : (lv.leaveType === 'Casual Leave' ? ['Department Manager'] : ['Department Manager', 'HR']);
      lv.approvalWorkflow = { requiredLevels: levels, currentLevelIndex: 0 };
      await lv.save();
    }

    // 3. Add fresh pending leave applications from employees
    const newPendingLeaves = [
      { email: 'sarah@company.com', code: 'CL', offsetStart: 5, days: 1, reason: 'Attending cousin wedding ceremony' },
      { email: 'sarah@company.com', code: 'CL', offsetStart: 9, days: 1, reason: 'Home broadband fiber upgrade' },
      { email: 'john@company.com', code: 'CL', offsetStart: 6, days: 1, reason: 'Regional passport office visit' },
      { email: 'john@company.com', code: 'AL', offsetStart: 12, days: 2, reason: 'Short family getaway' },
      { email: 'mboomika205@gmail.com', code: 'CL', offsetStart: 4, days: 1, reason: 'Family medical checkup accompaniment' },
      { email: 'mboomika205@gmail.com', code: 'SL', offsetStart: 8, days: 1, reason: 'Scheduled dental follow-up' },
      { email: 'alex@company.com', code: 'CL', offsetStart: 7, days: 1, reason: 'Apartment lease renewal signing' },
      { email: 'alex@company.com', code: 'AL', offsetStart: 11, days: 2, reason: 'Year-end design workshop travel' }
    ];

    let created = 0;
    for (const item of newPendingLeaves) {
      const emp = byEmail.get(item.email);
      const pol = policyByCode.get(item.code);
      if (!emp || !pol) continue;

      const startDate = shiftDate(todayStr, item.offsetStart);
      const endDate = shiftDate(todayStr, item.offsetStart + Math.max(0, item.days - 1));

      const overlap = await Leave.findOne({
        employee: emp._id,
        status: { $in: ['Pending', 'Approved', 'Info_Requested'] },
        startDate: { $lte: endDate },
        endDate: { $gte: startDate }
      }).lean();
      if (overlap) continue;

      await Leave.create({
        employee: emp._id,
        employeeName: emp.name,
        employeeEmail: emp.email,
        department: emp.department,
        leavePolicy: pol._id,
        leaveType: pol.name,
        startDate,
        endDate,
        days: item.days,
        reason: item.reason,
        status: 'Pending',
        approvalWorkflow: {
          requiredLevels: pol.approvalLevels?.length ? pol.approvalLevels : ['Department Manager'],
          currentLevelIndex: 0
        }
      });
      created++;
    }

    const totalPending = await Leave.countDocuments({ status: 'Pending' });
    console.log('Seeded ledger entries:', ledgerSeeded, '| New pending employee leaves:', created, '| Total Pending leaves:', totalPending);
  } catch (err) {
    console.error('Error:', err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
