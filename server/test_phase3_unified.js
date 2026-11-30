/**
 * SWMI PHASE 3: COMPLETE UNIFIED PLATFORM VERIFICATION TEST SUITE
 * 
 * Comprehensive Verification:
 * 1. Dual-Token Authentication with httpOnly cookie rotation and token-reuse breach protection.
 * 2. Authenticated Socket.IO telemetry and unauthorized connection rejection.
 * 3. Real-time NotificationLog event dispatch and API retrieval.
 * 4. Task creation with ML predicted duration inference and variance windows.
 * 5. Comprehensive AuditLog collection and role-based audit trail queries.
 * 6. Non-regression of Phase 1 Manager RBAC & department boundaries (24 assertions).
 * 7. Non-regression of Phase 2 ML Microservice, Gateway, and 14 Temporal Leakage Tests (57 assertions).
 */

const http     = require('http');
const jwt      = require('jsonwebtoken');
const mongoose = require('mongoose');
const path     = require('path');
const { io: ClientSocket } = require(path.resolve(__dirname, '../client/node_modules/socket.io-client'));
const { execSync } = require('child_process');

require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const Employee        = require('./models/Employee');
const Task            = require('./models/Task');
const Leave           = require('./models/Leave');
const LeavePolicy     = require('./models/LeavePolicy');
const NotificationLog = require('./models/NotificationLog');
const AuditLog        = require('./models/AuditLog');

const NODE_API_BASE = 'http://127.0.0.1:5001/api';
const FASTAPI_BASE  = 'http://127.0.0.1:8000';
const JWT_SECRET    = process.env.JWT_SECRET || 'empmonitorsecret';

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

