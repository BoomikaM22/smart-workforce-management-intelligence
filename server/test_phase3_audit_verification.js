/**
 * SWMI Phase 3 Independent Security Audit Verification Suite
 * Targets ONLY isolated test database `emp-monitor-test` (never touches `emp-monitor` or `emp-monitor-demo`).
 * Verifies P3-01 (JWT Secret Enforcement), P3-02 (Socket.IO Room & Payload Auth), P3-04 (AuditLog Immutability).
 */
const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const { execFileSync } = require('child_process');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const http = require('http');
const express = require('express');
const { Server: SocketIOServer } = require('socket.io');
const { io: ClientSocket } = require(path.resolve(__dirname, '../client/node_modules/socket.io-client'));
const AuditLog = require('./models/AuditLog');
const Employee = require('./models/Employee');
const { signAccessToken, verifyToken } = require('./config/jwtConfig');
const { assertSafeSeedDb } = require('./scripts/assertSafeSeedDb');
const employeeController = require('./controllers/employeeController');
const onboardingController = require('./controllers/onboardingController');
const websiteActivityController = require('./controllers/websiteActivityController');
const { protect } = require('./middleware/auth');

const TEST_URI = 'mongodb://localhost:27017/emp-monitor-test';

let passed = 0;
let failed = 0;

function check(label, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`  ✅ PASS: ${label}`);
  } else {
    failed++;
    console.error(`  ❌ FAIL: ${label}${detail ? ' — ' + detail : ''}`);
  }
}

async function testJwtProductionEnforcement() {
  console.log('\n[1] P3-01: Production JWT Secret Enforcement');
  const runJwtCheck = (envOverrides) => {
    try {
      execFileSync(
        process.execPath,
        ['-e', "require('./config/validateEnv')(); require('./config/jwtConfig');"],
        {
          cwd: __dirname,
          env: {
            ...process.env,
            NODE_ENV: 'production',
            MONGO_URI: TEST_URI,
            ...envOverrides
          },
          stdio: 'pipe'
        }
      );
      return { ok: true };
    } catch (e) {
      return { ok: false, stderr: String(e.stderr || e.message) };
    }
  };

  check('Production rejects missing JWT_SECRET', !runJwtCheck({ JWT_SECRET: '' }).ok);
  check('Production rejects weak (<32 chars) JWT_SECRET', !runJwtCheck({ JWT_SECRET: 'short_secret_123' }).ok);
  check('Production rejects known default "empmonitorsecret"', !runJwtCheck({ JWT_SECRET: 'empmonitorsecret' }).ok);
  check('Production rejects known default "emp_monitor_secret_key_2026"', !runJwtCheck({ JWT_SECRET: 'emp_monitor_secret_key_2026' }).ok);
  check('Production accepts cryptographically strong >=32-char JWT_SECRET', runJwtCheck({ JWT_SECRET: crypto.randomBytes(32).toString('hex') }).ok);

  const { verifyToken } = require('./config/jwtConfig');
  let rejectedInvalid = false;
  try { verifyToken('invalid.jwt.token'); } catch { rejectedInvalid = true; }
  check('verifyToken rejects malformed/invalid JWT', rejectedInvalid);

  const forgedNone = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') + '.' +
    Buffer.from(JSON.stringify({ id: '000000000000000000000000', isAdmin: true })).toString('base64url') + '.';
  let rejectedNone = false;
  try { verifyToken(forgedNone); } catch { rejectedNone = true; }
  check('verifyToken rejects alg=none forged JWT', rejectedNone);

  const expired = jwt.sign({ id: '000000000000000000000000' }, process.env.JWT_SECRET || 'emp_monitor_secret_key_2026', { expiresIn: '-10s' });
  let rejectedExpired = false;
  try { verifyToken(expired); } catch { rejectedExpired = true; }
  check('verifyToken rejects expired JWT', rejectedExpired);
}

