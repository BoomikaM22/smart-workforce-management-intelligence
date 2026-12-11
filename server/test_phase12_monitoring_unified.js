/**
 * SWMI PHASE 12: ACTIVITY MONITORING, 50 DEMO ACCOUNTS & MANAGER EMAIL ALERTS TEST SUITE
 *
 * Strictly isolated to 'emp-monitor-test' on port 5098 with an ephemeral local SMTP
 * server for genuine SMTP protocol delivery, retry, and rejection verification.
 */

const net = require('net');
const http = require('http');
const path = require('path');
const mongoose = require('mongoose');
const express = require('express');
const bcrypt = require('bcryptjs');

require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const Employee = require('./models/Employee');
const EmployeeActivityEvent = require('./models/EmployeeActivityEvent');
const EmployeeActivitySession = require('./models/EmployeeActivitySession');
const ManagerActivityAlert = require('./models/ManagerActivityAlert');
const EmailDeliveryLog = require('./models/EmailDeliveryLog');
const MonitoringConfiguration = require('./models/MonitoringConfiguration');
const AuditLog = require('./models/AuditLog');
const { signAccessToken } = require('./config/jwtConfig');

const monitoringRoutes = require('./routes/monitoringRoutes');
const { seedDemoEmployees50 } = require('./scripts/seedDemoEmployees50');
const activityMonitoringService = require('./services/activityMonitoringService');
const managerAlertService = require('./services/managerAlertService');

const TEST_PORT = Number(process.env.TEST_PHASE12_PORT || 5098);
const TEST_DB_NAME = 'emp-monitor-test';
const TEST_MONGO_URI = process.env.TEST_MONGO_URI || `mongodb://localhost:27017/${TEST_DB_NAME}`;

if (TEST_MONGO_URI.includes('/emp-monitor') && !TEST_MONGO_URI.includes('emp-monitor-test')) {
  console.error('❌ FATAL REJECTION: Phase 12 tests MUST run strictly against emp-monitor-test.');
  process.exit(1);
}

const results = { passed: [], failed: [] };
function assert(desc, cond, detail = '') {
  if (cond) {
    results.passed.push(desc);
    console.log(`  ✅ PASS: ${desc}`);
  } else {
    results.failed.push({ desc, detail });
    console.error(`  ❌ FAIL: ${desc}${detail ? ' — ' + detail : ''}`);
  }
}

// Ephemeral local SMTP server to verify real nodemailer SMTP delivery and rejection/retry
function startMockSmtpServer({ rejectData = false } = {}) {
  const received = [];
  const server = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    let currentMsg = { from: '', to: [], data: '' };
    socket.write('220 swmi-test-smtp ESMTP\r\n');

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      while (buffer.includes('\r\n')) {
        const idx = buffer.indexOf('\r\n');
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);

        if (inData) {
          if (line === '.') {
            inData = false;
            if (rejectData) {
              socket.write('550 5.7.1 Message rejected by test SMTP policy\r\n');
            } else {
              received.push(currentMsg);
              socket.write('250 2.0.0 OK queued\r\n');
            }
            currentMsg = { from: '', to: [], data: '' };
          } else {
            currentMsg.data += line + '\n';
          }
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-swmi-test-smtp\r\n250 OK\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          currentMsg.from = line;
          socket.write('250 OK\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          currentMsg.to.push(line);
          socket.write('250 OK\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 Bye\r\n');
          socket.end();
        } else {
          socket.write('250 OK\r\n');
        }
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, received });
    });
  });
}

