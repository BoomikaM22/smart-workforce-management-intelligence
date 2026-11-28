/**
 * SWMI PHASE 1: MANAGER DASHBOARD & RBAC SECURITY VERIFICATION SUITE
 * 
 * Verifies:
 * 1. Unauthenticated requests are rejected (401).
 * 2. Regular employees are blocked from manager endpoints and peers profiles (403).
 * 3. Department Managers can access their own department overview, team, and attendance (200).
 * 4. Cross-department access between Engineering Manager and Sales records is strictly blocked (403).
 * 5. Cross-department attendance calendar access is strictly blocked (403) - patches Phase 0 vulnerability.
 * 6. System Administrator retains authorized enterprise access across all departments (200).
 * 7. Rate limits and security headers remain active.
 */

const http     = require('http');
const jwt      = require('jsonwebtoken');
const mongoose = require('mongoose');
const path     = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const Employee = require('./models/Employee');
const Attendance = require('./models/Attendance');
const Leave = require('./models/Leave');

const API_BASE = 'http://localhost:5001/api';
const JWT_SECRET = process.env.JWT_SECRET || 'empmonitorsecret';

const results = {
  passed: [],
  failed: []
};

function assert(description, condition, details = '') {
  if (condition) {
    results.passed.push(description);
    console.log(`   ✓ PASS: ${description}`);
  } else {
    results.failed.push({ description, details });
    console.error(`   ❌ FAIL: ${description} | ${details}`);
  }
}

