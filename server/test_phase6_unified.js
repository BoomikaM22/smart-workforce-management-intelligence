/**
 * SWMI PHASE 6: UNIFIED SECURITY REMEDIATION & HARDENING TEST SUITE
 *
 * Strictly isolated to 'emp-monitor-test' on dedicated port 5097.
 * Includes Production Database Zero-Mutation Guard on 'emp-monitor'.
 */

const http = require('http');
const fs = require('fs');
const mongoose = require('mongoose');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const Employee = require('./models/Employee');
const Task = require('./models/Task');
const { signAccessToken } = require('./config/jwtConfig');

const TEST_PORT = process.env.TEST_PHASE6_PORT || 5097;
const TEST_DB_NAME = 'emp-monitor-test';
const TEST_MONGO_URI = process.env.TEST_MONGO_URI || `mongodb://localhost:27017/${TEST_DB_NAME}`;
const PROD_MONGO_URI = 'mongodb://localhost:27017/emp-monitor';

if (TEST_MONGO_URI.includes('/emp-monitor') && !TEST_MONGO_URI.includes('emp-monitor-test')) {
  console.error('\n❌ FATAL REJECTION: Phase 6 test suite MUST execute strictly against emp-monitor-test.');
  process.exit(1);
}

const NODE_BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const NODE_API_BASE = `${NODE_BASE_URL}/api`;

const results = { passed: [], failed: [] };

function assert(description, condition, details = '') {
  if (condition) {
    results.passed.push(description);
    console.log(`   ✓ PASS: ${description}`);
  } else {
    results.failed.push({ description, details });
    console.error(`   ❌ FAIL: ${description}${details ? ' | ' + details : ''}`);
  }
}

function httpRequest({ url, method = 'GET', token = null, cookie = null, body = null, headers = {} }) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const reqHeaders = { 'Content-Type': 'application/json', ...headers };
    if (token) reqHeaders['Authorization'] = `Bearer ${token}`;
    if (cookie) reqHeaders['Cookie'] = cookie;

    const req = http.request({
      hostname: parsedUrl.hostname,
      port: parsedUrl.port,
      path: parsedUrl.pathname + parsedUrl.search,
      method,
      headers: reqHeaders
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch { json = data; }
        resolve({
          status: res.statusCode,
          headers: res.headers,
          cookies: res.headers['set-cookie'] || [],
          body: json
        });
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function startTestServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.resolve(__dirname, 'server.js')], {
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        MONGO_URI: TEST_MONGO_URI,
        NODE_ENV: 'test',
        AI_PROVIDER: 'deterministic'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let started = false;
    const timeout = setTimeout(() => {
      if (!started) {
        child.kill('SIGTERM');
        reject(new Error('Timed out waiting for Phase 6 test server'));
      }
    }, 15000);

    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('EmpMonitor Server running') && !started) {
        started = true;
        clearTimeout(timeout);
        setTimeout(() => resolve(child), 300);
      }
    });

    child.stderr.on('data', (chunk) => {
      if (chunk.toString().includes('EADDRINUSE')) {
        clearTimeout(timeout);
        reject(new Error(`Port ${TEST_PORT} already in use`));
      }
    });
  });
}

async function getProductionDocumentCount() {
  const conn = await mongoose.createConnection(PROD_MONGO_URI).asPromise();
  try {
    const cols = await conn.db.listCollections().toArray();
    let total = 0;
    for (const c of cols) {
      total += await conn.db.collection(c.name).estimatedDocumentCount();
    }
    return total;
  } finally {
    await conn.close();
  }
}

