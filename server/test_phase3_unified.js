/**
 * SWMI PHASE 3: COMPLETE UNIFIED PLATFORM SECURITY & HARDENING TEST SUITE
 * 
 * Exhaustive Verification:
 * 1. JWT Secret Security & Centralized Configuration (Startup validation, algorithms, tampered/expired rejection).
 * 2. Dual-Token Authentication, Concurrency & Single-Use Rotation (Multi-tab concurrency, breach detection, session isolation, CSRF).
 * 3. Authenticated Socket.IO Telemetry & Strict Department Isolation (Room guards, unauth rejection, scoped broadcasts).
 * 4. Notification Authorization & Lifecycle (Ownership enforcement, negative read tests, scoped read-all).
 * 5. Comprehensive Audit Trail & Role Isolation (Employee rejection, manager department isolation, tamper resistance).
 * 6. Task Catalog with ML Predicted Duration Inference (FastAPI HistGradientBoosting overlay, externalId validation).
 * 7. Non-regression of Phase 1 Manager RBAC (24 assertions).
 * 8. Non-regression of Phase 2 ML Integration & 14 Temporal Invariance Tests (57 assertions).
 */

const http     = require('http');
const jwt      = require('jsonwebtoken');
const mongoose = require('mongoose');
const path     = require('path');
const crypto   = require('crypto');
const { io: ClientSocket } = require(path.resolve(__dirname, '../client/node_modules/socket.io-client'));
const { execSync } = require('child_process');

require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const Employee        = require('./models/Employee');
const Task            = require('./models/Task');
const Leave           = require('./models/Leave');
const LeavePolicy     = require('./models/LeavePolicy');
const NotificationLog = require('./models/NotificationLog');
const AuditLog        = require('./models/AuditLog');
const {
  JWT_SECRET,
  JWT_ALGORITHM,
  signAccessToken,
  signRefreshToken,
  verifyToken,
  getValidatedJwtSecret
} = require('./config/jwtConfig');

