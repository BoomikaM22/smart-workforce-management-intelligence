/**
 * SWMI — Idempotent Demo Activity, Alerts & Email Delivery Audit Seeder
 * Targets ONLY `emp-monitor-demo` (hard-aborts if pointed at `emp-monitor`).
 * Reads existing Employee documents without modifying or deleting any employee record.
 * All generated monitoring records carry deterministic `*-DEMO-*` identifiers.
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const mongoose = require('mongoose');

const Employee = require('../models/Employee');
const EmployeeActivitySession = require('../models/EmployeeActivitySession');
const EmployeeActivityEvent = require('../models/EmployeeActivityEvent');
const ManagerActivityAlert = require('../models/ManagerActivityAlert');
const EmailDeliveryLog = require('../models/EmailDeliveryLog');

const DEMO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/emp-monitor-demo';

async function seedDemoActivityLogs() {
  await mongoose.connect(DEMO_URI, { serverSelectionTimeoutMS: 5000 });
  const dbName = mongoose.connection.name;
  if (dbName === 'emp-monitor') {
    throw new Error('CRITICAL SAFETY ABORT: Refusing to seed demo activity logs into original `emp-monitor` database.');
  }
  console.log(`Connected to demo database: ${dbName}`);

  // Read existing employees (STRICTLY READ-ONLY on employees collection)
  const coreEmployees = await Employee.find({
    employeeIdCode: { $in: ['SWMI-ORIG-001', 'SWMI-ORIG-002', 'SWMI-ORIG-003', 'SWMI-ORIG-004', 'SWMI-ORIG-005', 'SWMI-ORIG-006', 'SWMI-ORIG-007'] }
  }).lean();

  const byCode = Object.fromEntries(coreEmployees.map((e) => [e.employeeIdCode, e]));
  const extraEmployees = await Employee.find({
    employeeIdCode: { $nin: Object.keys(byCode) },
    department: { $nin: [null, ''] }
  }).limit(4).lean();

  const sarah = byCode['SWMI-ORIG-002'];
  const john = byCode['SWMI-ORIG-003'];
  const alex = byCode['SWMI-ORIG-004'];
  const boomika = byCode['SWMI-ORIG-005'];
  const salesMgr = byCode['SWMI-ORIG-006'];
  const engMgr = byCode['SWMI-ORIG-007'];
  const admin = byCode['SWMI-ORIG-001'];

  if (!sarah || !john || !alex || !boomika || !salesMgr || !engMgr || !admin) {
    throw new Error('Required core employees (SWMI-ORIG-001..007) not found in emp-monitor-demo.');
  }

  const ext0 = extraEmployees[0] || sarah;
  const ext1 = extraEmployees[1] || john;
  const ext2 = extraEmployees[2] || alex;
  const ext3 = extraEmployees[3] || boomika;

  const now = Date.now();
  const minsAgo = (m) => new Date(now - m * 60 * 1000);
  const secsAgo = (s) => new Date(now - s * 1000);

  // 1. Sessions (12 total: 4 active, 3 away, 3 timeout, 2 blurred)
  const sessionDocs = [
    { sessionId: 'SES-DEMO-001', emp: sarah, status: 'active', visibilityState: 'visible', windowFocused: true, tabCount: 4, lastHeartbeatAt: secsAgo(12), totalAwaySeconds: 95, tabSwitchCount: 3, blurCount: 2, timeoutCount: 0, startedAt: minsAgo(180) },
    { sessionId: 'SES-DEMO-002', emp: john, status: 'away', visibilityState: 'hidden', windowFocused: false, tabCount: 6, lastHeartbeatAt: secsAgo(20), awayStartedAt: minsAgo(8), totalAwaySeconds: 510, tabSwitchCount: 11, blurCount: 7, timeoutCount: 0, startedAt: minsAgo(210) },
    { sessionId: 'SES-DEMO-003', emp: boomika, status: 'active', visibilityState: 'visible', windowFocused: true, tabCount: 3, lastHeartbeatAt: secsAgo(8), totalAwaySeconds: 45, tabSwitchCount: 2, blurCount: 1, timeoutCount: 0, startedAt: minsAgo(150) },
    { sessionId: 'SES-DEMO-004', emp: alex, status: 'timeout', visibilityState: 'unknown', windowFocused: false, tabCount: 5, lastHeartbeatAt: minsAgo(18), totalAwaySeconds: 740, tabSwitchCount: 8, blurCount: 4, timeoutCount: 1, startedAt: minsAgo(240), endedAt: minsAgo(16), endReason: 'heartbeat_timeout' },
    { sessionId: 'SES-DEMO-005', emp: salesMgr, status: 'active', visibilityState: 'visible', windowFocused: true, tabCount: 2, lastHeartbeatAt: secsAgo(10), totalAwaySeconds: 30, tabSwitchCount: 1, blurCount: 1, timeoutCount: 0, startedAt: minsAgo(120) },
    { sessionId: 'SES-DEMO-006', emp: engMgr, status: 'active', visibilityState: 'visible', windowFocused: true, tabCount: 5, lastHeartbeatAt: secsAgo(14), totalAwaySeconds: 60, tabSwitchCount: 4, blurCount: 2, timeoutCount: 0, startedAt: minsAgo(190) },
    { sessionId: 'SES-DEMO-007', emp: ext0, status: 'away', visibilityState: 'hidden', windowFocused: false, tabCount: 7, lastHeartbeatAt: secsAgo(25), awayStartedAt: minsAgo(12), totalAwaySeconds: 820, tabSwitchCount: 14, blurCount: 9, timeoutCount: 0, startedAt: minsAgo(260) },
    { sessionId: 'SES-DEMO-008', emp: ext1, status: 'timeout', visibilityState: 'unknown', windowFocused: false, tabCount: 4, lastHeartbeatAt: minsAgo(28), totalAwaySeconds: 430, tabSwitchCount: 6, blurCount: 3, timeoutCount: 1, startedAt: minsAgo(300), endedAt: minsAgo(26), endReason: 'heartbeat_timeout' },
    { sessionId: 'SES-DEMO-009', emp: ext2, status: 'blurred', visibilityState: 'visible', windowFocused: false, tabCount: 8, lastHeartbeatAt: secsAgo(18), totalAwaySeconds: 210, tabSwitchCount: 9, blurCount: 12, timeoutCount: 0, startedAt: minsAgo(140) },
    { sessionId: 'SES-DEMO-010', emp: ext3, status: 'away', visibilityState: 'hidden', windowFocused: false, tabCount: 5, lastHeartbeatAt: secsAgo(22), awayStartedAt: minsAgo(6), totalAwaySeconds: 390, tabSwitchCount: 7, blurCount: 5, timeoutCount: 0, startedAt: minsAgo(170) },
    { sessionId: 'SES-DEMO-011', emp: sarah, status: 'timeout', visibilityState: 'unknown', windowFocused: false, tabCount: 3, lastHeartbeatAt: minsAgo(95), totalAwaySeconds: 600, tabSwitchCount: 5, blurCount: 3, timeoutCount: 1, startedAt: minsAgo(360), endedAt: minsAgo(93), endReason: 'heartbeat_timeout' },
    { sessionId: 'SES-DEMO-012', emp: john, status: 'blurred', visibilityState: 'visible', windowFocused: false, tabCount: 9, lastHeartbeatAt: secsAgo(16), totalAwaySeconds: 185, tabSwitchCount: 10, blurCount: 8, timeoutCount: 0, startedAt: minsAgo(110) }
  ];

  for (const s of sessionDocs) {
    await EmployeeActivitySession.findOneAndUpdate(
      { sessionId: s.sessionId },
      {
        $set: {
          sessionId: s.sessionId,
          employee: s.emp._id,
          employeeIdCode: s.emp.employeeIdCode || `ORIG-${String(s.emp._id).slice(-6).toUpperCase()}`,
          employeeName: s.emp.name,
          department: s.emp.department || 'Engineering',
          status: s.status,
          visibilityState: s.visibilityState,
          windowFocused: s.windowFocused,
          tabCount: s.tabCount,
          lastHeartbeatAt: s.lastHeartbeatAt,
          lastVisibilityChangeAt: s.lastHeartbeatAt,
          awayStartedAt: s.awayStartedAt || null,
          totalAwaySeconds: s.totalAwaySeconds,
          tabSwitchCount: s.tabSwitchCount,
          blurCount: s.blurCount,
          timeoutCount: s.timeoutCount,
          startedAt: s.startedAt,
          endedAt: s.endedAt || null,
          endReason: s.endReason || null
        }
      },
      { upsert: true, new: true }
    );
  }

  // 2. Activity Events (18 total: 14 visibility_hidden/visible tab-switch events + 4 blur/timeout/heartbeat)
  const eventSpecs = [
    { eventId: 'EVT-DEMO-001', emp: john, sessionId: 'SES-DEMO-002', eventType: 'visibility_hidden', visibilityState: 'hidden', windowFocused: false, awayDurationSeconds: 0, ts: minsAgo(48) },
    { eventId: 'EVT-DEMO-002', emp: john, sessionId: 'SES-DEMO-002', eventType: 'visibility_visible', visibilityState: 'visible', windowFocused: true, awayDurationSeconds: 320, ts: minsAgo(42) },
    { eventId: 'EVT-DEMO-003', emp: john, sessionId: 'SES-DEMO-002', eventType: 'visibility_hidden', visibilityState: 'hidden', windowFocused: false, awayDurationSeconds: 0, ts: minsAgo(25) },
    { eventId: 'EVT-DEMO-004', emp: john, sessionId: 'SES-DEMO-002', eventType: 'visibility_visible', visibilityState: 'visible', windowFocused: true, awayDurationSeconds: 190, ts: minsAgo(21) },
    { eventId: 'EVT-DEMO-005', emp: sarah, sessionId: 'SES-DEMO-001', eventType: 'visibility_hidden', visibilityState: 'hidden', windowFocused: false, awayDurationSeconds: 0, ts: minsAgo(65) },
    { eventId: 'EVT-DEMO-006', emp: sarah, sessionId: 'SES-DEMO-001', eventType: 'visibility_visible', visibilityState: 'visible', windowFocused: true, awayDurationSeconds: 95, ts: minsAgo(63) },
    { eventId: 'EVT-DEMO-007', emp: boomika, sessionId: 'SES-DEMO-003', eventType: 'visibility_hidden', visibilityState: 'hidden', windowFocused: false, awayDurationSeconds: 0, ts: minsAgo(38) },
    { eventId: 'EVT-DEMO-008', emp: boomika, sessionId: 'SES-DEMO-003', eventType: 'visibility_visible', visibilityState: 'visible', windowFocused: true, awayDurationSeconds: 45, ts: minsAgo(37) },
    { eventId: 'EVT-DEMO-009', emp: alex, sessionId: 'SES-DEMO-004', eventType: 'visibility_hidden', visibilityState: 'hidden', windowFocused: false, awayDurationSeconds: 0, ts: minsAgo(35) },
    { eventId: 'EVT-DEMO-010', emp: alex, sessionId: 'SES-DEMO-004', eventType: 'visibility_visible', visibilityState: 'visible', windowFocused: true, awayDurationSeconds: 410, ts: minsAgo(28) },
    { eventId: 'EVT-DEMO-011', emp: ext0, sessionId: 'SES-DEMO-007', eventType: 'visibility_hidden', visibilityState: 'hidden', windowFocused: false, awayDurationSeconds: 0, ts: minsAgo(30) },
    { eventId: 'EVT-DEMO-012', emp: ext0, sessionId: 'SES-DEMO-007', eventType: 'visibility_visible', visibilityState: 'visible', windowFocused: true, awayDurationSeconds: 490, ts: minsAgo(22) },
    { eventId: 'EVT-DEMO-013', emp: ext2, sessionId: 'SES-DEMO-009', eventType: 'visibility_hidden', visibilityState: 'hidden', windowFocused: false, awayDurationSeconds: 0, ts: minsAgo(19) },
    { eventId: 'EVT-DEMO-014', emp: ext2, sessionId: 'SES-DEMO-009', eventType: 'visibility_visible', visibilityState: 'visible', windowFocused: true, awayDurationSeconds: 210, ts: minsAgo(15) },
    { eventId: 'EVT-DEMO-015', emp: ext2, sessionId: 'SES-DEMO-009', eventType: 'window_blur', visibilityState: 'visible', windowFocused: false, awayDurationSeconds: 0, ts: minsAgo(12) },
    { eventId: 'EVT-DEMO-016', emp: alex, sessionId: 'SES-DEMO-004', eventType: 'session_timeout', visibilityState: 'unknown', windowFocused: false, awayDurationSeconds: 740, ts: minsAgo(16) },
    { eventId: 'EVT-DEMO-017', emp: ext1, sessionId: 'SES-DEMO-008', eventType: 'session_timeout', visibilityState: 'unknown', windowFocused: false, awayDurationSeconds: 430, ts: minsAgo(26) },
    { eventId: 'EVT-DEMO-018', emp: sarah, sessionId: 'SES-DEMO-011', eventType: 'session_timeout', visibilityState: 'unknown', windowFocused: false, awayDurationSeconds: 600, ts: minsAgo(93) }
  ];

  for (const ev of eventSpecs) {
    await EmployeeActivityEvent.findOneAndUpdate(
      { eventId: ev.eventId },
      {
        $set: {
          eventId: ev.eventId,
          employee: ev.emp._id,
          employeeIdCode: ev.emp.employeeIdCode || `ORIG-${String(ev.emp._id).slice(-6).toUpperCase()}`,
          department: ev.emp.department || 'Engineering',
          sessionId: ev.sessionId,
          eventType: ev.eventType,
          visibilityState: ev.visibilityState,
          windowFocused: ev.windowFocused,
          awayDurationSeconds: ev.awayDurationSeconds,
          clientTimestamp: ev.ts,
          serverTimestamp: ev.ts,
          returnTimestamp: ev.eventType === 'visibility_visible' ? ev.ts : null,
          metadata: { source: 'DEMO/SAMPLE', scenario: ev.eventType }
        }
      },
      { upsert: true, new: true }
    );
  }

  // 3. Manager Activity Alerts (14 total: 6 PENDING, 4 ACKNOWLEDGED, 4 RESOLVED; 4 escalated)
  const alertSpecs = [
    { alertId: 'ALT-DEMO-001', emp: john, sessionId: 'SES-DEMO-002', alertType: 'repeated_tab_switch', severity: 'medium', status: 'PENDING', awayDurationSeconds: 510, thresholdSeconds: 300, mgrEmail: engMgr.email, escalatedToAdmin: false, createdAt: minsAgo(12) },
    { alertId: 'ALT-DEMO-002', emp: alex, sessionId: 'SES-DEMO-004', alertType: 'connection_timeout', severity: 'high', status: 'PENDING', awayDurationSeconds: 740, thresholdSeconds: 90, mgrEmail: admin.email, escalatedToAdmin: true, createdAt: minsAgo(16) },
    { alertId: 'ALT-DEMO-003', emp: ext0, sessionId: 'SES-DEMO-007', alertType: 'inactivity_threshold', severity: 'critical', status: 'PENDING', awayDurationSeconds: 940, thresholdSeconds: 300, mgrEmail: admin.email, escalatedToAdmin: true, createdAt: minsAgo(20) },
    { alertId: 'ALT-DEMO-004', emp: ext2, sessionId: 'SES-DEMO-009', alertType: 'repeated_tab_switch', severity: 'medium', status: 'PENDING', awayDurationSeconds: 210, thresholdSeconds: 180, mgrEmail: admin.email, escalatedToAdmin: false, createdAt: minsAgo(25) },
    { alertId: 'ALT-DEMO-005', emp: ext3, sessionId: 'SES-DEMO-010', alertType: 'inactivity_threshold', severity: 'high', status: 'PENDING', awayDurationSeconds: 620, thresholdSeconds: 300, mgrEmail: admin.email, escalatedToAdmin: false, createdAt: minsAgo(34) },
    { alertId: 'ALT-DEMO-006', emp: john, sessionId: 'SES-DEMO-012', alertType: 'admin_escalation', severity: 'critical', status: 'PENDING', awayDurationSeconds: 860, thresholdSeconds: 300, mgrEmail: engMgr.email, escalatedToAdmin: true, createdAt: minsAgo(40) },
    { alertId: 'ALT-DEMO-007', emp: ext1, sessionId: 'SES-DEMO-008', alertType: 'connection_timeout', severity: 'high', status: 'ACKNOWLEDGED', awayDurationSeconds: 430, thresholdSeconds: 90, mgrEmail: admin.email, escalatedToAdmin: false, ackBy: admin._id, ackAt: minsAgo(22), createdAt: minsAgo(45) },
    { alertId: 'ALT-DEMO-008', emp: sarah, sessionId: 'SES-DEMO-011', alertType: 'connection_timeout', severity: 'high', status: 'ACKNOWLEDGED', awayDurationSeconds: 600, thresholdSeconds: 90, mgrEmail: engMgr.email, escalatedToAdmin: false, ackBy: engMgr._id, ackAt: minsAgo(50), createdAt: minsAgo(90) },
    { alertId: 'ALT-DEMO-009', emp: boomika, sessionId: 'SES-DEMO-003', alertType: 'repeated_tab_switch', severity: 'low', status: 'ACKNOWLEDGED', awayDurationSeconds: 340, thresholdSeconds: 300, mgrEmail: engMgr.email, escalatedToAdmin: false, ackBy: engMgr._id, ackAt: minsAgo(55), createdAt: minsAgo(105) },
    { alertId: 'ALT-DEMO-010', emp: ext0, sessionId: 'SES-DEMO-007', alertType: 'admin_escalation', severity: 'critical', status: 'ACKNOWLEDGED', awayDurationSeconds: 1120, thresholdSeconds: 300, mgrEmail: admin.email, escalatedToAdmin: true, ackBy: admin._id, ackAt: minsAgo(60), createdAt: minsAgo(130) },
    { alertId: 'ALT-DEMO-011', emp: sarah, sessionId: 'SES-DEMO-001', alertType: 'inactivity_threshold', severity: 'medium', status: 'RESOLVED', awayDurationSeconds: 380, thresholdSeconds: 300, mgrEmail: engMgr.email, escalatedToAdmin: false, ackBy: engMgr._id, ackAt: minsAgo(140), resBy: engMgr._id, resAt: minsAgo(130), notes: 'DEMO/SAMPLE: Confirmed offline design review meeting.', createdAt: minsAgo(160) },
    { alertId: 'ALT-DEMO-012', emp: alex, sessionId: 'SES-DEMO-004', alertType: 'inactivity_threshold', severity: 'medium', status: 'RESOLVED', awayDurationSeconds: 450, thresholdSeconds: 300, mgrEmail: admin.email, escalatedToAdmin: false, ackBy: admin._id, ackAt: minsAgo(180), resBy: admin._id, resAt: minsAgo(170), notes: 'DEMO/SAMPLE: Employee resumed design handoff session.', createdAt: minsAgo(200) },
    { alertId: 'ALT-DEMO-013', emp: john, sessionId: 'SES-DEMO-002', alertType: 'repeated_tab_switch', severity: 'low', status: 'RESOLVED', awayDurationSeconds: 315, thresholdSeconds: 300, mgrEmail: engMgr.email, escalatedToAdmin: false, ackBy: engMgr._id, ackAt: minsAgo(210), resBy: engMgr._id, resAt: minsAgo(195), notes: 'DEMO/SAMPLE: Switching between IDE, docs, and API logs.', createdAt: minsAgo(230) },
    { alertId: 'ALT-DEMO-014', emp: salesMgr, sessionId: 'SES-DEMO-005', alertType: 'inactivity_threshold', severity: 'low', status: 'RESOLVED', awayDurationSeconds: 330, thresholdSeconds: 300, mgrEmail: admin.email, escalatedToAdmin: false, ackBy: admin._id, ackAt: minsAgo(240), resBy: admin._id, resAt: minsAgo(235), notes: 'DEMO/SAMPLE: Scheduled client call.', createdAt: minsAgo(260) }
  ];

  const alertIdMap = {};
  for (const a of alertSpecs) {
    const doc = await ManagerActivityAlert.findOneAndUpdate(
      { alertId: a.alertId },
      {
        $set: {
          alertId: a.alertId,
          employee: a.emp._id,
          employeeName: a.emp.name,
          employeeIdCode: a.emp.employeeIdCode || `ORIG-${String(a.emp._id).slice(-6).toUpperCase()}`,
          department: a.emp.department || 'Engineering',
          sessionId: a.sessionId,
          alertType: a.alertType,
          severity: a.severity,
          status: a.status,
          awayDurationSeconds: a.awayDurationSeconds,
          thresholdSeconds: a.thresholdSeconds,
          managerRecipientEmail: a.mgrEmail,
          escalatedToAdmin: a.escalatedToAdmin,
          cooldownKey: `demo:${a.emp._id}:${a.alertType}`,
          acknowledgedBy: a.ackBy || null,
          acknowledgedAt: a.ackAt || null,
          resolvedBy: a.resBy || null,
          resolvedAt: a.resAt || null,
          resolutionNotes: a.notes || null,
          createdAt: a.createdAt,
          updatedAt: a.resAt || a.ackAt || a.createdAt
        }
      },
      { upsert: true, new: true, timestamps: false }
    );
    alertIdMap[a.alertId] = doc._id;
  }

  // 4. Email Delivery Audit Logs (14 total: 5 DELIVERED, 3 FAILED, 6 SIMULATED)
  const emailSpecs = [
    { deliveryId: 'EML-DEMO-001', alertKey: 'ALT-DEMO-001', recipientEmail: engMgr.email, recipientRole: 'manager', department: 'Engineering', subject: '[DEMO/SAMPLE] Repeated Tab-Switch Alert: John Doe', templateName: 'repeated_tab_switch', status: 'DELIVERED', attemptCount: 1, maxAttempts: 2, providerResponse: '250 2.0.0 OK [DEMO SMTP]', errorMessage: null, ts: minsAgo(11) },
    { deliveryId: 'EML-DEMO-002', alertKey: 'ALT-DEMO-002', recipientEmail: admin.email, recipientRole: 'admin', department: 'Design', subject: '[DEMO/SAMPLE] Connection Timeout Escalation: Alex Morgan', templateName: 'connection_timeout', status: 'DELIVERED', attemptCount: 1, maxAttempts: 2, providerResponse: '250 2.0.0 OK [DEMO SMTP]', errorMessage: null, ts: minsAgo(15) },
    { deliveryId: 'EML-DEMO-003', alertKey: 'ALT-DEMO-003', recipientEmail: admin.email, recipientRole: 'admin', department: ext0.department || 'Engineering', subject: `[DEMO/SAMPLE] Extended Away Alert: ${ext0.name}`, templateName: 'inactivity_alert', status: 'SIMULATED', attemptCount: 1, maxAttempts: 2, providerResponse: 'DEMO/SAMPLE: Simulated email (SMTP not configured — not actually delivered)', errorMessage: null, ts: minsAgo(19) },
    { deliveryId: 'EML-DEMO-004', alertKey: 'ALT-DEMO-004', recipientEmail: admin.email, recipientRole: 'admin', department: ext2.department || 'Engineering', subject: `[DEMO/SAMPLE] Repeated Visibility Changes: ${ext2.name}`, templateName: 'repeated_tab_switch', status: 'SIMULATED', attemptCount: 1, maxAttempts: 2, providerResponse: 'DEMO/SAMPLE: Simulated email (SMTP not configured — not actually delivered)', errorMessage: null, ts: minsAgo(24) },
    { deliveryId: 'EML-DEMO-005', alertKey: 'ALT-DEMO-005', recipientEmail: admin.email, recipientRole: 'admin', department: ext3.department || 'Engineering', subject: `[DEMO/SAMPLE] Inactivity Alert: ${ext3.name}`, templateName: 'inactivity_alert', status: 'FAILED', attemptCount: 2, maxAttempts: 2, providerResponse: null, errorMessage: 'DEMO/SAMPLE: SMTP ETIMEDOUT connecting to relay.internal:587', ts: minsAgo(33) },
    { deliveryId: 'EML-DEMO-006', alertKey: 'ALT-DEMO-006', recipientEmail: engMgr.email, recipientRole: 'manager', department: 'Engineering', subject: '[DEMO/SAMPLE] Admin Escalation (Multiple Inactivity Events): John Doe', templateName: 'admin_escalation', status: 'DELIVERED', attemptCount: 1, maxAttempts: 2, providerResponse: '250 2.0.0 OK [DEMO SMTP]', errorMessage: null, ts: minsAgo(39) },
    { deliveryId: 'EML-DEMO-007', alertKey: 'ALT-DEMO-007', recipientEmail: admin.email, recipientRole: 'admin', department: ext1.department || 'Engineering', subject: `[DEMO/SAMPLE] Heartbeat Timeout Alert: ${ext1.name}`, templateName: 'connection_timeout', status: 'FAILED', attemptCount: 2, maxAttempts: 2, providerResponse: null, errorMessage: 'DEMO/SAMPLE: 550 5.1.1 Temporary mailbox unavailable', ts: minsAgo(44) },
    { deliveryId: 'EML-DEMO-008', alertKey: 'ALT-DEMO-008', recipientEmail: engMgr.email, recipientRole: 'manager', department: 'Engineering', subject: '[DEMO/SAMPLE] Heartbeat Timeout Alert: Sarah Connor', templateName: 'connection_timeout', status: 'DELIVERED', attemptCount: 1, maxAttempts: 2, providerResponse: '250 2.0.0 OK [DEMO SMTP]', errorMessage: null, ts: minsAgo(89) },
    { deliveryId: 'EML-DEMO-009', alertKey: 'ALT-DEMO-009', recipientEmail: engMgr.email, recipientRole: 'manager', department: 'Engineering', subject: '[DEMO/SAMPLE] Repeated Tab-Switch Notice: Boomika M', templateName: 'repeated_tab_switch', status: 'SIMULATED', attemptCount: 1, maxAttempts: 2, providerResponse: 'DEMO/SAMPLE: Simulated email (SMTP not configured — not actually delivered)', errorMessage: null, ts: minsAgo(104) },
    { deliveryId: 'EML-DEMO-010', alertKey: 'ALT-DEMO-010', recipientEmail: admin.email, recipientRole: 'admin', department: ext0.department || 'Engineering', subject: `[DEMO/SAMPLE] Critical Inactivity Escalation: ${ext0.name}`, templateName: 'admin_escalation', status: 'FAILED', attemptCount: 2, maxAttempts: 2, providerResponse: null, errorMessage: 'DEMO/SAMPLE: 421 Service not available, closing transmission channel', ts: minsAgo(129) },
    { deliveryId: 'EML-DEMO-011', alertKey: 'ALT-DEMO-011', recipientEmail: engMgr.email, recipientRole: 'manager', department: 'Engineering', subject: '[DEMO/SAMPLE] Inactivity Alert: Sarah Connor', templateName: 'inactivity_alert', status: 'DELIVERED', attemptCount: 1, maxAttempts: 2, providerResponse: '250 2.0.0 OK [DEMO SMTP]', errorMessage: null, ts: minsAgo(159) },
    { deliveryId: 'EML-DEMO-012', alertKey: null, recipientEmail: admin.email, recipientRole: 'admin', department: 'Organization', subject: '[DEMO/SAMPLE] SWMI Daily Workforce Activity Summary', templateName: 'daily_summary', status: 'SIMULATED', attemptCount: 1, maxAttempts: 2, providerResponse: 'DEMO/SAMPLE: Simulated email (SMTP not configured — not actually delivered)', errorMessage: null, ts: minsAgo(180) },
    { deliveryId: 'EML-DEMO-013', alertKey: null, recipientEmail: engMgr.email, recipientRole: 'manager', department: 'Engineering', subject: '[DEMO/SAMPLE] Engineering Daily Activity Summary', templateName: 'daily_summary', status: 'SIMULATED', attemptCount: 1, maxAttempts: 2, providerResponse: 'DEMO/SAMPLE: Simulated email (SMTP not configured — not actually delivered)', errorMessage: null, ts: minsAgo(210) },
    { deliveryId: 'EML-DEMO-014', alertKey: null, recipientEmail: salesMgr.email, recipientRole: 'manager', department: 'Sales', subject: '[DEMO/SAMPLE] Sales Daily Activity Summary', templateName: 'daily_summary', status: 'SIMULATED', attemptCount: 1, maxAttempts: 2, providerResponse: 'DEMO/SAMPLE: Simulated email (SMTP not configured — not actually delivered)', errorMessage: null, ts: minsAgo(240) }
  ];

  for (const e of emailSpecs) {
    await EmailDeliveryLog.findOneAndUpdate(
      { deliveryId: e.deliveryId },
      {
        $set: {
          deliveryId: e.deliveryId,
          alertRef: e.alertKey ? (alertIdMap[e.alertKey] || null) : null,
          recipientEmail: e.recipientEmail,
          recipientRole: e.recipientRole,
          department: e.department,
          subject: e.subject,
          templateName: e.templateName,
          status: e.status,
          attemptCount: e.attemptCount,
          maxAttempts: e.maxAttempts,
          providerResponse: e.providerResponse,
          messageId: e.status === 'DELIVERED' ? `<${e.deliveryId.toLowerCase()}@swmi.demo.local>` : null,
          errorMessage: e.errorMessage,
          lastAttemptAt: e.ts,
          deliveredAt: e.status === 'DELIVERED' ? e.ts : null,
          createdAt: e.ts,
          updatedAt: e.ts
        }
      },
      { upsert: true, new: true, timestamps: false }
    );
  }

  console.log('Seeded 12 sessions, 18 events, 14 alerts, and 14 email delivery logs into emp-monitor-demo.');
  await mongoose.disconnect();
}

seedDemoActivityLogs()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seeder failed:', err);
    process.exit(1);
  });
