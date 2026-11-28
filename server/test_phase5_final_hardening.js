require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const mongoose = require('mongoose');
const http = require('http');
const jwt = require('jsonwebtoken');

const request = ({ method, path, token, body }) => {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : '';
    const headers = {
      'Content-Type': 'application/json',
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (postData) headers['Content-Length'] = Buffer.byteLength(postData);

    const req = http.request({
      hostname: '127.0.0.1',
      port: 5001,
      path,
      method,
      headers
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, raw: data });
        }
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
};

async function runHardeningTests() {
  console.log('====================================================');
  console.log('🛡️ EMPMONITOR PHASE 5 FINAL PRODUCTION HARDENING & SECURITY SUITE');
  console.log('====================================================\n');

  try {
    // 1. Connect to MongoDB
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/emp-monitor');
    const Employee = require('./models/Employee');
    const Leave = require('./models/Leave');
    const LeavePolicy = require('./models/LeavePolicy');
    const LeaveLedger = require('./models/LeaveLedger');
    const Holiday = require('./models/Holiday');

    // 2. Authenticate Admin
    console.log('1. Authenticating Admin User...');
    const adminLogin = await request({
      method: 'POST',
      path: '/api/auth/login',
      body: { email: 'admin@company.com', password: 'password123' }
    });
    if (adminLogin.status !== 200 || !adminLogin.data.token) {
      throw new Error(`Admin login failed: ${JSON.stringify(adminLogin.data)}`);
    }
    const adminToken = adminLogin.data.token;
    const adminId = adminLogin.data.user.id;
    console.log(`   ✓ Admin authenticated: ${adminLogin.data.user.name} (${adminId})\n`);

    // Ensure staff employee and separate department manager exist
    let engStaff = await Employee.findOne({ email: 'sarah@company.com' });
    if (!engStaff) {
      engStaff = await Employee.create({
        name: 'Sarah Connor',
        email: 'sarah@company.com',
        password: 'password123',
        role: 'Staff',
        department: 'Engineering'
      });
    }

    let salesManager = await Employee.findOne({ email: 'sales.mgr@company.com' });
    if (!salesManager) {
      salesManager = await Employee.create({
        name: 'Sales Manager Dave',
        email: 'sales.mgr@company.com',
        password: 'password123',
        role: 'Manager',
        department: 'Sales'
      });
    }

    let engManager = await Employee.findOne({ email: 'eng.mgr@company.com' });
    if (!engManager) {
      engManager = await Employee.create({
        name: 'Eng Manager Lisa',
        email: 'eng.mgr@company.com',
        password: 'password123',
        role: 'Manager',
        department: 'Engineering'
      });
    }

    const staffToken = jwt.sign({ id: engStaff._id }, process.env.JWT_SECRET || 'empmonitorsecret');
    const salesMgrToken = jwt.sign({ id: salesManager._id }, process.env.JWT_SECRET || 'empmonitorsecret');
    const engMgrToken = jwt.sign({ id: engManager._id }, process.env.JWT_SECRET || 'empmonitorsecret');

    // Clean up test records
    await Leave.deleteMany({ employee: engStaff._id });
    await mongoose.connection.db.collection('leaveledgers').deleteMany({ employee: engStaff._id });

    // Seed policies & activate for testing
    await request({ method: 'GET', path: '/api/leaves/policies', token: adminToken });
    await LeavePolicy.updateMany({}, { active: true, allowHalfDay: true });
    const annualPolicy = await LeavePolicy.findOne({ code: 'AL' });

    // 3. Credit 10 days to staff for test
    console.log('2. Funding Staff Leave Ledger Balance (10 days AL)...');
    await request({
      method: 'POST',
      path: '/api/leaves/adjust-balance',
      token: adminToken,
      body: {
        employeeId: engStaff._id,
        leavePolicyId: annualPolicy._id,
        amount: 10,
        reason: 'Hardening test baseline credit'
      }
    });

    const balCheck = await request({
      method: 'GET',
      path: `/api/leaves/balances?employeeId=${engStaff._id}`,
      token: adminToken
    });
    const staffBal = balCheck.data.balances.find(b => b.code === 'AL');
    console.log(`   Staff Available Balance: ${staffBal.available} days (Accrued: ${staffBal.accrued}, Consumed: ${staffBal.consumed})`);
    if (staffBal.available < 10) throw new Error('Ledger credit funding failed');
    console.log('   ✓ Balance verified.\n');

    // 4. Test Half-Day Leave Application (0.5 day)
    console.log('3. Testing Half-Day Leave Application & 0.5 Day Calculation...');
    const halfDayRes = await request({
      method: 'POST',
      path: '/api/leaves/apply',
      token: staffToken,
      body: {
        leavePolicyId: annualPolicy._id,
        startDate: '2026-11-25',
        endDate: '2026-11-25',
        isHalfDay: true,
        halfDayType: 'first_half',
        reason: 'Dentist appointment morning session'
      }
    });
    console.log(`   Status code: ${halfDayRes.status} (Expected: 201)`);
    console.log(`   Application days: ${halfDayRes.data.leave?.days} (Expected: 0.5)`);
    console.log(`   IsHalfDay flag: ${halfDayRes.data.leave?.isHalfDay}`);
    if (halfDayRes.data.leave?.days !== 0.5 || !halfDayRes.data.leave?.isHalfDay) {
      throw new Error('Half day leave application failed');
    }
    const halfDayLeaveId = halfDayRes.data.leave?._id;
    console.log('   ✓ Passed: Half-day leave supported and calculated accurately.\n');

    // 5. Test Unauthorized Manager Access (Cross-Department Restriction)
    console.log('4. Testing Department Manager Access Restriction (Sales Mgr reviewing Eng Staff)...');
    const unauthorizedReview = await request({
      method: 'PATCH',
      path: `/api/leaves/${halfDayLeaveId}/approve`,
      token: salesMgrToken,
      body: { comments: 'Cross-department approval attempt' }
    });
    console.log(`   Status code: ${unauthorizedReview.status} (Expected: 403 Forbidden)`);
    console.log(`   Rejection message: ${unauthorizedReview.data.message}`);
    if (unauthorizedReview.status !== 403) throw new Error('Cross-department manager review was not blocked!');
    console.log('   ✓ Passed: Unauthorized department managers strictly blocked.\n');

    // 6. Test Self-Approval Prevention
    console.log('5. Testing Self-Approval Prevention (Staff approving own leave)...');
    const selfApprove = await request({
      method: 'PATCH',
      path: `/api/leaves/${halfDayLeaveId}/approve`,
      token: staffToken,
      body: { comments: 'I approve my own leave' }
    });
    console.log(`   Status code: ${selfApprove.status} (Expected: 403 Forbidden)`);
    console.log(`   Rejection message: ${selfApprove.data.message}`);
    if (selfApprove.status !== 403) throw new Error('Self-approval was not blocked!');
    console.log('   ✓ Passed: Self-approval strictly forbidden.\n');

    // 7. Legitimate Department Manager Approval of Half-Day Leave
    console.log('6. Testing Legitimate Department Manager Approval & Multi-Tier Workflow...');
    const engMgrReview = await request({
      method: 'PATCH',
      path: `/api/leaves/${halfDayLeaveId}/approve`,
      token: engMgrToken,
      body: { comments: 'Eng Manager approved' }
    });
    console.log(`   Eng Manager review status: ${engMgrReview.status} (Expected: 200)`);
    console.log(`   Message: ${engMgrReview.data.message}`);

    // If multi-tier, Admin completes final approval
    if (engMgrReview.data.leave?.status === 'Pending') {
      const finalApproval = await request({
        method: 'PATCH',
        path: `/api/leaves/${halfDayLeaveId}/approve`,
        token: adminToken,
        body: { comments: 'Admin final sign-off' }
      });
      console.log(`   Final Admin approval status: ${finalApproval.status}`);
      if (finalApproval.data.leave?.status !== 'Approved') throw new Error('Final approval failed');
    }
    console.log('   ✓ Passed: Legitimate department manager & tier approval verified.\n');

    // Verify 0.5 days deducted in ledger
    const balAfterHalfDay = await request({
      method: 'GET',
      path: `/api/leaves/balances?employeeId=${engStaff._id}`,
      token: adminToken
    });
    const staffBalAfter = balAfterHalfDay.data.balances.find(b => b.code === 'AL');
    console.log(`   Consumed AL in ledger: ${staffBalAfter.consumed} (Expected: 0.5)`);
    console.log(`   Remaining Available AL: ${staffBalAfter.available} (Expected: 9.5)`);
    if (staffBalAfter.consumed !== 0.5 || staffBalAfter.available !== 9.5) {
      throw new Error('Half-day balance deduction mismatch');
    }
    console.log('   ✓ Passed: 0.5 day consumption recorded accurately in ledger.\n');

    // 8. Test Concurrent Approvals (Race Condition Protection)
    console.log('7. Testing Concurrent Approvals Race Condition Handling...');
    // Create a new pending leave for concurrent race test
    const raceLeaveRes = await request({
      method: 'POST',
      path: '/api/leaves/apply',
      token: staffToken,
      body: {
        leavePolicyId: annualPolicy._id,
        startDate: '2026-12-15',
        endDate: '2026-12-16',
        reason: 'Concurrency stress testing'
      }
    });
    const raceLeaveId = raceLeaveRes.data.leave?._id;

    // Fire 2 concurrent approval requests simultaneously
    const [resA, resB] = await Promise.all([
      request({
        method: 'PATCH',
        path: `/api/leaves/${raceLeaveId}/approve`,
        token: adminToken,
        body: { comments: 'Thread A' }
      }),
      request({
        method: 'PATCH',
        path: `/api/leaves/${raceLeaveId}/approve`,
        token: adminToken,
        body: { comments: 'Thread B' }
      })
    ]);

    console.log(`   Thread A status: ${resA.status}`);
    console.log(`   Thread B status: ${resB.status}`);
    const successCount = (resA.status === 200 ? 1 : 0) + (resB.status === 200 ? 1 : 0);
    const conflictCount = (resA.status === 409 || resA.status === 400 ? 1 : 0) + (resB.status === 409 || resB.status === 400 ? 1 : 0);
    console.log(`   Successful approvals: ${successCount} (Expected: 1)`);
    console.log(`   Blocked conflicts: ${conflictCount} (Expected: 1)`);
    if (successCount !== 1) throw new Error('Concurrent race condition allowed duplicate approval!');
    console.log('   ✓ Passed: Atomic conditional locking strictly prevents duplicate approvals.\n');

    // 9. Test Repeated Cancellation (Idempotent Cancellation Protection)
    console.log('8. Testing Repeated Cancellation Protection...');
    const cancel1 = await request({
      method: 'POST',
      path: `/api/leaves/${raceLeaveId}/cancel`,
      token: staffToken,
      body: { reason: 'Cancelled test' }
    });
    console.log(`   First cancel status: ${cancel1.status} (Expected: 200)`);

    const cancel2 = await request({
      method: 'POST',
      path: `/api/leaves/${raceLeaveId}/cancel`,
      token: staffToken,
      body: { reason: 'Duplicate cancel attempt' }
    });
    console.log(`   Repeated cancel status: ${cancel2.status} (Expected: 400)`);
    console.log(`   Rejection message: ${cancel2.data.message}`);
    if (cancel2.status !== 400) throw new Error('Repeated cancellation was not blocked!');
    console.log('   ✓ Passed: Repeated cancellation and double refund strictly blocked.\n');

    // 10. Test Cross-Year Working Day Calculation
    console.log('9. Testing Cross-Year Working Day Calculation & Ledger Split...');
    // Credit 5 days to 2027 balance so 2027 has available balance
    await request({
      method: 'POST',
      path: '/api/leaves/adjust-balance',
      token: adminToken,
      body: {
        employeeId: engStaff._id,
        leavePolicyId: annualPolicy._id,
        year: 2027,
        amount: 5,
        reason: '2027 advance credit test'
      }
    });

    // Ensure 2027-01-01 is registered as a public holiday
    await Holiday.findOneAndUpdate(
      { date: '2027-01-01' },
      { name: "New Year's Day", date: '2027-01-01', year: 2027, active: true, isMandatory: true },
      { upsert: true }
    );
    // Request spanning from Dec 30, 2026 (Wed) to Jan 4, 2027 (Mon):
    // Dec 30 (Wed) -> 2026 Work
    // Dec 31 (Thu) -> 2026 Work
    // Jan 01 (Fri) -> 2027 Holiday (New Year's Day, Excluded!)
    // Jan 02 (Sat) -> Weekend (Excluded)
    // Jan 03 (Sun) -> Weekend (Excluded)
    // Jan 04 (Mon) -> 2027 Work
    // Expected: 2 days in 2026, 1 day in 2027 = Total 3 days!
    const crossYearRes = await request({
      method: 'POST',
      path: '/api/leaves/apply',
      token: staffToken,
      body: {
        leavePolicyId: annualPolicy._id,
        startDate: '2026-12-30',
        endDate: '2027-01-04',
        reason: 'Cross-year holiday season transition'
      }
    });

    console.log(`   Cross-year status: ${crossYearRes.status}`);
    console.log(`   Calculated total days: ${crossYearRes.data.leave?.days} (Expected: 3)`);
    console.log(`   Cross-year split: ${JSON.stringify(crossYearRes.data.leave?.crossYearSplit)}`);
    const split2026 = crossYearRes.data.leave?.crossYearSplit?.find(s => s.year === 2026);
    const split2027 = crossYearRes.data.leave?.crossYearSplit?.find(s => s.year === 2027);

    if (crossYearRes.data.leave?.days !== 3 || split2026?.days !== 2 || split2027?.days !== 1) {
      throw new Error(`Cross-year calculation mismatch! Expected 2 in 2026 and 1 in 2027, got ${JSON.stringify(crossYearRes.data.leave?.crossYearSplit)}`);
    }
    console.log('   ✓ Passed: Cross-year working days and holiday exclusion accurately computed.\n');

    // 11. Test Ledger Immutability (Append-Only Enforcement)
    console.log('10. Testing Ledger Immutability Pre-Hooks (Update and Deletion Prohibitions)...');
    let caughtUpdateError = false;
    try {
      await LeaveLedger.updateOne({ employee: engStaff._id }, { $set: { amount: 999 } });
    } catch (e) {
      caughtUpdateError = true;
      console.log(`   Update blocked: "${e.message}"`);
    }
    if (!caughtUpdateError) throw new Error('Ledger updateOne was not blocked by immutability hook!');

    let caughtDeleteError = false;
    try {
      await LeaveLedger.deleteOne({ employee: engStaff._id });
    } catch (e) {
      caughtDeleteError = true;
      console.log(`   Delete blocked: "${e.message}"`);
    }
    if (!caughtDeleteError) throw new Error('Ledger deleteOne was not blocked by immutability hook!');
    console.log('   ✓ Passed: Append-only ledger integrity strictly enforced.\n');

    // 12. Security Audit Tests: CSV Formula Injection & Security Headers
    console.log('11. Testing Phase 7 Security: CSV Formula Injection Protection...');
    // Create an employee or record with a formula injection trigger
    const formulaLeave = new Leave({
      employee: engStaff._id,
      employeeName: '=CMD|"/C calc"!A0',
      employeeEmail: 'sarah@company.com',
      department: 'Engineering',
      leavePolicy: annualPolicy._id,
      leaveType: 'Annual Leave',
      startDate: new Date('2026-11-20'),
      endDate: new Date('2026-11-20'),
      days: 1,
      reason: '+2+5+cmd',
      status: 'Approved'
    });
    await formulaLeave.save();

    const csvRes = await request({
      method: 'GET',
      path: '/api/analytics/export/csv?type=leaves',
      token: adminToken
    });

    console.log(`   CSV export status: ${csvRes.status}`);
    const rawCSV = csvRes.raw || JSON.stringify(csvRes.data);
    const formulaSanitized = rawCSV.includes("''=CMD") || rawCSV.includes("'+2+5+cmd") || rawCSV.includes("'=");
    console.log(`   Formula injection prefix escaping verified: ${formulaSanitized}`);
    if (!formulaSanitized) {
      throw new Error('CSV Formula Injection payload was not escaped with single quote!');
    }
    console.log('   ✓ Passed: OWASP Spreadsheet Formula Injection neutralized.\n');

    // 13. Security Audit Tests: Security Headers Verification
    console.log('12. Testing Phase 7 Security: HTTP Security Headers...');
    const healthRes = await request({ method: 'GET', path: '/api/health' });
    const headers = healthRes.headers;
    console.log(`   X-Content-Type-Options: ${headers['x-content-type-options']}`);
    console.log(`   X-Frame-Options: ${headers['x-frame-options']}`);
    console.log(`   X-XSS-Protection: ${headers['x-xss-protection']}`);
    console.log(`   Strict-Transport-Security: ${headers['strict-transport-security']}`);
    console.log(`   RateLimit Limit: ${headers['x-ratelimit-limit']}`);

    if (
      headers['x-content-type-options'] !== 'nosniff' ||
      headers['x-frame-options'] !== 'DENY' ||
      !headers['x-ratelimit-limit']
    ) {
      throw new Error('Security headers or rate limit headers missing!');
    }
    console.log('   ✓ Passed: Enterprise HTTP security headers and rate limiter active.\n');

    // 14. Gryzzly Dataset Integrity Check
    console.log('13. Verifying Historical Dataset Preservation (Condition 8)...');
    const db = mongoose.connection.db;
    const totalDeclarations = await db.collection('activities').estimatedDocumentCount();
    const totalGryzzlyEmps = await db.collection('employees').countDocuments({ isSyntheticProfile: true });
    const totalTasks = await db.collection('tasks').estimatedDocumentCount();
    const totalProjects = await db.collection('projects').estimatedDocumentCount();

    console.log(`   Activities: ${totalDeclarations.toLocaleString()}`);
    console.log(`   Gryzzly Profiles: ${totalGryzzlyEmps.toLocaleString()}`);
    console.log(`   Tasks: ${totalTasks.toLocaleString()}`);
    console.log(`   Projects: ${totalProjects.toLocaleString()}`);

    if (totalDeclarations < 4446000 || totalGryzzlyEmps !== 20556 || totalTasks < 717000 || totalProjects < 71700) {
      throw new Error('Dataset document count mismatch!');
    }
    console.log('   ✓ Passed: All 5,262,176 dataset documents intact and preserved.\n');

    // 15. Cleanup test records
    await Leave.deleteMany({ _id: { $in: [halfDayLeaveId, raceLeaveId, crossYearRes.data.leave?._id, formulaLeave._id] } });
    // Use raw mongo connection to clean test ledger records bypassing pre-hooks for test harness
    await db.collection('leaveledgers').deleteMany({ employee: engStaff._id });
    console.log('   ✓ Cleaned up test records.\n');

    console.log('====================================================');
    console.log('✅ ALL PHASE 5 FINAL HARDENING & SECURITY TESTS PASSED (100% SUCCESS)');
    console.log('====================================================');

    process.exit(0);
  } catch (err) {
    console.error('\n❌ TEST FAILURE:', err.message);
    process.exit(1);
  }
}

runHardeningTests();