async function apiReq(method, urlPath, token = null, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path: `/api/monitoring${urlPath}`,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {})
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(raw || '{}') });
          } catch {
            resolve({ status: res.statusCode, data: { raw } });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function run() {
  await mongoose.connect(TEST_MONGO_URI);
  assert('Connected strictly to emp-monitor-test', mongoose.connection.name === TEST_DB_NAME);

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/monitoring', monitoringRoutes);
  const httpServer = await new Promise((resolve) => {
    const s = app.listen(TEST_PORT, '127.0.0.1', () => resolve(s));
  });

  const tag = `p12_${Date.now()}`;
  const createdUserIds = [];
  const createdSessionIds = [];
  let smtpGood = null;
  let smtpBad = null;

  try {
    // ── 1. Seed 50 Demo Accounts & Verify Idempotency ───────────────────────
    console.log('\n[Group 1] 50 Demo Employees & Idempotency');
    const seed1 = await seedDemoEmployees50({ mongoUri: TEST_MONGO_URI, disconnectWhenDone: false });
    const seed2 = await seedDemoEmployees50({ mongoUri: TEST_MONGO_URI, disconnectWhenDone: false });
    const demoCount = await Employee.countDocuments({ isDemoAccount: true });
    assert('Exactly 50 demo employee accounts exist in emp-monitor-test', demoCount === 50, `count=${demoCount}`);
    assert('Demo seeder is idempotent on second run', seed2.createdCount === 0 && seed2.totalDemoCount === 50);

    const requiredNames = ['Boomika M', 'Dharunika', 'Murugan', 'Padmavathi', 'Padmanaban', 'Deepak', 'Manish', 'Diya', 'Manisha', 'Padma'];
    const foundNames = await Employee.find({ isDemoAccount: true, name: { $in: requiredNames } }).select('name password').lean();
    assert('All 10 user-specified names exist in demo accounts', foundNames.length === 10);
    assert('Demo passwords are bcrypt-hashed ($2a/$2b), never plaintext', foundNames.every((e) => String(e.password).startsWith('$2')));

    // ── 2. Seed Test Admin, Managers & Employee ─────────────────────────────
    const [adminUser, mgrEng, mgrSales, empEng] = await Employee.create([
      { name: `Admin ${tag}`, email: `admin_${tag}@test.local`, password: 'TestPassword123!', role: 'admin', isAdmin: true, department: 'Executive', status: 'active' },
      { name: `MgrEng ${tag}`, email: `mgreng_${tag}@swmi.test`, password: 'TestPassword123!', role: 'manager', department: 'Engineering', status: 'active' },
      { name: `MgrSales ${tag}`, email: `mgrsales_${tag}@swmi.test`, password: 'TestPassword123!', role: 'manager', department: 'Sales', status: 'active' },
      { name: `EmpEng ${tag}`, email: `empeng_${tag}@swmi.test`, password: 'TestPassword123!', role: 'employee', department: 'Engineering', reportingManager: null, status: 'active', employeeIdCode: `TEST-${tag}` }
    ]);
    await Employee.updateOne({ _id: empEng._id }, { $set: { reportingManager: mgrEng._id, reportingManagerName: mgrEng.name } });
    empEng.reportingManager = mgrEng._id;
    createdUserIds.push(adminUser._id, mgrEng._id, mgrSales._id, empEng._id);

    const adminToken = signAccessToken({ id: adminUser._id });
    const mgrEngToken = signAccessToken({ id: mgrEng._id });
    const mgrSalesToken = signAccessToken({ id: mgrSales._id });
    const empToken = signAccessToken({ id: empEng._id });

    // ── 3. Browser Tab, Focus/Blur, Heartbeat, Return & Exit Events ─────────
    console.log('\n[Group 2] Browser Monitoring, Focus vs Visibility, Heartbeat & Exit');
    const sid = `SES-${tag}-1`;
    createdSessionIds.push(sid);

    const hbRes = await apiReq('POST', '/events', empToken, { eventId: `hb1-${tag}`, sessionId: sid, eventType: 'heartbeat', visibilityState: 'visible', windowFocused: true });
    assert('Heartbeat event recorded (200)', hbRes.status === 200 && hbRes.data.session?.status === 'active');

    const dupRes = await apiReq('POST', '/events', empToken, { eventId: `hb1-${tag}`, sessionId: sid, eventType: 'heartbeat' });
    assert('Duplicate eventId suppressed safely', dupRes.status === 200 && dupRes.data.duplicate === true);

    const blurRes = await apiReq('POST', '/events', empToken, { eventId: `blur1-${tag}`, sessionId: sid, eventType: 'window_blur', visibilityState: 'visible', windowFocused: false });
    assert('Window blur distinguishes focus from inactivity (status=blurred, not away/stopped)', blurRes.status === 200 && blurRes.data.session?.status === 'blurred');

    const focusRes = await apiReq('POST', '/events', empToken, { eventId: `foc1-${tag}`, sessionId: sid, eventType: 'window_focus', visibilityState: 'visible', windowFocused: true });
    assert('Window focus restores active status', focusRes.status === 200 && focusRes.data.session?.status === 'active');

    const hidRes = await apiReq('POST', '/events', empToken, { eventId: `hid1-${tag}`, sessionId: sid, eventType: 'visibility_hidden', visibilityState: 'hidden', windowFocused: false });
    assert('Visibility hidden marks session away', hidRes.status === 200 && hidRes.data.session?.status === 'away');

    // Backdate awayStartedAt by 360s to verify away duration & return calculation
    await EmployeeActivitySession.updateOne({ sessionId: sid }, { $set: { awayStartedAt: new Date(Date.now() - 360 * 1000) } });

    smtpGood = await startMockSmtpServer({ rejectData: false });
    const retResult = await activityMonitoringService.recordActivityEvent({
      user: empEng,
      payload: { eventId: `vis1-${tag}`, sessionId: sid, eventType: 'visibility_visible', visibilityState: 'visible', windowFocused: true },
      smtpConfig: { host: '127.0.0.1', port: smtpGood.port, secure: false },
      allowReservedLocal: true
    });
    assert('Return-to-tab calculates awayDurationSeconds >= 355s and returnTimestamp', retResult.event.awayDurationSeconds >= 355 && Boolean(retResult.event.returnTimestamp));
    assert('Manager email alert delivered via real SMTP server', smtpGood.received.length === 1 && retResult.alertResult?.emailLogs?.[0]?.status === 'DELIVERED');

    // Duplicate suppression within cooldown
    const dupAlert = await managerAlertService.triggerActivityAlert({
      employeeDoc: empEng,
      sessionId: sid,
      alertType: 'inactivity_threshold',
      awayDurationSeconds: 400,
      thresholdSeconds: 300
    });
    assert('Duplicate manager alert suppressed during cooldown', dupAlert.suppressed === true);

    // Best-effort page exit
    const exitRes = await apiReq('POST', '/events', empToken, { eventId: `exit1-${tag}`, sessionId: sid, eventType: 'page_exit', visibilityState: 'hidden', windowFocused: false });
    assert('Best-effort page exit marks session closed', exitRes.status === 200 && exitRes.data.session?.status === 'closed');

    // Missing heartbeat -> connection timeout (not confirmed browser closure)
    const sidTimeout = `SES-${tag}-TMO`;
    createdSessionIds.push(sidTimeout);
    await apiReq('POST', '/events', empToken, { eventId: `hb2-${tag}`, sessionId: sidTimeout, eventType: 'heartbeat', visibilityState: 'visible', windowFocused: true });
    await EmployeeActivitySession.updateOne({ sessionId: sidTimeout }, { $set: { lastHeartbeatAt: new Date(Date.now() - 200 * 1000) } });
    const tmoRes = await activityMonitoringService.checkHeartbeatTimeouts({
      department: 'Engineering',
      timeoutSecondsOverride: 90,
      smtpConfig: { host: '127.0.0.1', port: smtpGood.port, secure: false },
      allowReservedLocal: true
    });
    const tmoSession = await EmployeeActivitySession.findOne({ sessionId: sidTimeout }).lean();
    assert('Missing heartbeat marks session timeout (connection_timeout), not closed', tmoRes.timedOutCount >= 1 && tmoSession.status === 'timeout');

    // ── 4. Email Rejection, Retry & Admin Escalation ────────────────────────
    console.log('\n[Group 3] Email Retry, Honest Failure Logging & Admin Escalation');
    smtpBad = await startMockSmtpServer({ rejectData: true });
    const failLog = await managerAlertService.sendAndLogEmail({
      recipientEmail: mgrEng.email,
      recipientRole: 'manager',
      department: 'Engineering',
      templateName: 'inactivity_alert',
      subject: 'Test Failure Retry',
      text: 'Test',
      html: '<p>Test</p>',
      maxAttempts: 2,
      smtpConfig: { host: '127.0.0.1', port: smtpBad.port, secure: false },
      allowReservedLocal: true
    });
    assert('Rejected SMTP email retries (attemptCount=2) and records FAILED honestly', failLog.status === 'FAILED' && failLog.attemptCount === 2);

    // Admin escalation for critical away duration (>= 30m)
    const escAlert = await managerAlertService.triggerActivityAlert({
      employeeDoc: empEng,
      sessionId: sidTimeout,
      alertType: 'admin_escalation',
      awayDurationSeconds: 2400,
      thresholdSeconds: 300,
      severity: 'critical',
      smtpConfig: { host: '127.0.0.1', port: smtpGood.port, secure: false },
      allowReservedLocal: true
    });
    assert('Critical inactivity triggers Admin escalation flag & email', escAlert.alert?.escalatedToAdmin === true && escAlert.emailLogs?.length >= 1);

    // ── 5. RBAC, Department Isolation, Demo Directory & AuditLog ────────────
    console.log('\n[Group 4] RBAC, Department Isolation, Demo Directory & AuditLog');
    const unauthDash = await apiReq('GET', '/dashboard');
    assert('Unauthenticated monitoring dashboard returns 401', unauthDash.status === 401);

    const empDash = await apiReq('GET', '/dashboard', empToken);
    assert('Employee blocked from monitoring dashboard (403)', empDash.status === 403);

    const empSelf = await apiReq('GET', '/self', empToken);
    assert('Employee self-activity endpoint returns own sessions & transparency policy', empSelf.status === 200 && empSelf.data.transparencyPolicy?.distinguishesFocusFromInactivity === true);

    const crossDeptAck = await apiReq('POST', `/alerts/${escAlert.alert.alertId}/acknowledge`, mgrSalesToken);
    assert('Cross-department Manager blocked from acknowledging Engineering alert (403)', crossDeptAck.status === 403);

    const mgrAck = await apiReq('POST', `/alerts/${escAlert.alert.alertId}/acknowledge`, mgrEngToken);
    const mgrResolve = await apiReq('POST', `/alerts/${escAlert.alert.alertId}/resolve`, mgrEngToken, { notes: 'Verified' });
    assert('Same-department Manager can acknowledge & resolve alert', mgrAck.status === 200 && mgrResolve.status === 200 && mgrResolve.data.alert?.status === 'RESOLVED');

    const mgrDemoDir = await apiReq('GET', '/demo-employees', mgrEngToken);
    assert('Non-admin blocked from Admin Demo Employee Directory (403)', mgrDemoDir.status === 403);

    const adminDemoDir = await apiReq('GET', '/demo-employees?search=Boomika', adminToken);
    assert('Admin Demo Directory returns Boomika M without password field', adminDemoDir.status === 200 && adminDemoDir.data.employees.some((e) => e.name === 'Boomika M') && adminDemoDir.data.employees.every((e) => !('password' in e)));

    const firstDemo = adminDemoDir.data.employees[0];
    const resetRes = await apiReq('POST', `/demo-employees/${firstDemo._id}/reset-credentials`, adminToken);
    const updatedDemo = await Employee.findById(firstDemo._id).lean();
    const bcryptMatches = await bcrypt.compare(resetRes.data.oneTimeTemporaryPassword, updatedDemo.password);
    assert('Admin credential reset hashes new temp password with bcrypt and logs AuditLog', resetRes.status === 200 && bcryptMatches);

    const auditReset = await AuditLog.findOne({ action: 'DEMO_CREDENTIAL_RESET', targetId: String(firstDemo._id) }).lean();
    assert('AuditLog recorded DEMO_CREDENTIAL_RESET', Boolean(auditReset));

    const nosqlBad = await apiReq('POST', '/events', empToken, { sessionId: sid, eventType: 'heartbeat', $ne: 1 });
    assert('NoSQL operator injection rejected (400)', nosqlBad.status === 400);
  } finally {
    if (smtpGood?.server) smtpGood.server.close();
    if (smtpBad?.server) smtpBad.server.close();
    httpServer.close();

    // Clean up ONLY test-created events/sessions/alerts/users (preserve the 50 seeded demo accounts!)
    if (createdSessionIds.length) {
      await EmployeeActivityEvent.deleteMany({ sessionId: { $in: createdSessionIds } });
      await EmployeeActivitySession.deleteMany({ sessionId: { $in: createdSessionIds } });
    }
    if (createdUserIds.length) {
      const alerts = await ManagerActivityAlert.find({ employee: { $in: createdUserIds } }).select('_id').lean();
      const alertIds = alerts.map((a) => a._id);
      await EmailDeliveryLog.deleteMany({ $or: [{ alertRef: { $in: alertIds } }, { recipientEmail: { $in: [`mgreng_${tag}@swmi.test`, `mgrsales_${tag}@swmi.test`] } }] });
      await ManagerActivityAlert.deleteMany({ employee: { $in: createdUserIds } });
      await mongoose.connection.db.collection('auditlogs').deleteMany({ actor: { $in: createdUserIds } });
      await Employee.deleteMany({ _id: { $in: createdUserIds } });
    }

    await mongoose.disconnect();
  }

  console.log(`\n=== PHASE 12 TEST SUMMARY: ${results.passed.length} PASSED, ${results.failed.length} FAILED ===`);
  if (results.failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal Phase 12 test error:', err);
  process.exit(1);
});