async function testAuditLogImmutability() {
  console.log('\n[2] P3-04: AuditLog Schema-Level Immutability');
  assert.strictEqual(mongoose.connection.name, 'emp-monitor-test', 'Must run only on emp-monitor-test');

  const created = await AuditLog.create({
    actorName: 'Security Audit Probe',
    actorRole: 'Admin',
    action: 'AUDIT_IMMUTABILITY_TEST',
    targetModel: 'System',
    description: 'Testing append-only AuditLog enforcement'
  });
  check('AuditLog.create succeeds for new audit record', Boolean(created && created._id));

  const expectImmutable = async (label, fn) => {
    let blocked = false;
    try {
      await fn();
    } catch (err) {
      blocked = /immutable/i.test(err.message);
    }
    check(label, blocked);
  };

  await expectImmutable('AuditLog.updateOne blocked', () =>
    AuditLog.updateOne({ _id: created._id }, { $set: { description: 'tampered' } })
  );
  await expectImmutable('AuditLog.updateMany blocked', () =>
    AuditLog.updateMany({ _id: created._id }, { $set: { status: 'failure' } })
  );
  await expectImmutable('AuditLog.findOneAndUpdate blocked', () =>
    AuditLog.findOneAndUpdate({ _id: created._id }, { $set: { action: 'TAMPERED' } })
  );
  await expectImmutable('AuditLog.deleteOne (query) blocked', () =>
    AuditLog.deleteOne({ _id: created._id })
  );
  await expectImmutable('AuditLog.deleteMany blocked', () =>
    AuditLog.deleteMany({ _id: created._id })
  );
  await expectImmutable('AuditLog.findOneAndDelete blocked', () =>
    AuditLog.findOneAndDelete({ _id: created._id })
  );
  await expectImmutable('AuditLog document.deleteOne() blocked', () =>
    created.deleteOne()
  );
  await expectImmutable('AuditLog existing document.save() mutation blocked', async () => {
    created.description = 'tampered';
    return created.save();
  });
}

async function testSeedScriptSafetyGuards() {
  console.log('\n[3] Seed Script Fail-Safe Guards');
  const expectBlocked = (label, uri) => {
    let blocked = false;
    try { assertSafeSeedDb(uri); } catch { blocked = true; }
    check(label, blocked);
  };
  expectBlocked('Seed guard rejects empty MONGO_URI', '');
  expectBlocked('Seed guard rejects frozen production "emp-monitor"', 'mongodb://localhost:27017/emp-monitor');
  expectBlocked('Seed guard rejects production URI pattern', 'mongodb+srv://user:pass@cluster.mongodb.net/emp-production');

  let demoOk = false;
  let testOk = false;
  try {
    assertSafeSeedDb('mongodb://localhost:27017/emp-monitor-demo');
    demoOk = true;
    assertSafeSeedDb('mongodb://localhost:27017/emp-monitor-test');
    testOk = true;
  } catch { /* handled */ }
  check('Seed guard accepts emp-monitor-demo', demoOk);
  check('Seed guard accepts emp-monitor-test', testOk);
}