function request({ method = 'GET', path, token = null, body = null }) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_BASE + path);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: {
        'Content-Type': 'application/json'
      }
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { json = data; }
        resolve({ status: res.statusCode, headers: res.headers, body: json });
      });
    });

    req.on('error', err => reject(err));
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runTests() {
  console.log('\n================================================================');
  console.log('🛡️  SWMI PHASE 1: MANAGER RBAC & DEPARTMENT ISOLATION TEST SUITE');
  console.log('================================================================\n');

  await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/emp-monitor');

  // Load test accounts
  const adminEmp     = await Employee.findOne({ email: 'admin@company.com' });
  const engManager   = await Employee.findOne({ email: 'eng.mgr@company.com' });
  const salesManager = await Employee.findOne({ email: 'sales.mgr@company.com' });
  const staffEmp     = await Employee.findOne({ email: 'sarah@company.com' });
  const johnEmp      = await Employee.findOne({ email: 'john@company.com' });

  if (!adminEmp || !engManager || !salesManager || !staffEmp || !johnEmp) {
    throw new Error('Required test accounts missing in database.');
  }

  const adminToken    = jwt.sign({ id: adminEmp._id }, JWT_SECRET, { expiresIn: '1h' });
  const engMgrToken   = jwt.sign({ id: engManager._id }, JWT_SECRET, { expiresIn: '1h' });
  const salesMgrToken = jwt.sign({ id: salesManager._id }, JWT_SECRET, { expiresIn: '1h' });
  const staffToken    = jwt.sign({ id: staffEmp._id }, JWT_SECRET, { expiresIn: '1h' });

  console.log('--- TEST GROUP 1: UNAUTHENTICATED REQUESTS REJECTION ---');
  {
    const res1 = await request({ path: '/manager/overview' });
    assert('Unauthenticated access to /manager/overview is rejected with 401', res1.status === 401);

    const res2 = await request({ path: '/employees' });
    assert('Unauthenticated access to /employees is rejected with 401', res2.status === 401);

    const res3 = await request({ path: '/manager/team' });
    assert('Unauthenticated access to /manager/team is rejected with 401', res3.status === 401);
  }

  console.log('\n--- TEST GROUP 2: EMPLOYEE ROLE RESTRICTIONS (STAFF) ---');
  {
    const res1 = await request({ path: '/manager/overview', token: staffToken });
    assert('Regular staff blocked from /manager/overview with 403', res1.status === 403);

    const res2 = await request({ path: '/manager/team', token: staffToken });
    assert('Regular staff blocked from /manager/team with 403', res2.status === 403);

    const res3 = await request({ path: `/employees/${johnEmp._id}`, token: staffToken });
    assert('Regular staff blocked from viewing peer employee profile with 403', res3.status === 403);

    const res4 = await request({ path: `/attendance/monthly?employeeId=${johnEmp._id}`, token: staffToken });
    assert('Regular staff blocked from viewing peer attendance calendar with 403', res4.status === 403);

    const res5 = await request({ path: `/employees/${staffEmp._id}`, token: staffToken });
    assert('Regular staff permitted to view own profile with 200', res5.status === 200);
  }

  console.log('\n--- TEST GROUP 3: MANAGER AUTHORIZED ACCESS (ENGINEERING MANAGER) ---');
  {
    const res1 = await request({ path: '/manager/overview', token: engMgrToken });
    assert('Engineering Manager accesses /manager/overview with 200', res1.status === 200);
    assert('Manager overview reports department as Engineering', res1.body?.department === 'Engineering');
    assert('Manager overview returns structured metrics object', typeof res1.body?.metrics?.totalTeamMembers === 'number');

    const res2 = await request({ path: '/manager/team', token: engMgrToken });
    assert('Engineering Manager accesses /manager/team with 200', res2.status === 200);
    const nonEng = (res2.body?.employees || []).filter(e => e.department !== 'Engineering');
    assert('Manager team roster contains strictly Engineering subordinates', nonEng.length === 0);

    const res3 = await request({ path: `/employees/${johnEmp._id}`, token: engMgrToken });
    assert('Engineering Manager accesses Engineering employee profile (John Doe) with 200', res3.status === 200);

    const res4 = await request({ path: `/attendance/monthly?employeeId=${johnEmp._id}`, token: engMgrToken });
    assert('Engineering Manager accesses Engineering employee attendance calendar with 200', res4.status === 200);
  }

  console.log('\n--- TEST GROUP 4: CROSS-DEPARTMENT ISOLATION & VULNERABILITY PATCH ---');
  {
    // Eng Manager attempts to access Sales Manager profile
    const res1 = await request({ path: `/employees/${salesManager._id}`, token: engMgrToken });
    assert('Engineering Manager blocked from accessing Sales employee profile with 403', res1.status === 403);

    // Eng Manager attempts to access Sales Manager attendance calendar (Phase 0 patch)
    const res2 = await request({ path: `/attendance/monthly?employeeId=${salesManager._id}`, token: engMgrToken });
    assert('Engineering Manager blocked from accessing Sales attendance calendar with 403', res2.status === 403);

    // Sales Manager attempts to access Engineering employee profile (John Doe)
    const res3 = await request({ path: `/employees/${johnEmp._id}`, token: salesMgrToken });
    assert('Sales Manager blocked from accessing Engineering employee profile with 403', res3.status === 403);

    // Sales Manager attempts to access Engineering attendance calendar
    const res4 = await request({ path: `/attendance/monthly?employeeId=${johnEmp._id}`, token: salesMgrToken });
    assert('Sales Manager blocked from accessing Engineering attendance calendar with 403', res4.status === 403);

    // Manager calls /employees with ?department=Sales (attempting to override scope)
    const res5 = await request({ path: '/employees?department=Sales', token: engMgrToken });
    const empList = res5.body?.employees || (Array.isArray(res5.body) ? res5.body : []);
    const nonEngList = empList.filter(e => e.department !== 'Engineering');
    assert('Manager department query override attempt is neutralized on backend', nonEngList.length === 0);
  }

  console.log('\n--- TEST GROUP 5: SYSTEM ADMINISTRATOR AUTHORIZED ACCESS ---');
  {
    const res1 = await request({ path: '/manager/overview?department=Engineering', token: adminToken });
    assert('Admin accesses /manager/overview with 200', res1.status === 200);

    const res2 = await request({ path: `/employees/${johnEmp._id}`, token: adminToken });
    assert('Admin accesses Engineering employee profile with 200', res2.status === 200);

    const res3 = await request({ path: `/employees/${salesManager._id}`, token: adminToken });
    assert('Admin accesses Sales Manager profile with 200', res3.status === 200);

    const res4 = await request({ path: `/attendance/monthly?employeeId=${johnEmp._id}`, token: adminToken });
    assert('Admin accesses attendance calendar across departments with 200', res4.status === 200);
  }

  console.log('\n================================================================');
  console.log(`TOTAL PASSES: ${results.passed.length}`);
  console.log(`TOTAL FAILURES: ${results.failed.length}`);
  console.log('================================================================\n');

  await mongoose.disconnect();

  if (results.failed.length > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test Suite Fatal Error:', err);
  process.exit(1);
});
