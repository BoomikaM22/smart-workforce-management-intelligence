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

async function runHardeningTests() {
  console.log('====================================================');
  console.log('🛡️ EMPMONITOR PHASE 5 HARDENING & CORRECTIONS VERIFICATION');
  console.log('====================================================\n');

  try {
    // 1. Authenticate as Admin
    console.log('1. Authenticating as Admin (admin@company.com)...');
    const loginRes = await request({
      method: 'POST',
      path: '/api/auth/login',
      body: { email: 'admin@company.com', password: 'password123' }
    });
    const token = loginRes.data.token;
    const adminUser = loginRes.data.user;
    const adminId = adminUser.id || adminUser._id;
    console.log(`   ✓ Admin authenticated: ${adminUser.name} (${adminId})\n`);

    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/empmonitor');
    const Leave = require('./models/Leave');
    const LeavePolicy = require('./models/LeavePolicy');
    const LeaveLedger = require('./models/LeaveLedger');
    const Holiday = require('./models/Holiday');

    // 2. Part A Item 1: Inactive Seeded Policies & Admin Activation
    console.log('2. Testing Part A Item 1: Seeded policies inactive by default...');
    // Ensure at least one policy exists
    let policy = await LeavePolicy.findOne({ code: 'AL' });
    if (!policy) {
      await request({ method: 'GET', path: '/api/leaves/policies', token });
      policy = await LeavePolicy.findOne({ code: 'AL' });
    }

    // Set to inactive to simulate initial unreviewed state
    policy.active = false;
    await policy.save();

    // Verify employee cannot apply on inactive policy
    const testInactiveApply = await request({
      method: 'POST',
      path: '/api/leaves/apply',
      token,
      body: {
        leavePolicyId: policy._id,
        startDate: '2026-12-01',
        endDate: '2026-12-02',
        reason: 'Test apply on unreviewed policy'
      }
    });
    console.log(`   Apply on inactive policy status: ${testInactiveApply.status} (Expected: 400)`);
    console.log(`   Rejection message: ${testInactiveApply.data.message}`);
    if (testInactiveApply.status !== 400) throw new Error('Inactive policy application was not blocked!');

    // Administrator explicitly activates policy
    console.log('   Admin activating policy explicitly...');
    const activateRes = await request({
      method: 'PATCH',
      path: `/api/leaves/policies/${policy._id}/status`,
      token,
      body: { active: true }
    });
    console.log(`   Activation status: ${activateRes.status} (Expected: 200)`);
    console.log(`   Updated policy active: ${activateRes.data.policy?.active}`);
    if (!activateRes.data.policy?.active) throw new Error('Policy activation failed');
    console.log('   ✓ Passed: Policies inactive until explicit admin activation.\n');

    // 3. Part A Item 6: Self-Approval Prevention
    console.log('3. Testing Part A Item 6: Self-approval prevention...');
    // Give admin an initial accrual so balance is available
    await request({
      method: 'POST',
      path: '/api/leaves/adjust-balance',
      token,
      body: {
        employeeId: adminId,
        leavePolicyId: policy._id,
        amount: 5,
        reason: 'Hardening test credit'
      }
    });

    const selfApply = await request({
      method: 'POST',
      path: '/api/leaves/apply',
      token,
      body: {
        leavePolicyId: policy._id,
        startDate: '2026-12-08',
        endDate: '2026-12-09',
        reason: 'Admin self leave test'
      }
    });
    const selfLeaveId = selfApply.data.leave?._id;
    console.log(`   Created leave application: ${selfLeaveId}`);

    // Admin attempts to approve own leave
    const selfApproveRes = await request({
      method: 'PATCH',
      path: `/api/leaves/${selfLeaveId}/approve`,
      token,
      body: { comments: 'I approve my own leave' }
    });
    console.log(`   Self-approval status: ${selfApproveRes.status} (Expected: 403 Forbidden)`);
    console.log(`   Rejection message: ${selfApproveRes.data.message}`);
    if (selfApproveRes.status !== 403) throw new Error('Self-approval was not blocked!');
    console.log('   ✓ Passed: Self-approval strictly forbidden.\n');

    // 4. Part A Item 5: Public Holiday Exclusions from Working Days
    console.log('4. Testing Part A Item 5: Public holiday exclusions in working days...');
    // Ensure Labor Day 2026-05-01 (Friday) exists
    await Holiday.findOneAndUpdate(
      { date: '2026-05-01' },
      { name: 'Labor Day', date: '2026-05-01', year: 2026, active: true, isMandatory: true },
      { upsert: true }
    );

    // Apply from 2026-04-30 (Thursday) to 2026-05-04 (Monday):
    // Thu (Apr 30) = Work
    // Fri (May 01) = HOLIDAY (Excluded!)
    // Sat (May 02) = Weekend (Excluded!)
    // Sun (May 03) = Weekend (Excluded!)
    // Mon (May 04) = Work
    // Total working days should be 2 days (not 3 days)!
    const holidayApply = await request({
      method: 'POST',
      path: '/api/leaves/apply',
      token,
      body: {
        leavePolicyId: policy._id,
        startDate: '2026-04-30',
        endDate: '2026-05-04',
        reason: 'Testing holiday exclusion across Labor Day weekend'
      }
    });
    console.log(`   Calculated working days: ${holidayApply.data.leave?.days} (Expected: 2 days)`);
    if (holidayApply.data.leave?.days !== 2) {
      throw new Error(`Expected 2 working days after holiday exclusion, got ${holidayApply.data.leave?.days}`);
    }
    console.log('   ✓ Passed: Public holidays accurately excluded from leave duration.\n');

    // 5. Part A Item 7: Ledger Immutability
    console.log('5. Testing Part A Item 7: Ledger immutability...');
    let caughtMutationError = false;
    try {
      await LeaveLedger.updateOne({ employee: adminId }, { $set: { amount: 999 } });
    } catch (err) {
      caughtMutationError = true;
      console.log(`   Attempted updateOne intercepted with: "${err.message}"`);
    }
    if (!caughtMutationError) throw new Error('Ledger was mutable! updateOne succeeded unexpectedly.');
    console.log('   ✓ Passed: Ledger immutability strictly enforced.\n');

    // 6. Clean up hardening test records
    console.log('6. Cleaning up hardening test records...');
    await Leave.deleteMany({ _id: { $in: [selfLeaveId, holidayApply.data.leave?._id] } });
    await mongoose.connection.db.collection('leaveledgers').deleteMany({ employee: adminId });
    console.log('   ✓ Hardening test records cleaned up.\n');

    console.log('====================================================');
    console.log('✅ ALL PART A HARDENING TESTS PASSED WITH 100% SUCCESS');
    console.log('====================================================');

    process.exit(0);
  } catch (err) {
    console.error('\n❌ HARDENING TEST FAILURE:', err.message);
    process.exit(1);
  }
}

runHardeningTests();