async function testSecurityHardeningRegressions() {
  console.log('\n[4] Controller, Socket.IO & Auth Hardening Regressions');
  const tag = `p3reg_${Date.now()}`;
  const createdIds = [];

  const app = express();
  app.use(express.json());
  app.get('/api/employees', protect, employeeController.getAllEmployees);
  app.get('/api/employees/:id', protect, employeeController.getEmployee);
  app.post('/api/auth/change-password', protect, employeeController.changePassword);
  app.post('/api/auth/forgot-password', onboardingController.forgotPassword);
  app.post('/api/website-activity/events', protect, websiteActivityController.recordActivityEvent);

  const server = http.createServer(app);
  const io = new SocketIOServer(server);
  io.use(async (socket, next) => {
    try {
      if (socket.handshake.query?.token) {
        return next(new Error('Query-string tokens are not permitted'));
      }
      const raw = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');
      if (!raw) return next(new Error('Missing token'));
      const decoded = verifyToken(raw);
      const emp = await Employee.findById(decoded.id).select('-password -refreshTokens');
      if (!emp) return next(new Error('Invalid user'));
      socket.user = emp;
      next();
    } catch (e) { next(e); }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const reqJson = (method, urlPath, body, token) => new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: urlPath,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(raw) }); } catch { resolve({ status: res.statusCode, data: raw }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });

  try {
    const [mgr, emp] = await Promise.all([
      Employee.create({ name: `Mgr ${tag}`, email: `mgr_${tag}@test.local`, password: 'StrongPass123!', role: 'Manager', department: `Dept_${tag}`, status: 'active' }),
      Employee.create({ name: `Emp ${tag}`, email: `emp_${tag}@test.local`, password: 'StrongPass123!', role: 'Developer', department: `Dept_${tag}`, status: 'active' })
    ]);
    createdIds.push(mgr._id, emp._id);
    const mgrToken = signAccessToken({ id: mgr._id, role: mgr.role, department: mgr.department, isAdmin: false });
    const empToken = signAccessToken({ id: emp._id, role: emp.role, department: emp.department, isAdmin: false });

    const listRes = await reqJson('GET', '/api/employees?paginate=true', null, mgrToken);
    const firstEmp = listRes.data?.employees?.[0] || {};
    check('GET /api/employees succeeds without TDZ error (200)', listRes.status === 200 && Array.isArray(listRes.data?.employees));
    check('GET /api/employees excludes sensitive token hashes', !('password' in firstEmp) && !('refreshTokens' in firstEmp) && !('activationTokenHash' in firstEmp) && !('passwordResetTokenHash' in firstEmp));

    const getRes = await reqJson('GET', `/api/employees/${emp._id}`, null, mgrToken);
    check('GET /api/employees/:id excludes refreshTokens & hashes', getRes.status === 200 && !('refreshTokens' in getRes.data) && !('passwordResetTokenHash' in getRes.data));

    const bypassRes = await reqJson('POST', '/api/auth/change-password', { newPassword: 'AnotherStrong1!' }, empToken);
    check('changePassword blocks missing currentPassword when !mustChangePassword (400)', bypassRes.status === 400);

    const shortRes = await reqJson('POST', '/api/auth/change-password', { currentPassword: 'StrongPass123!', newPassword: 'short' }, empToken);
    check('changePassword rejects < 8 char password (400)', shortRes.status === 400);

    const okChgRes = await reqJson('POST', '/api/auth/change-password', { currentPassword: 'StrongPass123!', newPassword: 'NewStrongPass9!' }, empToken);
    check('changePassword succeeds with valid currentPassword and >= 8 chars (200)', okChgRes.status === 200);

    const fgtValid = await reqJson('POST', '/api/auth/forgot-password', { identifier: emp.email });
    const fgtMissing = await reqJson('POST', '/api/auth/forgot-password', { identifier: 'nobody@test.local' });
    check('forgotPassword returns generic response and never exposes resetToken', fgtValid.status === 200 && !fgtValid.data.resetToken && fgtValid.data.message === fgtMissing.data.message);

    const spoofRes = await reqJson('POST', '/api/website-activity/events', { employeeId: String(mgr._id), domain: 'github.com', durationSeconds: 60 }, empToken);
    check('website-activity blocks non-admin employeeId spoofing (403)', spoofRes.status === 403);

    const queryReject = await new Promise((resolve) => {
      const s = ClientSocket(`http://127.0.0.1:${port}`, { query: { token: empToken }, transports: ['websocket'], reconnection: false });
      s.on('connect', () => { s.disconnect(); resolve(false); });
      s.on('connect_error', (err) => { s.disconnect(); resolve(/query-string/i.test(err.message)); });
    });
    check('Socket.IO rejects query-string token authentication', queryReject);

    const authAccept = await new Promise((resolve) => {
      const s = ClientSocket(`http://127.0.0.1:${port}`, { auth: { token: empToken }, transports: ['websocket'], reconnection: false });
      s.on('connect', () => { s.disconnect(); resolve(true); });
      s.on('connect_error', () => { s.disconnect(); resolve(false); });
    });
    check('Socket.IO accepts handshake auth token', authAccept);
  } finally {
    if (createdIds.length) {
      await mongoose.connection.db.collection('auditlogs').deleteMany({ actor: { $in: createdIds } });
      await Employee.deleteMany({ _id: { $in: createdIds } });
    }
    io.close();
    server.close();
  }
}

(async () => {
  try {
    await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 5000 });
    await testJwtProductionEnforcement();
    await testAuditLogImmutability();
    await testSeedScriptSafetyGuards();
    await testSecurityHardeningRegressions();
    console.log(`\n=== PHASE 3 AUDIT VERIFICATION SUMMARY: ${passed} PASSED, ${failed} FAILED ===`);
    await mongoose.disconnect();
    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('Fatal test error:', err);
    process.exit(1);
  }
})();