async function runTests() {
  console.log('\n================================================================');
  console.log('🛡️  SWMI PHASE 6: UNIFIED SECURITY REMEDIATION TEST SUITE');
  console.log(`   Database Target : ${TEST_MONGO_URI} (ISOLATED)`);
  console.log(`   API Endpoint    : ${NODE_API_BASE}`);
  console.log('================================================================\n');

  let testServer = null;

  try {
    const prodCountBefore = await getProductionDocumentCount();
    console.log(`🔒 Production DB (emp-monitor) Pre-Test Count: ${prodCountBefore.toLocaleString()}\n`);

    await mongoose.connect(TEST_MONGO_URI);
    assert('Connected strictly to isolated test database', mongoose.connection.name === TEST_DB_NAME);

    const adminEmp = await Employee.findOne({ email: 'admin@company.com' });
    const engMgr = await Employee.findOne({ email: 'eng.mgr@company.com' });
    const salesMgr = await Employee.findOne({ email: 'sales.mgr@company.com' });
    const johnEmp = await Employee.findOne({ email: 'john@company.com' });
    const sarahEmp = await Employee.findOne({ email: 'sarah@company.com' });

    if (!adminEmp || !engMgr || !salesMgr || !johnEmp || !sarahEmp) {
      throw new Error('Required test fixtures missing in emp-monitor-test');
    }

    const johnTask = await Task.create({
      title: 'Phase 6 John Owned Task',
      assignedTo: johnEmp._id,
      assignedBy: engMgr._id,
      department: 'Engineering',
      priority: 'medium',
      status: 'pending',
      plannedHours: 4,
      externalId: 'p6_john_' + crypto.randomUUID()
    });

    const salesTask = await Task.create({
      title: 'Phase 6 Sales Dept Task',
      assignedTo: salesMgr._id,
      assignedBy: adminEmp._id,
      department: 'Sales',
      priority: 'high',
      status: 'pending',
      plannedHours: 6,
      externalId: 'p6_sales_' + crypto.randomUUID()
    });

    testServer = await startTestServer();
    console.log(`✅ Phase 6 test server listening on port ${TEST_PORT}\n`);

    const adminToken = signAccessToken({ id: adminEmp._id, role: 'admin', isAdmin: true });
    const engMgrToken = signAccessToken({ id: engMgr._id, role: 'Manager', department: 'Engineering' });
    const johnToken = signAccessToken({ id: johnEmp._id, role: 'Employee', department: 'Engineering' });
    const sarahToken = signAccessToken({ id: sarahEmp._id, role: 'Employee', department: 'Engineering' });

    // ── GROUP 1: F-501 TASK API AUTHORIZATION & MASS ASSIGNMENT ─────────────
    console.log('--- GROUP 1: F-501 TASK API AUTHORIZATION & MASS ASSIGNMENT ---');
    {
      const unauthUpdate = await httpRequest({
        url: `${NODE_API_BASE}/tasks/${johnTask._id}`,
        method: 'PUT',
        body: { status: 'in-progress' }
      });
      assert('Unauthenticated PUT /api/tasks/:id rejected (401)', unauthUpdate.status === 401);

      const invalidIdRes = await httpRequest({
        url: `${NODE_API_BASE}/tasks/not-a-valid-id`,
        method: 'PUT',
        token: adminToken,
        body: { status: 'in-progress' }
      });
      assert('Invalid task ID returns 400 Bad Request', invalidIdRes.status === 400);

      const notFoundRes = await httpRequest({
        url: `${NODE_API_BASE}/tasks/${new mongoose.Types.ObjectId()}`,
        method: 'PUT',
        token: adminToken,
        body: { status: 'in-progress' }
      });
      assert('Nonexistent task ID returns 404 Not Found', notFoundRes.status === 404);

      const sarahUpdateJohn = await httpRequest({
        url: `${NODE_API_BASE}/tasks/${johnTask._id}`,
        method: 'PUT',
        token: sarahToken,
        body: { status: 'in-progress' }
      });
      assert('Employee updating another employee task is rejected (403)', sarahUpdateJohn.status === 403);

      const johnProtectedField = await httpRequest({
        url: `${NODE_API_BASE}/tasks/${johnTask._id}`,
        method: 'PUT',
        token: johnToken,
        body: { priority: 'high', assignedTo: sarahEmp._id }
      });
      assert('Employee attempting to modify protected fields is rejected (403)', johnProtectedField.status === 403);

      const johnOperatorInj = await httpRequest({
        url: `${NODE_API_BASE}/tasks/${johnTask._id}`,
        method: 'PUT',
        token: johnToken,
        body: { status: 'in-progress', $set: { department: 'Sales' } }
      });
      assert('MongoDB operator injection in task update is blocked (400 or sanitized)', johnOperatorInj.status === 400 || (johnOperatorInj.status === 200 && johnOperatorInj.body?.department === 'Engineering'));

      const johnOwnUpdate = await httpRequest({
        url: `${NODE_API_BASE}/tasks/${johnTask._id}`,
        method: 'PUT',
        token: johnToken,
        body: { status: 'in-progress' }
      });
      assert('Employee can update own task permitted status field (200 OK)', johnOwnUpdate.status === 200 && johnOwnUpdate.body?.status === 'in-progress');

      const engMgrCrossDept = await httpRequest({
        url: `${NODE_API_BASE}/tasks/${salesTask._id}`,
        method: 'PUT',
        token: engMgrToken,
        body: { priority: 'low' }
      });
      assert('Engineering Manager cannot update Sales task (403)', engMgrCrossDept.status === 403);

      const engMgrOwnDept = await httpRequest({
        url: `${NODE_API_BASE}/tasks/${johnTask._id}`,
        method: 'PUT',
        token: engMgrToken,
        body: { priority: 'high', title: 'Updated by Eng Manager' }
      });
      assert('Manager can update permitted fields in own department (200 OK)', engMgrOwnDept.status === 200 && engMgrOwnDept.body?.priority === 'high');

      const adminUpdateSales = await httpRequest({
        url: `${NODE_API_BASE}/tasks/${salesTask._id}`,
        method: 'PUT',
        token: adminToken,
        body: { priority: 'medium' }
      });
      assert('Admin can update task across departments (200 OK)', adminUpdateSales.status === 200 && adminUpdateSales.body?.priority === 'medium');

      const sarahCompleteJohn = await httpRequest({
        url: `${NODE_API_BASE}/tasks/${johnTask._id}/complete`,
        method: 'PATCH',
        token: sarahToken
      });
      assert('Employee cannot complete another employee task (403)', sarahCompleteJohn.status === 403);

      const johnCompleteOwn = await httpRequest({
        url: `${NODE_API_BASE}/tasks/${johnTask._id}/complete`,
        method: 'PATCH',
        token: johnToken
      });
      assert('Employee can complete own assigned task (200 OK)', johnCompleteOwn.status === 200 && johnCompleteOwn.body?.status === 'completed');
    }

    // ── GROUP 2: F-502 LEGACY ANALYTICS RBAC & DEPARTMENT ISOLATION ─────────
    console.log('\n--- GROUP 2: F-502 LEGACY ANALYTICS RBAC & ISOLATION ---');
    {
      const unauthDash = await httpRequest({ url: `${NODE_API_BASE}/analytics/dashboard` });
      assert('Unauthenticated /api/analytics/dashboard rejected (401)', unauthDash.status === 401);

      const legacyPaths = ['/dashboard', '/departments', '/attendance', '/leaves', '/insights', '/export/report'];
      let allEmpRejected = true;
      for (const p of legacyPaths) {
        const r = await httpRequest({ url: `${NODE_API_BASE}/analytics${p}`, token: johnToken });
        if (r.status !== 403) allEmpRejected = false;
      }
      assert('Regular employee is rejected (403) from all 6 legacy analytics endpoints', allEmpRejected);

      let allCrossDeptRejected = true;
      for (const p of legacyPaths) {
        const r = await httpRequest({ url: `${NODE_API_BASE}/analytics${p}?department=Sales`, token: engMgrToken });
        if (r.status !== 403) allCrossDeptRejected = false;
      }
      assert('Engineering Manager is rejected (403) when requesting Sales on all legacy analytics endpoints', allCrossDeptRejected);

      const mgrDeptRes = await httpRequest({ url: `${NODE_API_BASE}/analytics/departments`, token: engMgrToken });
      const onlyEngDept = (mgrDeptRes.body?.departments || []).every(d => d.department === 'Engineering');
      assert('Manager /api/analytics/departments returns only own department data', mgrDeptRes.status === 200 && onlyEngDept);

      const mgrReportRes = await httpRequest({ url: `${NODE_API_BASE}/analytics/export/report`, token: engMgrToken });
      assert('Manager /api/analytics/export/report is scoped to own department', mgrReportRes.status === 200 && mgrReportRes.body?.report?.reportScope?.department === 'Engineering');

      const adminDeptRes = await httpRequest({ url: `${NODE_API_BASE}/analytics/departments`, token: adminToken });
      assert('Admin /api/analytics/departments succeeds organization-wide (200 OK)', adminDeptRes.status === 200 && Array.isArray(adminDeptRes.body?.departments));
    }

    // ── GROUP 3: F-503 FRONTEND FALLBACK REMOVAL & F-504/505/506 HARDENING ───
    console.log('\n--- GROUP 3: F-503/504/505/506 SECURITY HARDENING ---');
    {
      const dashSrc = fs.readFileSync(path.resolve(__dirname, '../client/src/pages/Dashboard.js'), 'utf8');
      const taskListSrc = fs.readFileSync(path.resolve(__dirname, '../client/src/pages/TaskList.js'), 'utf8');
      const hasHardcodedDemo = /20561|11329|717470|4446669|628466|89004/.test(dashSrc + taskListSrc);
      assert('Dashboard.js and TaskList.js contain zero hardcoded demonstration KPI numbers', !hasHardcodedDemo);

      const rateCheckRes = await httpRequest({ url: `${NODE_API_BASE}/health` });
      assert('API responses include rate-limit headers', !!rateCheckRes.headers['x-ratelimit-limit']);

      // F-505: Verify login + parallel refresh stores NO raw replacementToken in MongoDB
      const loginRes = await httpRequest({
        url: `${NODE_API_BASE}/auth/login`,
        method: 'POST',
        body: { email: 'admin@company.com', password: 'password123' }
      });
      const authCookie = (loginRes.cookies.find(c => c.startsWith('refreshToken=')) || '').split(';')[0];
      const [rA, rB] = await Promise.all([
        httpRequest({ url: `${NODE_API_BASE}/auth/refresh`, method: 'POST', cookie: authCookie, headers: { Origin: 'http://localhost:3000' } }),
        httpRequest({ url: `${NODE_API_BASE}/auth/refresh`, method: 'POST', cookie: authCookie, headers: { Origin: 'http://localhost:3000' } })
      ]);
      const refreshedAdmin = await Employee.findById(adminEmp._id).lean();
      const anyRawReplacementToken = (refreshedAdmin.refreshTokens || []).some(t => !!t.replacementToken);
      const hasReplacementHash = (refreshedAdmin.refreshTokens || []).some(t => !!t.replacementHash);
      assert('Concurrent refresh succeeds cleanly without storing raw replacementToken JWTs in DB', rA.status === 200 && rB.status === 200 && !anyRawReplacementToken && hasReplacementHash);

      // F-506: validateEnv rejects 'empmonitorsecret' in production
      let envRejectedInsecure = false;
      try {
        execFileSync(process.execPath, ['-e', "require('./config/validateEnv')()"], {
          cwd: __dirname,
          env: { ...process.env, NODE_ENV: 'production', MONGO_URI: TEST_MONGO_URI, JWT_SECRET: 'empmonitorsecret' },
          stdio: 'pipe'
        });
      } catch {
        envRejectedInsecure = true;
      }
      assert('validateEnv rejects "empmonitorsecret" in production mode', envRejectedInsecure);
    }

    // Cleanup temporary Phase 6 tasks
    await Task.deleteMany({ _id: { $in: [johnTask._id, salesTask._id] } });

    // ── GROUP 4: PRODUCTION DB ZERO-MUTATION GUARD ────────────────────────────
    console.log('\n--- GROUP 4: PRODUCTION DATABASE ZERO-MUTATION GUARD ---');
    const prodCountAfter = await getProductionDocumentCount();
    console.log(`🔒 Production DB (emp-monitor) Post-Test Count: ${prodCountAfter.toLocaleString()}`);
    assert('emp-monitor document count remained 100% frozen during Phase 6 tests', prodCountAfter === prodCountBefore);

    console.log('\n================================================================');
    console.log('📊 PHASE 6 VERIFICATION SUMMARY:');
    console.log(`   Total Passed: ${results.passed.length}`);
    console.log(`   Total Failed: ${results.failed.length}`);
    console.log('================================================================\n');
  } finally {
    if (testServer) testServer.kill('SIGTERM');
    await mongoose.disconnect();
  }

  process.exit(results.failed.length > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error('Fatal Phase 6 test error:', err);
  process.exit(1);
});