function httpRequest({ url, method = 'GET', token = null, cookie = null, body = null }) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (cookie) headers['Cookie'] = cookie;

    const req = http.request({
      hostname: parsedUrl.hostname,
      port: parsedUrl.port,
      path: parsedUrl.pathname + parsedUrl.search,
      method,
      headers
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { json = data; }
        resolve({
          status: res.statusCode,
          headers: res.headers,
          cookies: res.headers['set-cookie'] || [],
          body: json
        });
      });
    });

    req.on('error', err => reject(err));
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runTests() {
  console.log('\n================================================================');
  console.log('🌟 SWMI PHASE 3: COMPLETE UNIFIED VERIFICATION SUITE');
  console.log('================================================================\n');

  await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/emp-monitor');

  // Verify core accounts exist
  const adminEmp     = await Employee.findOne({ email: 'admin@company.com' });
  const engManager   = await Employee.findOne({ email: 'eng.mgr@company.com' });
  const salesManager = await Employee.findOne({ email: 'sales.mgr@company.com' });
  const johnEmp      = await Employee.findOne({ email: 'john@company.com' });
  const sarahEmp     = await Employee.findOne({ email: 'sarah@company.com' });

  if (!adminEmp || !engManager || !salesManager || !johnEmp || !sarahEmp) {
    throw new Error('Mandatory test accounts missing in MongoDB emp-monitor.');
  }

  // ─────────────────────────────────────────────────────────────
  console.log('--- TEST GROUP 1: DUAL-TOKEN AUTHENTICATION & REFRESH ROTATION ---');
  let authCookie = null;
  let accessToken = null;
  let rotatedCookie = null;
  let rotatedAccessToken = null;

  {
    // 1. Login with credentials
    const loginRes = await httpRequest({
      url: `${NODE_API_BASE}/auth/login`,
      method: 'POST',
      body: { email: 'admin@company.com', password: 'password123' }
    });

    assert('Login returns 200 OK', loginRes.status === 200);
    assert('Login response returns access token', !!loginRes.body?.token);
    assert('Login response includes user profile details', loginRes.body?.user?.email === 'admin@company.com');

    // Verify access token lifetime is short (~15 min)
    accessToken = loginRes.body.token;
    const decodedAccess = jwt.decode(accessToken);
    const accessTtlSec = decodedAccess.exp - decodedAccess.iat;
    assert('Access token has short expiration (~15 min / 900s)', accessTtlSec >= 800 && accessTtlSec <= 1000);

    // Verify httpOnly refresh cookie
    const setCookies = loginRes.cookies;
    const refreshCookieStr = setCookies.find(c => c.startsWith('refreshToken='));
    assert('Login sets httpOnly refreshToken cookie', !!refreshCookieStr && refreshCookieStr.includes('HttpOnly'));

    if (refreshCookieStr) {
      authCookie = refreshCookieStr.split(';')[0];
    }

    // 2. Access protected route with access token
    const testRes = await httpRequest({
      url: `${NODE_API_BASE}/employees/audit-logs`,
      token: accessToken
    });
    assert('Protected route accessible with access token (200 OK)', testRes.status === 200);

    // 3. Refresh token rotation
    const refreshRes = await httpRequest({
      url: `${NODE_API_BASE}/auth/refresh`,
      method: 'POST',
      cookie: authCookie
    });

    assert('Token refresh with valid cookie returns 200 OK', refreshRes.status === 200);
    assert('Token refresh issues new access token', !!refreshRes.body?.token && refreshRes.body.token !== accessToken);
    rotatedAccessToken = refreshRes.body.token;

    const newCookies = refreshRes.cookies;
    const newRefreshStr = newCookies.find(c => c.startsWith('refreshToken='));
    assert('Token refresh rotates and issues new httpOnly refreshToken cookie', !!newRefreshStr && newRefreshStr.includes('HttpOnly'));
    if (newRefreshStr) {
      rotatedCookie = newRefreshStr.split(';')[0];
    }

    // 4. Token Reuse Protection: Attempting to reuse old refresh token
    const reuseRes = await httpRequest({
      url: `${NODE_API_BASE}/auth/refresh`,
      method: 'POST',
      cookie: authCookie // Old already-consumed token
    });
    assert('Reusing consumed refresh token triggers breach rejection (403 Forbidden)', reuseRes.status === 403);
    assert('Breach error message specifies invalid/reused token', reuseRes.body?.message?.includes('reused'));

    // 5. Logout
    const logoutRes = await httpRequest({
      url: `${NODE_API_BASE}/auth/logout`,
      method: 'POST',
      token: rotatedAccessToken,
      cookie: rotatedCookie
    });
    assert('Logout returns 200 OK', logoutRes.status === 200);
    assert('Logout clears refreshToken cookie', logoutRes.cookies.some(c => c.includes('refreshToken=;')));
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 2: SOCKET.IO AUTHENTICATED TELEMETRY ---');
  {
    const adminToken = jwt.sign({ id: adminEmp._id }, JWT_SECRET, { expiresIn: '1h' });

    // 1. Unauthenticated socket connection attempt should fail
    const unauthConnected = await new Promise((resolve) => {
      const badSocket = ClientSocket('http://127.0.0.1:5001', {
        transports: ['websocket'],
        timeout: 3000,
        reconnection: false
      });
      badSocket.on('connect', () => { badSocket.disconnect(); resolve(true); });
      badSocket.on('connect_error', () => { badSocket.disconnect(); resolve(false); });
    });
    assert('Unauthenticated Socket.IO connection is rejected', unauthConnected === false);

    // 2. Authenticated socket connection succeeds
    const authConnected = await new Promise((resolve) => {
      const goodSocket = ClientSocket('http://127.0.0.1:5001', {
        auth: { token: adminToken },
        transports: ['websocket'],
        timeout: 4000,
        reconnection: false
      });
      goodSocket.on('connect', () => { goodSocket.disconnect(); resolve(true); });
      goodSocket.on('connect_error', (e) => { goodSocket.disconnect(); resolve(false); });
    });
    assert('Authenticated Socket.IO connection with valid JWT succeeds', authConnected === true);
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 3: REAL-TIME NOTIFICATION DISPATCH & QUERY ---');
  const engMgrToken = jwt.sign({ id: engManager._id }, JWT_SECRET, { expiresIn: '1h' });
  const johnToken   = jwt.sign({ id: johnEmp._id }, JWT_SECRET, { expiresIn: '1h' });
  const adminToken  = jwt.sign({ id: adminEmp._id }, JWT_SECRET, { expiresIn: '1h' });

  {
    // 1. Fetch real notifications from database
    const notifRes = await httpRequest({
      url: `${NODE_API_BASE}/notifications`,
      token: engMgrToken
    });
    assert('GET /api/notifications returns 200 OK', notifRes.status === 200);
    assert('Notifications response is an array from MongoDB NotificationLog', Array.isArray(notifRes.body));

    // 2. Submit a leave application which triggers notification
    const policy = await LeavePolicy.findOne({ name: 'Sick Leave', active: true }) || await LeavePolicy.findOne({ active: true });
    if (policy) {
      // Clean up previous test leave application to allow repeatable idempotent test execution
      await Leave.deleteMany({
        employee: johnEmp._id,
        $or: [
          { reason: 'Phase 3 Automated Verification Leave' },
          { startDate: { $lte: new Date('2026-12-08T23:59:59.999Z') }, endDate: { $gte: new Date('2026-12-08T00:00:00.000Z') } }
        ]
      });

      const applyRes = await httpRequest({
        url: `${NODE_API_BASE}/leaves/apply`,
        method: 'POST',
        token: johnToken,
        body: {
          leavePolicyId: policy._id,
          startDate: '2026-12-08',
          endDate: '2026-12-08',
          reason: 'Phase 3 Automated Verification Leave'
        }
      });
      assert('Leave application successfully created (201 Created)', applyRes.status === 201);

      // Verify a NotificationLog entry was persisted
      const recentNotif = await NotificationLog.findOne({
        employee: johnEmp._id,
        notificationType: 'leave_application'
      }).sort({ sentAt: -1 });

      assert('NotificationLog document was persisted in MongoDB', !!recentNotif);
      assert('NotificationLog matches leave applicant', recentNotif?.employeeName === 'John Doe');
    }
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 4: ML-OVERLAID TASK CREATION & INFERENCE ---');
  {
    // Create task with plannedHours
    const createTaskRes = await httpRequest({
      url: `${NODE_API_BASE}/tasks`,
      method: 'POST',
      token: engMgrToken,
      body: {
        title: 'Phase 3 AI Overlay Benchmark Task',
        project: 'PROJ-TEST-SUITE',
        plannedHours: 12,
        priority: 'high',
        assignedTo: johnEmp._id
      }
    });

    assert('POST /api/tasks returns 201 Created', createTaskRes.status === 201, createTaskRes.body?.message || ('Status: ' + createTaskRes.status));
    assert('Task response contains mlPredictedHours from FastAPI microservice', 
      createTaskRes.body?.mlPredictedHours !== undefined && createTaskRes.body?.mlPredictedHours > 0);
    assert('Task response includes mlPlanningWindow variance array', 
      Array.isArray(createTaskRes.body?.mlPlanningWindow) && createTaskRes.body.mlPlanningWindow.length === 2);
    assert('Task identifies ML champion model', 
      createTaskRes.body?.mlPredictionModel?.includes('HistGradientBoosting'));
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 5: COMPREHENSIVE AUDIT TRAIL LOGGING ---');
  {
    // Verify AuditLog records exist
    const auditCount = await AuditLog.countDocuments();
    assert('AuditLog collection contains verified audit records in MongoDB', auditCount > 0);

    // Query audit logs as Administrator
    const adminAuditRes = await httpRequest({
      url: `${NODE_API_BASE}/employees/audit-logs?limit=10`,
      token: adminToken
    });
    assert('Administrator can query /api/employees/audit-logs (200 OK)', adminAuditRes.status === 200);
    assert('Audit log query returns structured logs array and total count', 
      Array.isArray(adminAuditRes.body?.logs) && adminAuditRes.body?.total > 0);
    assert('Audit log records record actorName and action', 
      !!adminAuditRes.body?.logs[0]?.actorName && !!adminAuditRes.body?.logs[0]?.action);

    // Department isolation: Manager query
    const mgrAuditRes = await httpRequest({
      url: `${NODE_API_BASE}/employees/audit-logs?limit=10`,
      token: engMgrToken
    });
    assert('Department Manager can query /api/employees/audit-logs (200 OK)', mgrAuditRes.status === 200);
    // Non-admin logs must not contain other departments
    const hasOtherDept = mgrAuditRes.body?.logs?.some(l => l.department && l.department !== 'Engineering' && String(l.actor) !== String(engManager._id));
    assert('Manager audit query is strictly scoped to own department / own actions', !hasOtherDept);
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 6: NON-REGRESSION OF PHASE 1 MANAGER RBAC ---');
  {
    const rbacOutput = execSync('PATH="/Users/padmanaban/.nvm/versions/node/v20.20.1/bin:$PATH" node server/test_phase1_manager_rbac.js', {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf-8'
    });
    assert('Phase 1 Manager RBAC suite executes with 24/24 passes', rbacOutput.includes('TOTAL PASSES: 24') && rbacOutput.includes('TOTAL FAILURES: 0'));
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 7: NON-REGRESSION OF PHASE 2 ML & 14 TEMPORAL UNIT TESTS ---');
  {
    const mlOutput = execSync('PATH="/Users/padmanaban/.nvm/versions/node/v20.20.1/bin:$PATH" node server/test_phase2_ml.js', {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf-8'
    });
    assert('Phase 2 ML Integration & Temporal Invariance suite executes with 57/57 passes', 
      mlOutput.includes('Total Passed: 57') && mlOutput.includes('Total Failed: 0'));
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n================================================================');
  console.log(`📊 PHASE 3 VERIFICATION SUMMARY:`);
  console.log(`   Total Passed: ${results.passed.length}`);
  console.log(`   Total Failed: ${results.failed.length}`);
  console.log('================================================================\n');

  await mongoose.disconnect();

  if (results.failed.length > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch(err => {
  console.error('Fatal Phase 3 test runner error:', err);
  process.exit(1);
});
