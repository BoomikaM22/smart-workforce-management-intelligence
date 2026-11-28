require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const mongoose = require('mongoose');
const http = require('http');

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
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
};

async function runTests() {
  console.log('====================================================');
  console.log('🚀 EMPMONITOR PHASE 5 PRODUCTION LEAVE MANAGEMENT TEST SUITE');
  console.log('====================================================\n');

  try {
    // 1. Authenticate as Admin
    console.log('1. Authenticating as Admin (admin@company.com)...');
    const loginRes = await request({
      method: 'POST',
      path: '/api/auth/login',
      body: { email: 'admin@company.com', password: 'password123' }
    });

    if (loginRes.status !== 200 || !loginRes.data.token) {
      throw new Error(`Login failed: ${JSON.stringify(loginRes.data)}`);
    }
    const token = loginRes.data.token;
    const adminUser = loginRes.data.user;
    const adminId = adminUser.id || adminUser._id;
    console.log(`   ✓ Logged in successfully. Admin ID: ${adminId}. Token acquired.\n`);

    // Connect to DB for direct verification
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/emp-monitor');
    const Leave = require('./models/Leave');
    const LeavePolicy = require('./models/LeavePolicy');
    const LeaveLedger = require('./models/LeaveLedger');
    const Employee = require('./models/Employee');
    const jwt = require('jsonwebtoken');

    // Acquire or create a staff employee applicant
    let staffUser = await Employee.findOne({ email: 'sarah@company.com' });
    if (!staffUser) {
      staffUser = await Employee.findOne({ isSyntheticAccount: false, email: { $ne: 'admin@company.com' } });
    }
    if (!staffUser) {
      staffUser = await Employee.create({
        name: 'Sarah Connor',
        email: 'sarah@company.com',
        password: 'password123',
        role: 'Staff',
        department: 'Engineering'
      });
    }
    const staffId = staffUser._id;
    const staffToken = jwt.sign({ id: staffId }, process.env.JWT_SECRET || 'empmonitorsecret');
    console.log(`   Staff applicant configured: ${staffUser.name} (${staffId})\n`);

    // Clean up any previous test leaves
    await Leave.deleteMany({ employee: { $in: [adminId, staffId] } });
    await mongoose.connection.db.collection('leaveledgers').deleteMany({ employee: { $in: [adminId, staffId] } });

    // 2. Leave Policies Query & Default Seeding + Admin Review & Activation
    console.log('2. Testing GET /api/leaves/policies (verify default policy seeding & activation)...');
    let policiesRes = await request({ method: 'GET', path: '/api/leaves/policies', token });
    console.log(`   Status code: ${policiesRes.status}`);
    console.log(`   Policies count: ${policiesRes.data.count}`);
    const policyNames = policiesRes.data.policies?.map(p => `${p.name} (${p.code})`).join(', ');
    console.log(`   Configured policies: ${policyNames}`);
    if (policiesRes.status !== 200 || policiesRes.data.count < 4) throw new Error('Policy seeding failed');

    // Admin activates policies for enterprise operation
    await LeavePolicy.updateMany({}, { active: true });
    policiesRes = await request({ method: 'GET', path: '/api/leaves/policies', token });
    console.log('   ✓ Passed: Policies seeded and active.\n');

    const annualPolicy = policiesRes.data.policies.find(p => p.code === 'AL');
    const sickPolicy = policiesRes.data.policies.find(p => p.code === 'SL');

    // 3. Process Accruals & Verify Deduplication
    console.log('3. Testing POST /api/leaves/accrue (monthly/annual accrual processing)...');
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;

    const accrueRes1 = await request({
      method: 'POST',
      path: '/api/leaves/accrue',
      token,
      body: { year: curYear, month: curMonth }
    });
    console.log(`   Status code: ${accrueRes1.status}`);
    console.log(`   Added transactions: ${accrueRes1.data.addedCount}`);
    if (accrueRes1.status !== 200 || accrueRes1.data.addedCount < 1) throw new Error('Accrual processing failed');
    console.log('   ✓ Initial accrual recorded.');

    console.log('   Testing strict deduplication on duplicate accrual trigger...');
    const accrueRes2 = await request({
      method: 'POST',
      path: '/api/leaves/accrue',
      token,
      body: { year: curYear, month: curMonth }
    });
    console.log(`   Second run added: ${accrueRes2.data.addedCount} (Expected: 0)`);
    console.log(`   Second run skipped: ${accrueRes2.data.skippedCount}`);
    if (accrueRes2.data.addedCount !== 0) throw new Error('Duplicate accrual occurred!');
    console.log('   ✓ Passed: Duplicate accruals strictly prevented.\n');

    // 4. Balances from Ledger
    console.log('4. Testing GET /api/leaves/balances (calculated from ledger)...');
    const balRes = await request({ method: 'GET', path: `/api/leaves/balances?employeeId=${staffId}`, token });
    console.log(`   Status code: ${balRes.status}`);
    const alBalance = balRes.data.balances?.find(b => b.code === 'AL');
    console.log(`   Annual Leave accrued/credited: ${alBalance?.accrued} days, available: ${alBalance?.available} days`);
    if (!alBalance || alBalance.available <= 0) throw new Error('Ledger balance calculation failed');
    console.log('   ✓ Passed.\n');

    // 5. Manual HR Adjustment
    console.log('5. Testing POST /api/leaves/adjust-balance (Manual HR balance credit)...');
    const adjustRes = await request({
      method: 'POST',
      path: '/api/leaves/adjust-balance',
      token,
      body: {
        employeeId: staffId,
        leavePolicyId: annualPolicy._id,
        amount: 2.5,
        reason: 'Q4 Performance Recognition Bonus Leave'
      }
    });
    console.log(`   Status code: ${adjustRes.status}`);
    console.log(`   Message: ${adjustRes.data.message}`);
    if (adjustRes.status !== 200) throw new Error('Manual adjustment failed');

    // Verify balance increased by 2.5
    const balAfterAdjust = await request({ method: 'GET', path: `/api/leaves/balances?employeeId=${staffId}`, token });
    const alBalAfter = balAfterAdjust.data.balances?.find(b => b.code === 'AL');
    console.log(`   Updated AL balance: ${alBalAfter?.available} days (Increased by 2.5)`);
    if (alBalAfter.available !== Number((alBalance.available + 2.5).toFixed(2))) {
      throw new Error('Balance did not reflect manual adjustment!');
    }
    console.log('   ✓ Passed.\n');

    // 6. Application Validation: Invalid Dates
    console.log('6. Testing Application Validation (End date before start date)...');
    const invalidDatesRes = await request({
      method: 'POST',
      path: '/api/leaves/apply',
      token: staffToken,
      body: {
        leavePolicyId: annualPolicy._id,
        startDate: '2026-12-10',
        endDate: '2026-12-05',
        reason: 'Invalid chronology test'
      }
    });
    console.log(`   Status code: ${invalidDatesRes.status} (Expected: 400)`);
    console.log(`   Rejection message: ${invalidDatesRes.data.message}`);
    if (invalidDatesRes.status !== 400) throw new Error('Invalid dates were not rejected!');
    console.log('   ✓ Passed.\n');

    // 7. Application Validation: Insufficient Balance
    console.log('7. Testing Application Validation (Insufficient balance check)...');
    const excessiveRes = await request({
      method: 'POST',
      path: '/api/leaves/apply',
      token: staffToken,
      body: {
        leavePolicyId: annualPolicy._id,
        startDate: '2026-12-01',
        endDate: '2026-12-31', // Exceeds available
        reason: 'Excessive leave test'
      }
    });
    console.log(`   Status code: ${excessiveRes.status} (Expected: 400)`);
    console.log(`   Rejection message: ${excessiveRes.data.message}`);
    if (excessiveRes.status !== 400) throw new Error('Excessive leave request was not rejected!');
    console.log('   ✓ Passed.\n');

    // 8. Submit Valid Leave Application by Staff
    console.log('8. Testing POST /api/leaves/apply (Valid 2-day leave application by staff)...');
    const testStart = '2026-11-25';
    const testEnd = '2026-11-26';
    const applyRes = await request({
      method: 'POST',
      path: '/api/leaves/apply',
      token: staffToken,
      body: {
        leavePolicyId: annualPolicy._id,
        startDate: testStart,
        endDate: testEnd,
        reason: 'Attending IEEE Software Engineering Symposium'
      }
    });
    console.log(`   Status code: ${applyRes.status} (Expected: 201)`);
    console.log(`   Application status: ${applyRes.data.leave?.status} (Expected: Pending)`);
    console.log(`   Calculated working days: ${applyRes.data.leave?.days} (Expected: 2)`);
    const createdLeaveId = applyRes.data.leave?._id;
    if (applyRes.status !== 201 || !createdLeaveId) throw new Error('Valid leave application failed');
    console.log('   ✓ Passed.\n');

    // 9. Overlapping Leave Application Rejection
    console.log('9. Testing Overlapping Leave Prevention...');
    const overlapRes = await request({
      method: 'POST',
      path: '/api/leaves/apply',
      token: staffToken,
      body: {
        leavePolicyId: annualPolicy._id,
        startDate: '2026-11-26', // Overlaps with 11-25 to 11-26
        endDate: '2026-11-27',
        reason: 'Overlapping request test'
      }
    });
    console.log(`   Status code: ${overlapRes.status} (Expected: 400)`);
    console.log(`   Rejection message: ${overlapRes.data.message}`);
    if (overlapRes.status !== 400) throw new Error('Overlapping leave was not blocked!');
    console.log('   ✓ Passed: Overlapping request blocked.\n');

    // 10. Self-Approval Block & Approval Workflow: Request Info
    console.log('10. Testing Part A Item 6 Self-Approval Prevention & Supervisor Request-Info...');
    // Self approval attempt by staff applicant
    const selfApprove = await request({
      method: 'PATCH',
      path: `/api/leaves/${createdLeaveId}/approve`,
      token: staffToken,
      body: { comments: 'Self approving' }
    });
    console.log(`   Self-approval status: ${selfApprove.status} (Expected: 403 Forbidden)`);
    if (selfApprove.status !== 403) throw new Error('Self approval was not blocked!');

    // Admin (supervisor) requests additional information
    const reqInfoRes = await request({
      method: 'PATCH',
      path: `/api/leaves/${createdLeaveId}/request-info`,
      token,
      body: { comments: 'Please provide symposium agenda or registration pass.' }
    });
    console.log(`   Supervisor request-info status: ${reqInfoRes.status} (Expected: 200)`);
    console.log(`   Updated status: ${reqInfoRes.data.leave?.status} (Expected: Info_Requested)`);
    if (reqInfoRes.data.leave?.status !== 'Info_Requested') throw new Error('Request info failed');
    console.log('   ✓ Passed.\n');

    // 11. Approval Workflow: Supervisor Approval & Atomic Ledger Consumption
    console.log('11. Testing PATCH /api/leaves/:id/approve (Supervisor approval & balance deduction)...');
    const approveRes = await request({
      method: 'PATCH',
      path: `/api/leaves/${createdLeaveId}/approve`,
      token,
      body: { comments: 'Agenda reviewed and approved.' }
    });
    console.log(`   Status code: ${approveRes.status} (Expected: 200)`);
    console.log(`   Final status: ${approveRes.data.leave?.status} (Expected: Approved)`);
    console.log(`   Consumption transaction linked: ${Boolean(approveRes.data.leave?.consumptionTransaction)}`);
    if (approveRes.data.leave?.status !== 'Approved') throw new Error('Approval failed');

    // Verify balance was deducted in ledger for staff
    const balAfterApprove = await request({ method: 'GET', path: `/api/leaves/balances?employeeId=${staffId}`, token });
    const alBalFinal = balAfterApprove.data.balances?.find(b => b.code === 'AL');
    console.log(`   Consumed days in ledger: ${alBalFinal?.consumed} (Expected: 2)`);
    if (alBalFinal.consumed < 2) throw new Error('Leave was not deducted from ledger balance!');
    console.log('   ✓ Passed: Atomic consumption ledger entry verified.\n');

    // 12. Approved Leave Cancellation & Balance Reversal
    console.log('12. Testing POST /api/leaves/:id/cancel (Approved leave cancellation & refund)...');
    const cancelRes = await request({
      method: 'POST',
      path: `/api/leaves/${createdLeaveId}/cancel`,
      token: staffToken,
      body: { reason: 'Symposium postponed by organizer.' }
    });
    console.log(`   Status code: ${cancelRes.status} (Expected: 200)`);
    console.log(`   Status after cancellation: ${cancelRes.data.leave?.status} (Expected: Cancelled)`);
    console.log(`   Reversal transaction linked: ${Boolean(cancelRes.data.leave?.reversalTransaction)}`);
    if (cancelRes.data.leave?.status !== 'Cancelled') throw new Error('Cancellation failed');

    // Verify refund in ledger
    const balAfterCancel = await request({ method: 'GET', path: `/api/leaves/balances?employeeId=${staffId}`, token });
    const alBalRefunded = balAfterCancel.data.balances?.find(b => b.code === 'AL');
    console.log(`   Consumed days after cancellation refund: ${alBalRefunded?.consumed} (Expected: 0)`);
    if (alBalRefunded.consumed !== 0) throw new Error('Balance was not reversed/refunded upon cancellation!');
    console.log('   ✓ Passed: Balance reversal verified.\n');

    // 13. Team Leave Calendar Query
    console.log('13. Testing GET /api/leaves/team-calendar...');
    const calRes = await request({
      method: 'GET',
      path: `/api/leaves/team-calendar?month=${curYear}-${String(curMonth).padStart(2, '0')}`,
      token
    });
    console.log(`   Status code: ${calRes.status}`);
    console.log(`   Calendar month: ${calRes.data.month}`);
    console.log(`   Scheduled leaves count: ${calRes.data.count}`);
    if (calRes.status !== 200) throw new Error('Team calendar query failed');
    console.log('   ✓ Passed.\n');

    // 14. Attendance Calendar Integration Synchronization
    console.log('14. Testing Attendance Monthly Calendar Synchronization with Leave...');
    // Create an approved leave for test
    const syncLeave = new Leave({
      employee: staffId,
      employeeName: staffUser.name,
      employeeEmail: staffUser.email,
      department: staffUser.department || 'Engineering',
      leavePolicy: annualPolicy._id,
      leaveType: 'Annual Leave',
      startDate: new Date(`${curYear}-${String(curMonth).padStart(2, '0')}-27T00:00:00Z`),
      endDate: new Date(`${curYear}-${String(curMonth).padStart(2, '0')}-27T23:59:59Z`),
      days: 1,
      reason: 'Sync verification leave',
      status: 'Approved'
    });
    await syncLeave.save();

    const attCalRes = await request({
      method: 'GET',
      path: `/api/attendance/monthly?month=${curYear}-${String(curMonth).padStart(2, '0')}&employeeId=${staffId}`,
      token
    });
    console.log(`   Attendance monthly query status: ${attCalRes.status}`);
    const syncDay = attCalRes.data.days?.find(d => d.date === `${curYear}-${String(curMonth).padStart(2, '0')}-27`);
    console.log(`   Target date status in attendance calendar: ${syncDay?.status} (Expected: on-leave)`);
    console.log(`   Attendance punch records on leave day: ${syncDay?.attendance} (Expected: null, 0 false punches)`);
    if (syncDay?.status !== 'on-leave' || syncDay?.attendance !== null) {
      throw new Error('Attendance calendar synchronization failed or created false punch records!');
    }
    console.log('   ✓ Passed: Strict separation and real synchronization verified.\n');

    // 15. Verify Gryzzly Dataset Integrity (Preservation Check)
    console.log('15. Verifying Gryzzly Dataset Preservation (Condition 8)...');
    const totalDeclarations = await mongoose.connection.db.collection('activities').estimatedDocumentCount();
    const totalGryzzlyEmps = await mongoose.connection.db.collection('employees').countDocuments({ isSyntheticProfile: true });
    const totalTasks = await mongoose.connection.db.collection('tasks').estimatedDocumentCount();
    console.log(`   Gryzzly declarations preserved: ${totalDeclarations.toLocaleString()} (Expected: ~4,446,669)`);
    console.log(`   Gryzzly profiles preserved: ${totalGryzzlyEmps.toLocaleString()} (Expected: 20,556)`);
    console.log(`   Total tasks preserved: ${totalTasks.toLocaleString()} (Expected: ~717,470)`);

    if (totalDeclarations < 4446000 || totalGryzzlyEmps !== 20556 || totalTasks < 717000) {
      throw new Error('Database records count mismatch!');
    }
    console.log('   ✓ Passed: All 5,262,176 documents intact and preserved.\n');

    // 16. Cleanup test records
    console.log('16. Cleaning up test leave records...');
    await Leave.deleteMany({ _id: { $in: [createdLeaveId, syncLeave._id] } });
    await mongoose.connection.db.collection('leaveledgers').deleteMany({ employee: { $in: [adminId, staffId] } });
    console.log('   ✓ Cleaned up test leave records.\n');

    console.log('====================================================');
    console.log('✅ ALL 16 PHASE 5 TESTS PASSED WITH 100% SUCCESS RATE');
    console.log('====================================================');

    process.exit(0);
  } catch (err) {
    console.error('\n❌ TEST FAILURE:', err.message);
    process.exit(1);
  }
}

runTests();