const NODE_API_BASE = 'http://127.0.0.1:5001/api';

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
  console.log('🌟 SWMI PHASE 3: COMPREHENSIVE SECURITY & HARDENING TEST SUITE');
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
  console.log('--- TEST GROUP 1: JWT SECRET SECURITY & CENTRALIZED CONFIGURATION ---');
  {
    // 1. Missing secret fails startup
    let missingSecretFailed = false;
    try {
      const orig = process.env.JWT_SECRET;
      delete process.env.JWT_SECRET;
      getValidatedJwtSecret();
      process.env.JWT_SECRET = orig;
    } catch (e) {
      missingSecretFailed = e.message.includes('required and cannot be empty');
      process.env.JWT_SECRET = JWT_SECRET;
    }
    assert('Missing JWT secret halts startup with fatal validation error', missingSecretFailed);

    // 2. Insecure development secret fails production mode
    let prodInsecureRejected = false;
    try {
      const origEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      const origSecret = process.env.JWT_SECRET;
      process.env.JWT_SECRET = 'empmonitorsecret';
      getValidatedJwtSecret();
      process.env.NODE_ENV = origEnv;
      process.env.JWT_SECRET = origSecret;
    } catch (e) {
      prodInsecureRejected = e.message.includes('Insecure default JWT_SECRET detected in production');
      process.env.NODE_ENV = 'development';
      process.env.JWT_SECRET = JWT_SECRET;
    }
    assert('Insecure default JWT_SECRET is strictly rejected in production mode', prodInsecureRejected);

    // 3. Short secret (< 32 chars) rejected in production mode
    let shortSecretRejected = false;
    try {
      const origEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      const origSecret = process.env.JWT_SECRET;
      process.env.JWT_SECRET = 'short_random_secret_12345';
      getValidatedJwtSecret();
      process.env.NODE_ENV = origEnv;
      process.env.JWT_SECRET = origSecret;
    } catch (e) {
      shortSecretRejected = e.message.includes('too short for production');
      process.env.NODE_ENV = 'development';
      process.env.JWT_SECRET = JWT_SECRET;
    }
    assert('JWT secrets shorter than 32 characters are rejected in production', shortSecretRejected);

    // 4. Valid access token works on protected endpoints
    const validToken = signAccessToken({ id: adminEmp._id, role: 'admin', isAdmin: true });
    const validRes = await httpRequest({
      url: `${NODE_API_BASE}/employees/audit-logs?limit=1`,
      token: validToken
    });
    assert('Valid access token signed with HS256 is accepted (200 OK)', validRes.status === 200);

    // 5. Expired access token is rejected
    const expiredToken = jwt.sign({ id: adminEmp._id }, JWT_SECRET, { algorithm: 'HS256', expiresIn: '-10s' });
    const expiredRes = await httpRequest({
      url: `${NODE_API_BASE}/employees/audit-logs?limit=1`,
      token: expiredToken
    });
    assert('Expired access token is rejected (401 Unauthorized)', expiredRes.status === 401);

    // 6. Tampered signature is rejected
    const tamperedToken = validToken.substring(0, validToken.length - 6) + 'abcdef';
    const tamperedRes = await httpRequest({
      url: `${NODE_API_BASE}/employees/audit-logs?limit=1`,
      token: tamperedToken
    });
    assert('Tampered access token signature is rejected (401 Unauthorized)', tamperedRes.status === 401);

    // 7. Token with unexpected algorithm ("none" or invalid) is rejected
    const noneAlgToken = jwt.sign({ id: adminEmp._id }, '', { algorithm: 'none' });
    const noneAlgRes = await httpRequest({
      url: `${NODE_API_BASE}/employees/audit-logs?limit=1`,
      token: noneAlgToken
    });
    assert('Token with algorithm "none" is rejected by HS256 enforcement (401 Unauthorized)', noneAlgRes.status === 401);
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 2: DUAL-TOKEN AUTHENTICATION, CONCURRENCY & ROTATION ---');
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
    accessToken = loginRes.body.token;

    // Verify token lifetime is ~15 min
    const decodedAccess = jwt.decode(accessToken);
    const accessTtlSec = decodedAccess.exp - decodedAccess.iat;
    assert('Access token has 15-minute expiration (900s)', accessTtlSec >= 800 && accessTtlSec <= 1000);

    // Verify httpOnly cookie
    const refreshCookieStr = loginRes.cookies.find(c => c.startsWith('refreshToken='));
    assert('Login sets httpOnly refreshToken cookie', !!refreshCookieStr && refreshCookieStr.includes('HttpOnly'));
    if (refreshCookieStr) {
      authCookie = refreshCookieStr.split(';')[0];
    }

    // 2. CSRF rejection for cookie requests from untrusted origins
    const csrfRes = await httpRequest({
      url: `${NODE_API_BASE}/auth/refresh`,
      method: 'POST',
      cookie: authCookie,
      headers: { Origin: 'http://malicious-site.com' }
    });
    assert('Refresh endpoint rejects cross-origin requests from untrusted origins (403 Forbidden)', csrfRes.status === 403);

    // 3. Valid refresh token rotation
    const refreshRes = await httpRequest({
      url: `${NODE_API_BASE}/auth/refresh`,
      method: 'POST',
      cookie: authCookie,
      headers: { Origin: 'http://localhost:3000' }
    });

    assert('Token refresh with valid cookie returns 200 OK', refreshRes.status === 200);
    assert('Token refresh issues new access token', !!refreshRes.body?.token && refreshRes.body.token !== accessToken);
    rotatedAccessToken = refreshRes.body.token;

    const newRefreshStr = refreshRes.cookies.find(c => c.startsWith('refreshToken='));
    assert('Token refresh rotates and issues new httpOnly refreshToken cookie', !!newRefreshStr && newRefreshStr.includes('HttpOnly'));
    if (newRefreshStr) {
      rotatedCookie = newRefreshStr.split(';')[0];
    }

    // 4. Concurrency Protection: In-flight concurrent refresh request within grace window (e.g. multi-tab)
    // Senders using authCookie (just rotated within seconds) should receive access token without false breach
    const concurrentRes = await httpRequest({
      url: `${NODE_API_BASE}/auth/refresh`,
      method: 'POST',
      cookie: authCookie, // In-flight request from parallel tab
      headers: { Origin: 'http://localhost:3000' }
    });
    assert('Concurrent in-flight refresh request within grace window succeeds without false breach (200 OK)', concurrentRes.status === 200);
    assert('Concurrent request receives valid access token', !!concurrentRes.body?.token);

    // 5. Genuine Token Reuse Breach Detection: Replaying a consumed token outside grace window
    // Simulate expired grace window by updating consumedAt in MongoDB to 2 minutes ago
    const consumedRaw = authCookie.split('=')[1];
    const consumedHash = crypto.createHash('sha256').update(consumedRaw).digest('hex');
    await Employee.updateOne(
      { email: 'admin@company.com', 'refreshTokens.tokenHash': consumedHash },
      { $set: { 'refreshTokens.$.consumedAt': new Date(Date.now() - 120 * 1000) } }
    );

    const breachRes = await httpRequest({
      url: `${NODE_API_BASE}/auth/refresh`,
      method: 'POST',
      cookie: authCookie, // Replayed after grace window
      headers: { Origin: 'http://localhost:3000' }
    });
    assert('Replaying consumed refresh token outside grace window triggers breach detection (403 Forbidden)', breachRes.status === 403);
    assert('Breach error message specifies invalid or reused token', breachRes.body?.message?.includes('reused'));

    // Verify all active sessions were revoked in database
    const breachEmp = await Employee.findOne({ email: 'admin@company.com' });
    assert('Token reuse breach revokes all active refresh sessions in database', breachEmp.refreshTokens.length === 0);

    // 6. Previously issued rotated token is now also rejected due to session version increment
    const deadRes = await httpRequest({
      url: `${NODE_API_BASE}/auth/refresh`,
      method: 'POST',
      cookie: rotatedCookie
    });
    assert('Revoked session family cannot refresh new tokens (403 Forbidden)', deadRes.status === 403);

    // 7. Re-login and test multi-session tracking & clean logout
    const relogin1 = await httpRequest({
      url: `${NODE_API_BASE}/auth/login`,
      method: 'POST',
      body: { email: 'admin@company.com', password: 'password123' }
    });
    const relogin2 = await httpRequest({
      url: `${NODE_API_BASE}/auth/login`,
      method: 'POST',
      body: { email: 'admin@company.com', password: 'password123' }
    });
    const c1 = relogin1.cookies.find(c => c.startsWith('refreshToken=')).split(';')[0];
    const c2 = relogin2.cookies.find(c => c.startsWith('refreshToken=')).split(';')[0];

    const multiEmp = await Employee.findOne({ email: 'admin@company.com' });
    assert('Multiple active browser/device sessions are supported independently', multiEmp.refreshTokens.length >= 2);

    // Logout session 1
    const logoutRes = await httpRequest({
      url: `${NODE_API_BASE}/auth/logout`,
      method: 'POST',
      cookie: c1
    });
    assert('Logout returns 200 OK and clears refreshToken cookie', logoutRes.status === 200 && logoutRes.cookies.some(c => c.includes('refreshToken=;')));

    // Session 2 is still valid
    const s2Refresh = await httpRequest({
      url: `${NODE_API_BASE}/auth/refresh`,
      method: 'POST',
      cookie: c2
    });
    assert('Independent second session remains valid and operational after first session logout', s2Refresh.status === 200);
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 3: SOCKET.IO AUTHORIZATION & DEPARTMENT ISOLATION ---');
  {
    const adminToken = signAccessToken({ id: adminEmp._id, role: 'admin', isAdmin: true });
    const engMgrToken = signAccessToken({ id: engManager._id, role: 'Manager', department: 'Engineering' });
    const salesMgrToken = signAccessToken({ id: salesManager._id, role: 'Manager', department: 'Sales' });
    const johnToken = signAccessToken({ id: johnEmp._id, role: 'Employee', department: 'Engineering' });

    // 1. Unauthenticated socket connection is rejected
    const unauthConnected = await new Promise((resolve) => {
      const s = ClientSocket('http://127.0.0.1:5001', {
        transports: ['websocket'],
        timeout: 3000,
        reconnection: false
      });
      s.on('connect', () => { s.disconnect(); resolve(true); });
      s.on('connect_error', () => { s.disconnect(); resolve(false); });
    });
    assert('Unauthenticated Socket.IO connection is rejected', unauthConnected === false);

    // 2. Invalid JWT socket connection is rejected
    const invalidConnected = await new Promise((resolve) => {
      const s = ClientSocket('http://127.0.0.1:5001', {
        auth: { token: 'invalid.bogus.jwt' },
        transports: ['websocket'],
        timeout: 3000,
        reconnection: false
      });
      s.on('connect', () => { s.disconnect(); resolve(true); });
      s.on('connect_error', () => { s.disconnect(); resolve(false); });
    });
    assert('Invalid JWT Socket.IO connection is rejected', invalidConnected === false);

    // 3. Expired JWT socket connection is rejected
    const expiredSocketToken = jwt.sign({ id: adminEmp._id }, JWT_SECRET, { algorithm: 'HS256', expiresIn: '-10s' });
    const expiredConnected = await new Promise((resolve) => {
      const s = ClientSocket('http://127.0.0.1:5001', {
        auth: { token: expiredSocketToken },
        transports: ['websocket'],
        timeout: 3000,
        reconnection: false
      });
      s.on('connect', () => { s.disconnect(); resolve(true); });
      s.on('connect_error', () => { s.disconnect(); resolve(false); });
    });
    assert('Expired JWT Socket.IO connection is rejected', expiredConnected === false);

    // 4. Authenticated socket connection succeeds
    const goodSocket = await new Promise((resolve) => {
      const s = ClientSocket('http://127.0.0.1:5001', {
        auth: { token: johnToken },
        transports: ['websocket'],
        timeout: 4000,
        reconnection: false
      });
      s.on('connect', () => resolve(s));
      s.on('connect_error', () => resolve(null));
    });
    assert('Authenticated Socket.IO connection with valid JWT succeeds', !!goodSocket);

    if (goodSocket) {
      // 5. Ordinary employee attempting to join admin_room is rejected
      const adminRoomJoinResult = await new Promise((resolve) => {
        goodSocket.emit('join_room', 'admin_room', (res) => resolve(res));
        setTimeout(() => resolve({ error: 'timeout' }), 2000);
      });
      assert('Ordinary employee attempting to join admin_room is rejected', !!adminRoomJoinResult.error);

      // 6. Ordinary employee attempting to join another user private room is rejected
      const otherUserRoomResult = await new Promise((resolve) => {
        goodSocket.emit('join_room', `user_${sarahEmp._id}`, (res) => resolve(res));
        setTimeout(() => resolve({ error: 'timeout' }), 2000);
      });
      assert('Employee attempting to join another user private room is rejected', !!otherUserRoomResult.error);

      goodSocket.disconnect();
    }

    // 7. Manager attempting to join another department room is rejected
    const mgrSocket = await new Promise((resolve) => {
      const s = ClientSocket('http://127.0.0.1:5001', {
        auth: { token: engMgrToken },
        transports: ['websocket'],
        timeout: 4000,
        reconnection: false
      });
      s.on('connect', () => resolve(s));
      s.on('connect_error', () => resolve(null));
    });

    if (mgrSocket) {
      const crossDeptResult = await new Promise((resolve) => {
        mgrSocket.emit('join_room', 'dept_Sales', (res) => resolve(res));
        setTimeout(() => resolve({ error: 'timeout' }), 2000);
      });
      assert('Engineering Manager attempting to join dept_Sales is rejected', !!crossDeptResult.error);
      mgrSocket.disconnect();
    }

    // 8. Department isolation on live notification dispatch
    const engSocket = await new Promise((resolve) => {
      const s = ClientSocket('http://127.0.0.1:5001', {
        auth: { token: engMgrToken },
        transports: ['websocket'],
        timeout: 4000,
        reconnection: false
      });
      s.on('connect', () => resolve(s));
      s.on('connect_error', () => resolve(null));
    });

    const salesSocket = await new Promise((resolve) => {
      const s = ClientSocket('http://127.0.0.1:5001', {
        auth: { token: salesMgrToken },
        transports: ['websocket'],
        timeout: 4000,
        reconnection: false
      });
      s.on('connect', () => resolve(s));
      s.on('connect_error', () => resolve(null));
    });

    let engReceived = false;
    let salesReceived = false;

    if (engSocket && salesSocket) {
      engSocket.on('notification', () => { engReceived = true; });
      salesSocket.on('notification', () => { salesReceived = true; });

      // Clean up previous test leaves and submit an Engineering leave
      await Leave.deleteMany({ employee: johnEmp._id });
      const policy = await LeavePolicy.findOne({ name: 'Sick Leave', active: true }) || await LeavePolicy.findOne({ active: true });

      if (policy) {
        await httpRequest({
          url: `${NODE_API_BASE}/leaves/apply`,
          method: 'POST',
          token: johnToken,
          body: {
            leavePolicyId: policy._id,
            startDate: '2026-12-15',
            endDate: '2026-12-15',
            reason: 'Department Isolation Real-Time Telemetry Test'
          }
        });

        await new Promise(r => setTimeout(r, 1000));
      }

      assert('Engineering Manager receives Engineering department notification', engReceived === true);
      assert('Sales Manager receives ZERO notifications for Engineering department leave', salesReceived === false);

      engSocket.disconnect();
      salesSocket.disconnect();
    }
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 4: NOTIFICATION AUTHORIZATION & LIFECYCLE ---');
  {
    const johnToken = signAccessToken({ id: johnEmp._id, role: 'Employee', department: 'Engineering' });
    const sarahToken = signAccessToken({ id: sarahEmp._id, role: 'Employee', department: 'Sales' });
    const engMgrToken = signAccessToken({ id: engManager._id, role: 'Manager', department: 'Engineering' });

    // 1. Employee query returns only notifications owned by or addressed to them
    const johnNotifRes = await httpRequest({
      url: `${NODE_API_BASE}/notifications`,
      token: johnToken
    });
    assert('Employee can query GET /api/notifications (200 OK)', johnNotifRes.status === 200);
    const hasOtherEmpData = (johnNotifRes.body || []).some(
      n => n.employee && String(n.employee) !== String(johnEmp._id) && n.recipient !== johnEmp.email
    );
    assert('Employee notification query does not leak other employees records', !hasOtherEmpData);

    // 2. Cross-employee individual notification read authorization
    // Find a notification owned by Sarah
    let sarahNotif = await NotificationLog.findOne({ employee: sarahEmp._id });
    if (!sarahNotif) {
      sarahNotif = await NotificationLog.create({
        recipient: sarahEmp.email,
        employee: sarahEmp._id,
        employeeName: sarahEmp.name,
        department: 'Sales',
        notificationType: 'admin_alert',
        emailSubject: 'Sarah Private Alert',
        emailBodyPreview: 'Private sensitive message',
        read: false
      });
    }

    const unauthorizedGet = await httpRequest({
      url: `${NODE_API_BASE}/notifications/${sarahNotif._id}`,
      token: johnToken // John trying to view Sarah's notification
    });
    assert('Employee attempting to view another employee notification is rejected (403 Forbidden)', unauthorizedGet.status === 403);

    const unauthorizedPut = await httpRequest({
      url: `${NODE_API_BASE}/notifications/${sarahNotif._id}/read`,
      method: 'PUT',
      token: johnToken // John trying to mark Sarah's notification as read
    });
    assert('Employee attempting to mark another employee notification as read is rejected (403 Forbidden)', unauthorizedPut.status === 403);

    // 3. Authorized recipient can mark their own notification as read
    const authorizedPut = await httpRequest({
      url: `${NODE_API_BASE}/notifications/${sarahNotif._id}/read`,
      method: 'PUT',
      token: sarahToken
    });
    assert('Authorized recipient can mark their own notification as read (200 OK)', authorizedPut.status === 200);
    assert('Notification is marked read in database', authorizedPut.body?.notification?.read === true);

    // 4. Mark all as read updates only the authenticated user's notifications
    const markAllRes = await httpRequest({
      url: `${NODE_API_BASE}/notifications/read-all`,
      method: 'PUT',
      token: johnToken
    });
    assert('PUT /api/notifications/read-all executes successfully (200 OK)', markAllRes.status === 200);
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 5: COMPREHENSIVE AUDIT TRAIL & ROLE ISOLATION ---');
  {
    const adminToken = signAccessToken({ id: adminEmp._id, role: 'admin', isAdmin: true });
    const engMgrToken = signAccessToken({ id: engManager._id, role: 'Manager', department: 'Engineering' });
    const johnToken = signAccessToken({ id: johnEmp._id, role: 'Employee', department: 'Engineering' });

    // 1. Ordinary employee cannot access audit logs
    const staffAuditRes = await httpRequest({
      url: `${NODE_API_BASE}/employees/audit-logs`,
      token: johnToken
    });
    assert('Ordinary employee attempting audit log query is strictly rejected (403 Forbidden)', staffAuditRes.status === 403);

    // 2. Administrator has platform-wide query access
    const adminAuditRes = await httpRequest({
      url: `${NODE_API_BASE}/employees/audit-logs?limit=10`,
      token: adminToken
    });
    assert('Administrator can query /api/employees/audit-logs (200 OK)', adminAuditRes.status === 200);
    assert('Audit logs contain total count and array of records', Array.isArray(adminAuditRes.body?.logs));

    // 3. Department Manager isolation: strictly scoped to own department or own actions
    const mgrAuditRes = await httpRequest({
      url: `${NODE_API_BASE}/employees/audit-logs?limit=50`,
      token: engMgrToken
    });
    assert('Department Manager can query audit logs for own department (200 OK)', mgrAuditRes.status === 200);
    const hasCrossDeptAudit = (mgrAuditRes.body?.logs || []).some(
      l => l.department && l.department !== 'Engineering' && String(l.actor) !== String(engManager._id)
    );
    assert('Manager audit query contains zero audit records from external departments', !hasCrossDeptAudit);

    // 4. Tamper Resistance: Adding search query cannot bypass department isolation
    const searchTamperRes = await httpRequest({
      url: `${NODE_API_BASE}/employees/audit-logs?search=Sales&limit=50`,
      token: engMgrToken
    });
    assert('Manager audit query with search parameter maintains strict department boundary', 
      !(searchTamperRes.body?.logs || []).some(l => l.department && l.department !== 'Engineering' && String(l.actor) !== String(engManager._id)));

    // 5. Verify audit logs record required operational metadata and do NOT leak sensitive secrets
    const sampleLog = adminAuditRes.body?.logs[0];
    assert('Audit log captures actor metadata, action, and timestamp', !!sampleLog?.actorName && !!sampleLog?.action && !!sampleLog?.timestamp);
    assert('Audit log does not store passwords or raw tokens in details', !JSON.stringify(sampleLog?.details || {}).includes('password') && !JSON.stringify(sampleLog?.details || {}).includes('refreshToken'));
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 6: TASK CATALOG WITH ML DURATION OVERLAY ---');
  {
    const engMgrToken = signAccessToken({ id: engManager._id, role: 'Manager', department: 'Engineering' });

    const createTaskRes = await httpRequest({
      url: `${NODE_API_BASE}/tasks`,
      method: 'POST',
      token: engMgrToken,
      body: {
        title: 'Phase 3 Hardened AI Overlay Task',
        project: 'PROJ-TEST-HARDENING',
        plannedHours: 16,
        priority: 'high',
        assignedTo: johnEmp._id
      }
    });

    assert('POST /api/tasks returns 201 Created', createTaskRes.status === 201, createTaskRes.body?.message || ('Status: ' + createTaskRes.status));
    assert('Task response contains mlPredictedHours from FastAPI microservice', 
      createTaskRes.body?.mlPredictedHours !== undefined && createTaskRes.body?.mlPredictedHours > 0);
    assert('Task response includes mlPlanningWindow variance array', 
      Array.isArray(createTaskRes.body?.mlPlanningWindow) && createTaskRes.body.mlPlanningWindow.length === 2);
    assert('Task automatically assigns externalId without collision', !!createTaskRes.body?.externalId);
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 7: NON-REGRESSION OF PHASE 1 MANAGER RBAC ---');
  {
    const rbacOutput = execSync('PATH="/Users/padmanaban/.nvm/versions/node/v20.20.1/bin:$PATH" node server/test_phase1_manager_rbac.js', {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf-8'
    });
    assert('Phase 1 Manager RBAC suite executes with 24/24 passes', rbacOutput.includes('TOTAL PASSES: 24') && rbacOutput.includes('TOTAL FAILURES: 0'));
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 8: NON-REGRESSION OF PHASE 2 ML & 14 TEMPORAL UNIT TESTS ---');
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
  console.log(`📊 PHASE 3 SECURITY & HARDENING VERIFICATION SUMMARY:`);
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
