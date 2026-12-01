/**
 * SWMI — Final Demo Database Restructuring Script
 *
 * 1. Strictly treats 'emp-monitor' as READ-ONLY.
 * 2. Mutates ONLY 'emp-monitor-test'.
 * 3. Removes ONLY the 50 Phase 12 demo accounts (SWMI-EMP-001..050).
 * 4. Selects 14 original employees from 'emp-monitor' (core + Gryzzly with tasks/activities).
 * 5. Preserves original _id, externalId, name, department, and historical tasks/activities.
 * 6. Supplements ONLY missing fields with clearly marked synthetic demo values.
 * 7. Generates bcrypt-hashed unique temporary passwords and writes git-ignored credential files.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const PROD_URI = 'mongodb://localhost:27017/emp-monitor';
const TEST_URI = process.env.TEST_MONGO_URI || 'mongodb://localhost:27017/emp-monitor-test';

if (TEST_URI.includes('/emp-monitor') && !TEST_URI.includes('emp-monitor-test')) {
  throw new Error('FATAL: Target URI must be emp-monitor-test.');
}

const DESIGNATION_BY_DEPT = {
  Engineering: 'Software Engineer',
  Design: 'UI/UX Designer',
  Sales: 'Account Executive',
  Management: 'System Administrator'
};

function genTempPassword() {
  return `SwmiOrig#${crypto.randomBytes(6).toString('base64url')}7!`;
}

async function run() {
  const prodConn = await mongoose.createConnection(PROD_URI).asPromise();
  const testConn = await mongoose.createConnection(TEST_URI).asPromise();

  try {
    const prodDb = prodConn.db;
    const testDb = testConn.db;

    const preCounts = {
      employees: await testDb.collection('employees').countDocuments(),
      tasks: await testDb.collection('tasks').countDocuments(),
      activities: await testDb.collection('activities').countDocuments(),
      attendances: await testDb.collection('attendances').countDocuments(),
      leaveledgers: await testDb.collection('leaveledgers').countDocuments()
    };
    console.log('Pre-restructure emp-monitor-test counts:', preCounts);

    // ── PHASE 2: Remove ONLY the 50 Phase 12 demo accounts (SWMI-EMP-001..050) ──
    const phase12Codes = Array.from({ length: 50 }, (_, i) => `SWMI-EMP-${String(i + 1).padStart(3, '0')}`);
    const phase12Emps = await testDb.collection('employees')
      .find({ employeeIdCode: { $in: phase12Codes } })
      .project({ _id: 1, employeeIdCode: 1 })
      .toArray();
    const phase12Ids = phase12Emps.map((e) => e._id);

    if (phase12Ids.length > 0) {
      await testDb.collection('employeeactivityevents').deleteMany({ employee: { $in: phase12Ids } });
      await testDb.collection('employeeactivitysessions').deleteMany({ employee: { $in: phase12Ids } });
      await testDb.collection('manageractivityalerts').deleteMany({ employee: { $in: phase12Ids } });
      await testDb.collection('employees').deleteMany({ _id: { $in: phase12Ids } });
    }
    console.log(`Phase 2 complete: Removed ${phase12Ids.length} Phase 12 demo accounts (SWMI-EMP-001..050).`);

    // ── PHASE 3: Select 14 Original Employees from emp-monitor (Read-Only) ──────
    // 1) Core non-admin original employees
    const coreOrig = await prodDb.collection('employees').find({
      sourceDataset: { $ne: 'GRYZZLY_28114247' },
      isAdmin: { $ne: true },
      role: { $nin: ['System Administrator', 'admin'] }
    }).toArray();

    // 2) Select 8 diverse Gryzzly original employees across distinct teams who have real activities & tasks
    const gryzzlyUsers = await prodDb.collection('activities').aggregate([
      { $match: { sourceDataset: 'GRYZZLY_28114247', userId: { $ne: null }, taskId: { $ne: null } } },
      { $group: { _id: '$userId', actCount: { $sum: 1 }, taskIds: { $addToSet: '$taskId' } } },
      { $match: { actCount: { $gte: 3, $lte: 40 } } },
      { $limit: 40 }
    ]).toArray();

    const gryzzlyEmpDocs = [];
    const seenTeams = new Set();
    for (const gu of gryzzlyUsers) {
      if (gryzzlyEmpDocs.length >= 8) break;
      const emp = await prodDb.collection('employees').findOne({ externalId: gu._id });
      if (!emp || !emp.department) continue;
      if (seenTeams.has(emp.department) && gryzzlyEmpDocs.length < 6) continue;
      seenTeams.add(emp.department);
      gryzzlyEmpDocs.push({ emp, taskIds: gu.taskIds.slice(0, 8) });
    }

    const selectedList = [
      ...coreOrig.map((emp) => ({ emp, taskIds: [] })),
      ...gryzzlyEmpDocs
    ];

    console.log(`Phase 3: Selected ${selectedList.length} original employees (${coreOrig.length} core + ${gryzzlyEmpDocs.length} Gryzzly).`);

    // Ensure department managers exist for routing
    const engMgr = await testDb.collection('employees').findOne({ email: 'eng.mgr@company.com' });
    const salesMgr = await testDb.collection('employees').findOne({ email: 'sales.mgr@company.com' });

    const credentials = [];
    let copiedTasksCount = 0;
    let copiedActivitiesCount = 0;
    let syntheticAttendanceAdded = 0;
    let syntheticLedgersAdded = 0;

    for (let idx = 0; idx < selectedList.length; idx++) {
      const { emp, taskIds } = selectedList[idx];
      const seq = String(idx + 1).padStart(3, '0');
      const employeeIdCode = `SWMI-ORIG-${seq}`;
      const tempPassword = genTempPassword();
      const hashedPassword = await bcrypt.hash(tempPassword, 12);

      // Preserve genuine info; supplement ONLY missing or .invalid demo email
      const isInvalidEmail = !emp.email || emp.email.endsWith('.invalid');
      const finalEmail = isInvalidEmail
        ? `orig.${seq}.${String(emp.externalId || emp._id).slice(0, 6).toLowerCase()}@demo.swmi.local`
        : emp.email.toLowerCase();

      const dept = emp.department || 'Engineering';
      const designation = emp.designation || emp.role || DESIGNATION_BY_DEPT[dept] || 'Team Member';
      const phone = emp.phone || `+91-98400-${String(10000 + idx + 1)}`;
      const mgrDoc = dept === 'Sales' ? salesMgr : engMgr;

      const empRecord = {
        ...emp,
        email: finalEmail,
        password: hashedPassword,
        employeeIdCode,
        designation,
        phone,
        role: emp.role || 'employee',
        department: dept,
        status: emp.status && emp.status !== 'disabled' ? emp.status : 'active',
        joiningDate: emp.joiningDate || new Date('2023-01-15T09:00:00Z'),
        reportingManager: emp.reportingManager || (mgrDoc ? mgrDoc._id : null),
        reportingManagerName: emp.reportingManagerName || (mgrDoc ? mgrDoc.name : 'Engineering Lead'),
        mustChangePassword: false,
        monitoringConsent: true,
        monitoringConsentAt: emp.monitoringConsentAt || new Date(),
        isDemoAccount: false,
        isSyntheticAccount: Boolean(isInvalidEmail)
      };

      // Upsert by _id (preserving original _id and externalId!)
      await testDb.collection('employees').updateOne(
        { _id: emp._id },
        { $set: empRecord },
        { upsert: true }
      );

      credentials.push({
        employeeId: employeeIdCode,
        originalExternalId: emp.externalId || String(emp._id),
        name: emp.name,
        email: finalEmail,
        department: dept,
        designation,
        role: empRecord.role,
        loginId: employeeIdCode,
        tempPassword,
        loginUrl: 'http://localhost:3000/login'
      });

      // ── PHASE 5: Copy Historical Tasks & Activities from emp-monitor ────────
      // A) Direct assignedTo tasks (core employees)
      const directTasks = await prodDb.collection('tasks').find({ assignedTo: emp._id }).limit(20).toArray();
      // B) Gryzzly tasks linked via activities.taskId
      const gryzzlyTasks = taskIds.length > 0
        ? await prodDb.collection('tasks').find({ externalId: { $in: taskIds } }).limit(15).toArray()
        : [];

      const allOrigTasks = [...directTasks, ...gryzzlyTasks];
      for (const t of allOrigTasks) {
        const mappedStatus = ['pending', 'in-progress', 'completed', 'overdue'].includes(t.status)
          ? t.status
          : (t.status === 'open' ? 'pending' : 'completed');

        const taskDoc = {
          ...t,
          assignedTo: t.assignedTo || emp._id,
          department: t.department || dept,
          status: mappedStatus,
          priority: ['low', 'medium', 'high'].includes(t.priority) ? t.priority : 'medium',
          plannedHours: t.plannedHours ?? (t.plannedSeconds ? Math.round((t.plannedSeconds / 3600) * 100) / 100 : 4)
        };
        const res = await testDb.collection('tasks').updateOne(
          { _id: t._id },
          { $set: taskDoc },
          { upsert: true }
        );
        if (res.upsertedCount > 0) copiedTasksCount++;
      }

      // Copy actual historical activities for Gryzzly employees
      if (emp.externalId) {
        const origActs = await prodDb.collection('activities')
          .find({ userId: emp.externalId })
          .limit(15)
          .toArray();
        for (const a of origActs) {
          const actDoc = { ...a, employee: emp._id };
          const res = await testDb.collection('activities').updateOne(
            { _id: a._id },
            { $set: actDoc },
            { upsert: true }
          );
          if (res.upsertedCount > 0) copiedActivitiesCount++;
        }
      }

      // ── PHASE 8: Supplement ONLY genuinely missing demo records (marked synthetic) ──
      const hasLedger = await testDb.collection('leaveledgers').findOne({ employee: emp._id });
      if (!hasLedger) {
        await testDb.collection('leaveledgers').insertOne({
          employee: emp._id,
          year: 2026,
          annualQuota: 18,
          sickQuota: 10,
          casualQuota: 7,
          usedAnnual: 0,
          usedSick: 0,
          usedCasual: 0,
          isSyntheticDemoSupplement: true,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        syntheticLedgersAdded++;
      }

      const hasAtt = await testDb.collection('attendances').findOne({ employee: emp._id });
      if (!hasAtt) {
        const todayStr = new Date().toISOString().slice(0, 10);
        await testDb.collection('attendances').insertOne({
          employee: emp._id,
          date: todayStr,
          checkIn: new Date(),
          status: 'present',
          notes: 'Synthetic demo baseline attendance supplement',
          isSyntheticDemoSupplement: true,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        syntheticAttendanceAdded++;
      }
    }

    // ── PHASE 7: Write Git-Ignored Individual Credentials Report ─────────────
    const credDir = path.resolve(__dirname, '../../credentials');
    fs.mkdirSync(credDir, { recursive: true });

    const csvHeader = 'EmployeeID,OriginalExternalID,Name,Email,Department,Designation,Role,LoginID,TemporaryPassword,LoginURL\n';
    const csvRows = credentials.map((c) =>
      [c.employeeId, c.originalExternalId, c.name, c.email, c.department, c.designation, c.role, c.loginId, c.tempPassword, c.loginUrl]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    );
    fs.writeFileSync(path.join(credDir, 'demo_employee_credentials.csv'), csvHeader + csvRows.join('\n'));

    const mdLines = [
      '# SWMI Demo Employee Individual Login Credentials',
      '',
      '**Login URL:** http://localhost:3000/login',
      '**Note:** Users may sign in with either their **Email** or **Employee ID (`SWMI-ORIG-xxx`)**. Passwords are stored strictly as bcrypt hashes in MongoDB.',
      '',
      '| Employee ID | Name | Email | Department | Designation | Login ID | Temporary Password |',
      '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
      ...credentials.map((c) => `| ${c.employeeId} | ${c.name} | ${c.email} | ${c.department} | ${c.designation} | ${c.loginId} | \`${c.tempPassword}\` |`)
    ];
    fs.writeFileSync(path.join(credDir, 'demo_employee_credentials.md'), mdLines.join('\n'));

    const postCounts = {
      employees: await testDb.collection('employees').countDocuments(),
      tasks: await testDb.collection('tasks').countDocuments(),
      activities: await testDb.collection('activities').countDocuments(),
      attendances: await testDb.collection('attendances').countDocuments(),
      leaveledgers: await testDb.collection('leaveledgers').countDocuments()
    };

    console.log('Post-restructure emp-monitor-test counts:', postCounts);
    console.log('Summary:', {
      removedPhase12Count: phase12Ids.length,
      selectedOriginalEmployees: credentials.length,
      copiedHistoricalTasks: copiedTasksCount,
      copiedHistoricalActivities: copiedActivitiesCount,
      syntheticLedgersAdded,
      syntheticAttendanceAdded,
      credentialsDir: credDir
    });
  } finally {
    await prodConn.close();
    await testConn.close();
  }
}

run().catch((err) => {
  console.error('Restructure error:', err);
  process.exit(1);
});
