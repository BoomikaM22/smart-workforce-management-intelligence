/**
 * SWMI Workday Intelligence Timeline & RBAC Test Suite
 * Strictly isolated to `emp-monitor-test` on port 5095.
 * Never touches `emp-monitor` or `emp-monitor-demo`.
 */
const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const { spawn } = require('child_process');
const mongoose = require('mongoose');

require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const Employee = require('./models/Employee');
const Attendance = require('./models/Attendance');
const Task = require('./models/Task');
const Leave = require('./models/Leave');
const WorkDocument = require('./models/WorkDocument');
const DocumentAccessRequest = require('./models/DocumentAccessRequest');
const EmployeeActivitySession = require('./models/EmployeeActivitySession');
const EmployeeActivityEvent = require('./models/EmployeeActivityEvent');
const AuditLog = require('./models/AuditLog');
const { signAccessToken } = require('./config/jwtConfig');

const TEST_URI = 'mongodb://localhost:27017/emp-monitor-test';
const PROD_URI = 'mongodb://localhost:27017/emp-monitor';
const PORT = 5095;
const API_BASE = `http://127.0.0.1:${PORT}/api`;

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

async function waitForHealth() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${API_BASE}/health`);
      if (r.ok) return await r.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Test server failed to become healthy on port 5095');
}

(async () => {
  let serverProc = null;
  let prodConn = null;
  try {
    prodConn = await mongoose.createConnection(PROD_URI).asPromise();
    const prodEmpBefore = await prodConn.db.collection('employees').countDocuments();

    await mongoose.connect(TEST_URI);
    assert.strictEqual(mongoose.connection.name, 'emp-monitor-test');

    // Clean/prepare isolated test fixtures
    const uniqueSuffix = crypto.randomBytes(3).toString('hex');
    const todayStr = new Date().toISOString().slice(0, 10);
    const baseTime = new Date(`${todayStr}T09:00:00.000Z`);
    const at = (mins) => new Date(baseTime.getTime() + mins * 60000);

    const [admin, engMgr, salesMgr, engEmp1, engEmp2, salesEmp] = await Promise.all([
      Employee.create({ name: `TL Admin ${uniqueSuffix}`, email: `tl-admin-${uniqueSuffix}@test.local`, password: 'Password123!', role: 'System Administrator', department: 'Management', isAdmin: true, status: 'active' }),
      Employee.create({ name: `TL EngMgr ${uniqueSuffix}`, email: `tl-engmgr-${uniqueSuffix}@test.local`, password: 'Password123!', role: 'Manager', department: 'Engineering', status: 'active' }),
      Employee.create({ name: `TL SalesMgr ${uniqueSuffix}`, email: `tl-salesmgr-${uniqueSuffix}@test.local`, password: 'Password123!', role: 'Manager', department: 'Sales', status: 'active' }),
      Employee.create({ name: `TL EngEmp1 ${uniqueSuffix}`, email: `tl-eng1-${uniqueSuffix}@test.local`, password: 'Password123!', role: 'Frontend Engineer', department: 'Engineering', status: 'active' }),
      Employee.create({ name: `TL EngEmp2 ${uniqueSuffix}`, email: `tl-eng2-${uniqueSuffix}@test.local`, password: 'Password123!', role: 'Backend Developer', department: 'Engineering', status: 'active' }),
      Employee.create({ name: `TL SalesEmp ${uniqueSuffix}`, email: `tl-sales1-${uniqueSuffix}@test.local`, password: 'Password123!', role: 'Sales Rep', department: 'Sales', status: 'active' })
    ]);

    // Seed real workday records for engEmp1 on todayStr
    await Attendance.create({
      employee: engEmp1._id,
      employeeName: engEmp1.name,
      department: 'Engineering',
      attendanceDate: todayStr,
      checkInTime: at(0),
      checkOutTime: at(510),
      totalWorkingMinutes: 495,
      totalBreakMinutes: 15,
      status: 'checked-out',
      breaks: [{ breakStart: at(120), breakEnd: at(135), durationMinutes: 15, reason: 'Coffee Break' }]
    });

    await AuditLog.create({
      actor: engEmp1._id,
      actorName: engEmp1.name,
      actorRole: engEmp1.role,
      department: 'Engineering',
      action: 'AUTH_LOGIN',
      targetModel: 'Employee',
      targetId: String(engEmp1._id),
      description: 'Logged in',
      timestamp: at(15)
    });

    await Task.create({
      title: `Timeline Task ${uniqueSuffix}`,
      assignedTo: engEmp1._id,
      assignedBy: engMgr._id,
      department: 'Engineering',
      project: 'Timeline Integration',
      status: 'completed',
      plannedHours: 2,
      createdAt: at(60),
      completedAt: at(180)
    });

    await EmployeeActivitySession.create({
      sessionId: `TL-SES-${uniqueSuffix}`,
      employee: engEmp1._id,
      employeeName: engEmp1.name,
      department: 'Engineering',
      status: 'active',
      startedAt: at(30)
    });

    await EmployeeActivityEvent.create([
      {
        eventId: `TL-EVT1-${uniqueSuffix}`,
        employee: engEmp1._id,
        department: 'Engineering',
        sessionId: `TL-SES-${uniqueSuffix}`,
        eventType: 'visibility_hidden',
        visibilityState: 'hidden',
        windowFocused: false,
        serverTimestamp: at(105)
      },
      {
        eventId: `TL-EVT2-${uniqueSuffix}`,
        employee: engEmp1._id,
        department: 'Engineering',
        sessionId: `TL-SES-${uniqueSuffix}`,
        eventType: 'visibility_visible',
        visibilityState: 'visible',
        windowFocused: true,
        awayDurationSeconds: 300,
        serverTimestamp: at(110)
      }
    ]);

    const doc = await WorkDocument.create({
      docId: `TL-DOC-${uniqueSuffix}`,
      title: `Spec ${uniqueSuffix}`,
      department: 'Engineering',
      uploadedBy: engEmp1._id,
      fileName: 'spec.pdf',
      visibility: 'department',
      createdAt: at(240)
    });

    await DocumentAccessRequest.create({
      requestId: `TL-REQ-${uniqueSuffix}`,
      document: doc._id,
      requestedBy: engEmp1._id,
      department: 'Engineering',
      reason: 'Need spec review',
      status: 'PENDING',
      createdAt: at(250)
    });

    await Leave.create({
      employee: engEmp1._id,
      employeeName: engEmp1.name,
      department: 'Engineering',
      leaveType: 'Casual Leave',
      startDate: at(600),
      endDate: at(600),
      days: 1,
      reason: 'Personal errand',
      status: 'Pending',
      createdAt: at(300)
    });

    serverProc = spawn(process.execPath, ['server.js'], {
      cwd: __dirname,
      env: { ...process.env, PORT: String(PORT), MONGO_URI: TEST_URI },
      stdio: 'ignore'
    });
    const health = await waitForHealth();
    check('Test server booted on emp-monitor-test', health.database?.name === 'emp-monitor-test');

    const tok = (u) => signAccessToken({ id: u._id, role: u.role, department: u.department, isAdmin: !!u.isAdmin });
    const adminTok = tok(admin);
    const engMgrTok = tok(engMgr);
    const salesMgrTok = tok(salesMgr);
    const eng1Tok = tok(engEmp1);
    const eng2Tok = tok(engEmp2);

    // 1. Unauthenticated rejected
    const unauth = await fetch(`${API_BASE}/workday-timeline/me?date=${todayStr}`);
    check('Unauthenticated /me rejected with 401', unauth.status === 401);

    // 2. Invalid date format rejected
    const badDate = await fetch(`${API_BASE}/workday-timeline/me?date=not-a-date`, { headers: { Authorization: `Bearer ${eng1Tok}` } });
    check('Invalid date format rejected with 400', badDate.status === 400);

    // 3. Employee /me returns own chronological timeline across all 6 categories
    const meRes = await fetch(`${API_BASE}/workday-timeline/me?date=${todayStr}&tzOffsetMinutes=0`, {
      headers: { Authorization: `Bearer ${eng1Tok}` }
    });
    const meData = await meRes.json();
    check('Employee /me returns 200 OK', meRes.status === 200 && meData.success);
    check('Employee /me includes attendance check-in & check-out', meData.categoryCounts.attendance >= 3);
    check('Employee /me includes break start & break end', meData.categoryCounts.breaks === 2);
    check('Employee /me includes task events', meData.categoryCounts.tasks >= 2);
    check('Employee /me includes browser visibility events', meData.categoryCounts.browser_activity >= 3);
    check('Employee /me includes document events', meData.categoryCounts.documents >= 2);
    check('Employee /me includes leave events', meData.categoryCounts.leave >= 1);

    const timestamps = meData.events.map((e) => new Date(e.timestamp).getTime());
    const sorted = [...timestamps].sort((a, b) => a - b);
    check('Events are sorted strictly chronologically', JSON.stringify(timestamps) === JSON.stringify(sorted));

    const uniqueIds = new Set(meData.events.map((e) => e.eventId));
    check('No duplicate eventIds in timeline', uniqueIds.size === meData.events.length);

    // 4. Employee cannot view peer or department timeline
    const empPeer = await fetch(`${API_BASE}/workday-timeline/employee/${engEmp1._id}?date=${todayStr}`, {
      headers: { Authorization: `Bearer ${eng2Tok}` }
    });
    check('Employee blocked from another employee timeline (403)', empPeer.status === 403);

    const empDept = await fetch(`${API_BASE}/workday-timeline/department?date=${todayStr}`, {
      headers: { Authorization: `Bearer ${eng1Tok}` }
    });
    check('Employee blocked from department timeline (403)', empDept.status === 403);

    // 5. Empty date returns zero events without fabricating records
    const emptyRes = await fetch(`${API_BASE}/workday-timeline/me?date=2020-01-01`, {
      headers: { Authorization: `Bearer ${eng1Tok}` }
    });
    const emptyData = await emptyRes.json();
    check('Empty date returns 0 events without synthetic records', emptyRes.status === 200 && emptyData.events.length === 0);

    // 6. Manager department overview & isolation
    const mgrDept = await fetch(`${API_BASE}/workday-timeline/department?date=${todayStr}`, {
      headers: { Authorization: `Bearer ${engMgrTok}` }
    });
    const mgrDeptData = await mgrDept.json();
    check('Manager receives own department overview (200)', mgrDept.status === 200 && mgrDeptData.department === 'Engineering');
    check('Manager department overview excludes Sales employees', mgrDeptData.employees.every((e) => e.department === 'Engineering'));

    const mgrCrossDept = await fetch(`${API_BASE}/workday-timeline/department?date=${todayStr}&department=Sales`, {
      headers: { Authorization: `Bearer ${engMgrTok}` }
    });
    check('Engineering Manager blocked from Sales department overview (403)', mgrCrossDept.status === 403);

    const mgrOwnEmp = await fetch(`${API_BASE}/workday-timeline/employee/${engEmp1._id}?date=${todayStr}`, {
      headers: { Authorization: `Bearer ${engMgrTok}` }
    });
    check('Engineering Manager can view Engineering employee timeline (200)', mgrOwnEmp.status === 200);

    const mgrCrossEmp = await fetch(`${API_BASE}/workday-timeline/employee/${salesEmp._id}?date=${todayStr}`, {
      headers: { Authorization: `Bearer ${engMgrTok}` }
    });
    check('Engineering Manager blocked from Sales employee timeline (403)', mgrCrossEmp.status === 403);

    const salesMgrCrossEmp = await fetch(`${API_BASE}/workday-timeline/employee/${engEmp1._id}?date=${todayStr}`, {
      headers: { Authorization: `Bearer ${salesMgrTok}` }
    });
    check('Sales Manager blocked from Engineering employee timeline (403)', salesMgrCrossEmp.status === 403);

    // 7. Admin access across departments
    const adminEmp = await fetch(`${API_BASE}/workday-timeline/employee/${engEmp1._id}?date=${todayStr}`, {
      headers: { Authorization: `Bearer ${adminTok}` }
    });
    const adminSales = await fetch(`${API_BASE}/workday-timeline/department?date=${todayStr}&department=Sales`, {
      headers: { Authorization: `Bearer ${adminTok}` }
    });
    check('Admin can inspect any employee timeline (200)', adminEmp.status === 200);
    check('Admin can inspect any department overview (200)', adminSales.status === 200);

    // Cleanup test fixtures in emp-monitor-test
    await Promise.all([
      Employee.deleteMany({ _id: { $in: [admin._id, engMgr._id, salesMgr._id, engEmp1._id, engEmp2._id, salesEmp._id] } }),
      Attendance.deleteMany({ employee: engEmp1._id }),
      Task.deleteMany({ assignedTo: engEmp1._id }),
      Leave.deleteMany({ employee: engEmp1._id }),
      WorkDocument.deleteMany({ _id: doc._id }),
      DocumentAccessRequest.deleteMany({ requestedBy: engEmp1._id }),
      EmployeeActivitySession.deleteMany({ employee: engEmp1._id }),
      EmployeeActivityEvent.deleteMany({ employee: engEmp1._id })
    ]);

    const prodEmpAfter = await prodConn.db.collection('employees').countDocuments();
    check('Original emp-monitor database remained 100% untouched', prodEmpAfter === prodEmpBefore);

    console.log(`\n=== WORKDAY TIMELINE TEST SUMMARY: ${passed} PASSED, ${failed} FAILED ===`);
    process.exitCode = failed > 0 ? 1 : 0;
  } catch (err) {
    console.error('Fatal timeline test error:', err);
    process.exitCode = 1;
  } finally {
    if (serverProc) serverProc.kill('SIGTERM');
    if (prodConn) await prodConn.close().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  }
})();
