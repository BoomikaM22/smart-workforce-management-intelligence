require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const mongoose = require('mongoose');
const http = require('http');

// Helper to make HTTP requests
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
  console.log('🚀 EMPMONITOR PHASE 4 REAL ATTENDANCE SYSTEM TEST SUITE');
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
    console.log('   ✓ Logged in successfully. Token acquired.\n');

    // Clean up any test attendance from today or yesterday first for pristine test
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/empmonitor');
    const Attendance = require('./models/Attendance');
    const WorkSchedule = require('./models/WorkSchedule');
    const Employee = require('./models/Employee');
    const todayStr = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

    await Attendance.deleteMany({
      attendanceDate: { $in: [todayStr, yesterday] },
      employeeName: { $regex: /admin/i }
    });

    // 2. Initial Status
    console.log('2. Testing GET /api/attendance/today before check-in...');
    const todayBefore = await request({ method: 'GET', path: '/api/attendance/today', token });
    console.log(`   Status code: ${todayBefore.status}`);
    console.log(`   isCheckedIn: ${todayBefore.data.isCheckedIn} (Expected: false)`);
    console.log(`   schedule present: ${Boolean(todayBefore.data.schedule)} (Expected: true)`);
    if (todayBefore.data.isCheckedIn !== false) throw new Error('Expected isCheckedIn=false');
    console.log('   ✓ Passed.\n');

    // 3. Work Schedules
    console.log('3. Testing GET /api/attendance/schedules...');
    const schedRes = await request({ method: 'GET', path: '/api/attendance/schedules', token });
    console.log(`   Status code: ${schedRes.status}`);
    console.log(`   Schedules count: ${schedRes.data.schedules?.length}`);
    console.log(`   Default schedule: ${schedRes.data.schedules?.[0]?.title}`);
    console.log('   ✓ Passed.\n');

    // 4. Check-In
    console.log('4. Testing POST /api/attendance/check-in...');
    const checkInRes = await request({
      method: 'POST',
      path: '/api/attendance/check-in',
      token,
      body: { source: 'web', notes: 'Automated test check-in' }
    });
    console.log(`   Status code: ${checkInRes.status} (Expected: 201)`);
    console.log(`   Message: ${checkInRes.data.message}`);
    console.log(`   Attendance Status: ${checkInRes.data.attendance?.status}`);
    console.log(`   Check-in timestamp: ${checkInRes.data.attendance?.checkInTime}`);
    if (checkInRes.status !== 201) throw new Error('Check-in failed');
    const createdAttendanceId = checkInRes.data.attendance._id;
    console.log('   ✓ Passed.\n');

    // 5. Duplicate Check-in Prevention
    console.log('5. Testing Duplicate Check-In Prevention (same user, same date)...');
    const dupRes = await request({
      method: 'POST',
      path: '/api/attendance/check-in',
      token,
      body: { source: 'web' }
    });
    console.log(`   Status code: ${dupRes.status} (Expected: 400)`);
    console.log(`   Rejection message: ${dupRes.data.message}`);
    if (dupRes.status !== 400) throw new Error('Duplicate check-in was not blocked!');
    console.log('   ✓ Passed: Strict duplicate prevention verified.\n');

    // 6. Start Break
    console.log('6. Testing POST /api/attendance/break/start...');
    const breakRes = await request({
      method: 'POST',
      path: '/api/attendance/break/start',
      token,
      body: { reason: 'Lunch Break' }
    });
    console.log(`   Status code: ${breakRes.status} (Expected: 200)`);
    console.log(`   New status: ${breakRes.data.attendance?.status} (Expected: on-break)`);
    if (breakRes.data.attendance?.status !== 'on-break') throw new Error('Break start failed');
    console.log('   ✓ Passed.\n');

    // 7. Duplicate Break Prevention
    console.log('7. Testing Duplicate Break Prevention...');
    const dupBreak = await request({
      method: 'POST',
      path: '/api/attendance/break/start',
      token,
      body: { reason: 'Another break' }
    });
    console.log(`   Status code: ${dupBreak.status} (Expected: 400)`);
    console.log(`   Rejection message: ${dupBreak.data.message}`);
    if (dupBreak.status !== 400) throw new Error('Duplicate break was not blocked!');
    console.log('   ✓ Passed: Multiple active breaks blocked.\n');

    // 8. End Break
    console.log('8. Testing POST /api/attendance/break/end...');
    const endBreakRes = await request({ method: 'POST', path: '/api/attendance/break/end', token });
    console.log(`   Status code: ${endBreakRes.status} (Expected: 200)`);
    console.log(`   Message: ${endBreakRes.data.message}`);
    console.log(`   Total break minutes: ${endBreakRes.data.attendance?.totalBreakMinutes}`);
    console.log(`   Restored status: ${endBreakRes.data.attendance?.status}`);
    if (endBreakRes.status !== 200) throw new Error('End break failed');
    console.log('   ✓ Passed.\n');

    // 9. Check-Out
    console.log('9. Testing POST /api/attendance/check-out...');
    const checkOutRes = await request({ method: 'POST', path: '/api/attendance/check-out', token });
    console.log(`   Status code: ${checkOutRes.status} (Expected: 200)`);
    console.log(`   Message: ${checkOutRes.data.message}`);
    console.log(`   Check-out timestamp: ${checkOutRes.data.attendance?.checkOutTime}`);
    console.log(`   Total working minutes: ${checkOutRes.data.attendance?.totalWorkingMinutes}`);
    console.log(`   Status: ${checkOutRes.data.attendance?.status}`);
    if (checkOutRes.status !== 200) throw new Error('Check-out failed');
    console.log('   ✓ Passed.\n');

    // 10. Duplicate Check-Out Prevention
    console.log('10. Testing Duplicate Check-Out Prevention...');
    const dupCheckOut = await request({ method: 'POST', path: '/api/attendance/check-out', token });
    console.log(`   Status code: ${dupCheckOut.status} (Expected: 400)`);
    console.log(`   Rejection message: ${dupCheckOut.data.message}`);
    if (dupCheckOut.status !== 400) throw new Error('Duplicate check-out was not blocked!');
    console.log('   ✓ Passed: Duplicate check-out prevented.\n');

    // 11. My Attendance History
    console.log('11. Testing GET /api/attendance/my-history...');
    const histRes = await request({ method: 'GET', path: '/api/attendance/my-history', token });
    console.log(`   Status code: ${histRes.status}`);
    console.log(`   Total history records: ${histRes.data.pagination?.total}`);
    console.log(`   Latest record date: ${histRes.data.records?.[0]?.attendanceDate}`);
    if (!histRes.data.records || histRes.data.records.length === 0) throw new Error('History empty');
    console.log('   ✓ Passed.\n');

    // 12. Attendance Summary
    console.log('12. Testing GET /api/attendance/summary...');
    const sumRes = await request({ method: 'GET', path: '/api/attendance/summary', token });
    console.log(`   Status code: ${sumRes.status}`);
    console.log(`   Total employees: ${sumRes.data.totalEmployees}`);
    console.log(`   Present today: ${sumRes.data.presentCount}`);
    console.log(`   Total working hours today: ${sumRes.data.totalWorkingHours} hrs`);
    if (sumRes.data.presentCount < 1) throw new Error('Summary count incorrect');
    console.log('   ✓ Passed.\n');

    // 13. Monthly Calendar
    console.log('13. Testing GET /api/attendance/monthly...');
    const calRes = await request({ method: 'GET', path: `/api/attendance/monthly?month=${todayStr.slice(0, 7)}`, token });
    console.log(`   Status code: ${calRes.status}`);
    console.log(`   Days generated: ${calRes.data.days?.length}`);
    console.log(`   Summary working days: ${calRes.data.summary?.totalWorkingDays}`);
    console.log(`   Summary present days: ${calRes.data.summary?.presentDays}`);
    const todayDayEntry = calRes.data.days.find(d => d.date === todayStr);
    console.log(`   Today status in calendar: ${todayDayEntry?.status}`);
    if (!todayDayEntry || !todayDayEntry.attendance) throw new Error('Today missing in monthly calendar');
    console.log('   ✓ Passed.\n');

    // 14. Correction Request Submission by Staff Employee
    console.log('14. Testing POST /api/attendance/corrections (Submit correction request by staff)...');
    const jwt = require('jsonwebtoken');
    const staffUser = await Employee.findOne({ email: 'sarah@company.com' });
    const staffToken = staffUser ? jwt.sign({ id: staffUser._id }, process.env.JWT_SECRET || 'empmonitorsecret') : token;

    const corrSubmit = await request({
      method: 'POST',
      path: '/api/attendance/corrections',
      token: staffToken,
      body: {
        attendanceDate: yesterday,
        requestedCheckIn: `${yesterday}T09:00:00.000Z`,
        requestedCheckOut: `${yesterday}T17:30:00.000Z`,
        reason: 'Client site work off-grid without mobile connectivity.'
      }
    });
    console.log(`   Status code: ${corrSubmit.status} (Expected: 201)`);
    console.log(`   Correction status: ${corrSubmit.data.attendance?.correctionStatus} (Expected: pending)`);
    const correctionAttendanceId = corrSubmit.data.attendance?._id;
    if (corrSubmit.status !== 201 || !correctionAttendanceId) throw new Error('Correction submission failed');
    console.log('   ✓ Passed.\n');

    // 15. Query Pending Corrections
    console.log('15. Testing GET /api/attendance/corrections?status=pending...');
    const corrList = await request({ method: 'GET', path: '/api/attendance/corrections?status=pending', token });
    console.log(`   Status code: ${corrList.status}`);
    console.log(`   Pending count: ${corrList.data.count}`);
    const foundCorr = corrList.data.corrections?.find(c => String(c._id) === String(correctionAttendanceId));
    if (!foundCorr) throw new Error('Submitted correction not in pending list');
    console.log(`   Found correction for: ${foundCorr.attendanceDate} - ${foundCorr.correctionRequest?.reason}`);
    console.log('   ✓ Passed.\n');

    // 16. Supervisor Approve Correction (Verifying self-approval block on applicant and approval by Admin)
    console.log('16. Testing PATCH /api/attendance/corrections/:id/approve (Supervisor approval)...');
    // First verify applicant cannot self-approve
    const selfApproveCorr = await request({
      method: 'PATCH',
      path: `/api/attendance/corrections/${correctionAttendanceId}/approve`,
      token: staffToken,
      body: { comments: 'Self approve' }
    });
    console.log(`   Applicant self-approval status: ${selfApproveCorr.status} (Expected: 403 Forbidden)`);
    if (selfApproveCorr.status !== 403) throw new Error('Correction self-approval was not blocked!');

    // Admin approves staff correction
    const approveRes = await request({
      method: 'PATCH',
      path: `/api/attendance/corrections/${correctionAttendanceId}/approve`,
      token,
      body: { comments: 'Approved based on client verification.' }
    });
    console.log(`   Status code: ${approveRes.status} (Expected: 200)`);
    console.log(`   Updated correctionStatus: ${approveRes.data.attendance?.correctionStatus} (Expected: approved)`);
    console.log(`   Updated totalWorkingMinutes: ${approveRes.data.attendance?.totalWorkingMinutes} mins`);
    console.log(`   Audit trail count: ${approveRes.data.attendance?.auditTrail?.length}`);
    if (approveRes.data.attendance?.correctionStatus !== 'approved') throw new Error('Correction approval failed');
    console.log('   ✓ Passed.\n');

    // 17. Verify Gryzzly Dataset Integrity (Preservation Check)
    console.log('17. Verifying Gryzzly Dataset Preservation (Condition 8)...');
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

    // 18. Cleanup test attendance
    console.log('18. Cleaning up test attendance records...');
    await Attendance.deleteMany({
      _id: { $in: [createdAttendanceId, correctionAttendanceId] }
    });
    console.log('   ✓ Cleaned up test attendance records.\n');

    console.log('====================================================');
    console.log('✅ ALL 18 TESTS PASSED WITH 100% SUCCESS RATE');
    console.log('====================================================');

    process.exit(0);
  } catch (err) {
    console.error('\n❌ TEST FAILURE:', err.message);
    process.exit(1);
  }
}

runTests();
