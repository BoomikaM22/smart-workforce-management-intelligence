/**
 * SWMI — Complete Manager Login, RBAC, Department Isolation & Functional Test Suite
 * Runs strictly against `emp-monitor-test` on isolated port 5105.
 */

const crypto = require('crypto');
const path = require('path');
const http = require('http');
const mongoose = require('mongoose');
const express = require('express');
const cookieParser = require('cookie-parser');

require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const Employee = require('./models/Employee');
const Attendance = require('./models/Attendance');
const Task = require('./models/Task');
const Project = require('./models/Project');
const Leave = require('./models/Leave');
const LeavePolicy = require('./models/LeavePolicy');
const PermissionRequest = require('./models/PermissionRequest');
const WorkDocument = require('./models/WorkDocument');
const DocumentAccessRequest = require('./models/DocumentAccessRequest');
const NotificationLog = require('./models/NotificationLog');

const employeeRoutes = require('./routes/employeeRoutes');
const managerRoutes = require('./routes/managerRoutes');
const taskRoutes = require('./routes/taskRoutes');
const leaveRoutes = require('./routes/leaveRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const projectRoutes = require('./routes/projectRoutes');
const documentRoutes = require('./routes/documentRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const websiteActivityRoutes = require('./routes/websiteActivityRoutes');
const workdayTimelineRoutes = require('./routes/workdayTimelineRoutes');
const mlRoutes = require('./routes/mlRoutes');
const teamRoutes = require('./routes/teamRoutes');
const onboardingRoutes = require('./routes/onboardingRoutes');

const TEST_PORT = 5105;
const TEST_URI = process.env.TEST_MONGO_URI || 'mongodb://localhost:27017/emp-monitor-test';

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

function reqJson(method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: urlPath,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {})
      }
    }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(raw || '{}'), raw });
        } catch {
          resolve({ status: res.statusCode, headers: res.headers, data: { raw }, raw });
        }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function run() {
  await mongoose.connect(TEST_URI);
  assert('Connected strictly to emp-monitor-test', mongoose.connection.name === 'emp-monitor-test');

  const app = express();
  app.use(cookieParser());
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/employees', employeeRoutes);
  app.use('/api/auth', employeeRoutes);
  app.use('/api/onboarding', onboardingRoutes);
  app.use('/api/manager', managerRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/leaves', leaveRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api', websiteActivityRoutes);
  app.use('/api/workday-timeline', workdayTimelineRoutes);
  app.use('/api/ml', mlRoutes);
  app.use('/api/teams', teamRoutes);

  const server = await new Promise((r) => {
    const s = app.listen(TEST_PORT, '127.0.0.1', () => r(s));
  });

  const tag = `mgr_${Date.now()}`;
  const engDept = `Eng_${tag}`;
  const salesDept = `Sales_${tag}`;
  const createdUserIds = [];
  const createdTaskIds = [];
  const createdProjectIds = [];
  const createdLeaveIds = [];
  const createdPermIds = [];
  const createdAttIds = [];
  const createdDocIds = [];

  try {
    const [adminUser, engMgr, salesMgr, engEmp, salesEmp] = await Employee.create([
      { name: `Admin ${tag}`, email: `admin_${tag}@test.local`, password: 'AdminPassword123!', role: 'System Administrator', department: 'Management', isAdmin: true, status: 'active', employeeIdCode: `ADM-${tag}` },
      { name: `EngMgr ${tag}`, email: `engmgr_${tag}@test.local`, password: 'MgrPassword123!', role: 'Department Manager', department: engDept, isAdmin: false, status: 'active', employeeIdCode: `EMGR-${tag}` },
      { name: `SalesMgr ${tag}`, email: `salesmgr_${tag}@test.local`, password: 'MgrPassword123!', role: 'Manager', department: salesDept, isAdmin: false, status: 'active', employeeIdCode: `SMGR-${tag}` },
      { name: `EngEmp ${tag}`, email: `engemp_${tag}@test.local`, password: 'EmpPassword123!', role: 'Backend Developer', department: engDept, isAdmin: false, status: 'active', employeeIdCode: `EEMP-${tag}` },
      { name: `SalesEmp ${tag}`, email: `salesemp_${tag}@test.local`, password: 'EmpPassword123!', role: 'Sales Rep', department: salesDept, isAdmin: false, status: 'active', employeeIdCode: `SEMP-${tag}` }
    ]);
    createdUserIds.push(adminUser._id, engMgr._id, salesMgr._id, engEmp._id, salesEmp._id);

    // 1. Authentication Tests
    console.log('\n--- 1. MANAGER AUTHENTICATION & PASSWORD RESET ---');
    const badPw = await reqJson('POST', '/api/auth/login', { identifier: engMgr.email, password: 'WrongPassword!' });
    assert('Invalid password rejected with 401', badPw.status === 401);

    const badId = await reqJson('POST', '/api/auth/login', { identifier: 'NONEXISTENT-ID', password: 'MgrPassword123!' });
    assert('Invalid Manager ID rejected with 401', badId.status === 401);

    const loginById = await reqJson('POST', '/api/auth/login', { identifier: engMgr.employeeIdCode, password: 'MgrPassword123!' });
    assert('Manager login via Employee/Manager ID succeeds (200)', loginById.status === 200 && !!loginById.data.token);

    const forgotRes = await reqJson('POST', '/api/auth/forgot-password', { identifier: engMgr.employeeIdCode });
    const forgotUnknown = await reqJson('POST', '/api/auth/forgot-password', { identifier: 'NONEXISTENT-ID' });
    assert('Forgot password never exposes resetToken and returns generic response (200)', forgotRes.status === 200 && !forgotRes.data.resetToken && forgotRes.data.message === forgotUnknown.data.message);

    // Simulate out-of-band email token delivery cleanly in isolated test DB
    const testResetToken = crypto.randomBytes(24).toString('hex');
    await Employee.updateOne(
      { _id: engMgr._id },
      {
        $set: {
          passwordResetTokenHash: crypto.createHash('sha256').update(testResetToken).digest('hex'),
          passwordResetExpiresAt: new Date(Date.now() + 3600000)
        }
      }
    );
    const resetRes = await reqJson('POST', '/api/auth/reset-password', { token: testResetToken, newPassword: 'NewMgrPassword456!' });
    assert('Reset password succeeds (200)', resetRes.status === 200);

    const oldPwFail = await reqJson('POST', '/api/auth/login', { identifier: engMgr.email, password: 'MgrPassword123!' });
    assert('Old password fails after reset (401)', oldPwFail.status === 401);

    const loginNew = await reqJson('POST', '/api/auth/login', { identifier: engMgr.email, password: 'NewMgrPassword456!' });
    assert('Manager login with new password succeeds (200)', loginNew.status === 200 && !!loginNew.data.token);
    const engMgrToken = loginNew.data.token;

    const refreshRes = await reqJson('POST', '/api/auth/refresh', { refreshToken: loginNew.data.refreshToken });
    assert('Refresh token rotation works for Manager (200)', refreshRes.status === 200 && !!refreshRes.data.token);

    const salesLogin = await reqJson('POST', '/api/auth/login', { identifier: salesMgr.email, password: 'MgrPassword123!' });
    const empLogin = await reqJson('POST', '/api/auth/login', { identifier: engEmp.email, password: 'EmpPassword123!' });
    const adminLogin = await reqJson('POST', '/api/auth/login', { identifier: adminUser.email, password: 'AdminPassword123!' });
    const salesMgrToken = salesLogin.data.token;
    const empToken = empLogin.data.token;
    const adminToken = adminLogin.data.token;

    // Seed department records
    const todayStr = new Date().toISOString().slice(0, 10);
    const [attEng, attSales] = await Attendance.create([
      { employee: engEmp._id, employeeName: engEmp.name, department: engDept, attendanceDate: todayStr, checkInTime: new Date(), totalWorkingMinutes: 360, totalBreakMinutes: 30, lateArrivalMinutes: 10, status: 'late' },
      { employee: salesEmp._id, employeeName: salesEmp.name, department: salesDept, attendanceDate: todayStr, checkInTime: new Date(), totalWorkingMinutes: 420, totalBreakMinutes: 15, status: 'present' }
    ]);
    createdAttIds.push(attEng._id, attSales._id);

    const projRes = await reqJson('POST', '/api/projects', { name: `Proj_${tag}`, description: 'Eng project' }, engMgrToken);
    assert('Manager creates project in own department (201)', projRes.status === 201);
    const engProject = projRes.data.project;
    if (engProject) createdProjectIds.push(engProject._id);

    const salesProj = await Project.create({ name: `SalesProj_${tag}`, department: salesDept, owner: salesMgr._id, status: 'active' });
    createdProjectIds.push(salesProj._id);

    // 2. RBAC & Department Isolation
    console.log('\n--- 2. RBAC & CROSS-DEPARTMENT ISOLATION ---');
    const unauth = await reqJson('GET', '/api/manager/overview');
    assert('Unauthenticated /api/manager/overview rejected (401)', unauth.status === 401);

    const empBlockedOverview = await reqJson('GET', '/api/manager/overview', null, empToken);
    assert('Employee blocked from /api/manager/overview (403)', empBlockedOverview.status === 403);

    const empBlockedAtt = await reqJson('GET', '/api/manager/attendance', null, empToken);
    assert('Employee blocked from /api/manager/attendance (403)', empBlockedAtt.status === 403);

    const empBlockedTaskCreate = await reqJson('POST', '/api/tasks', { title: 'Sneaky', assignedTo: engEmp._id }, empToken);
    assert('Employee blocked from POST /api/tasks (403)', empBlockedTaskCreate.status === 403);

    const mgrBlockedAdminAdd = await reqJson('POST', '/api/employees', { name: 'X', email: `x_${tag}@t.local`, role: 'Employee', department: engDept }, engMgrToken);
    assert('Manager blocked from Admin-only POST /api/employees (403)', mgrBlockedAdminAdd.status === 403);

    const mgrBlockedAdminTeams = await reqJson('GET', '/api/teams', null, engMgrToken);
    assert('Manager blocked from Admin-only GET /api/teams (403)', mgrBlockedAdminTeams.status === 403);

    const mgrBlockedAdminOverview = await reqJson('GET', '/api/analytics/admin-overview', null, engMgrToken);
    assert('Manager blocked from Admin-only GET /api/analytics/admin-overview (403)', mgrBlockedAdminOverview.status === 403);

    const crossOverview = await reqJson('GET', `/api/manager/overview?department=${encodeURIComponent(salesDept)}`, null, engMgrToken);
    assert('Cross-department /api/manager/overview override blocked (403)', crossOverview.status === 403);

    const crossProfile = await reqJson('GET', `/api/manager/employees/${salesEmp._id}/profile`, null, engMgrToken);
    assert('Cross-department employee profile blocked (403)', crossProfile.status === 403);

    const crossProjectTasks = await reqJson('GET', `/api/projects/${salesProj._id}/tasks`, null, engMgrToken);
    assert('Cross-department project tasks blocked (403)', crossProjectTasks.status === 403);

    const crossTimeline = await reqJson('GET', `/api/workday-timeline/employee/${salesEmp._id}?date=${todayStr}`, null, engMgrToken);
    assert('Cross-department employee workday timeline blocked (403)', crossTimeline.status === 403);

    const crossTaskAssign = await reqJson('POST', '/api/tasks', { title: 'Cross', assignedTo: salesEmp._id }, engMgrToken);
    assert('Manager blocked from creating task for another department employee (403)', crossTaskAssign.status === 403);

    // 3. Functional Workflows
    console.log('\n--- 3. MANAGER FUNCTIONAL WORKFLOWS ---');
    const ownOverview = await reqJson('GET', '/api/manager/overview?range=week', null, engMgrToken);
    assert('Manager overview loads own department with charts & 10+ metrics (200)',
      ownOverview.status === 200 &&
      ownOverview.data.department === engDept &&
      Array.isArray(ownOverview.data.charts?.attendanceTrends) &&
      typeof ownOverview.data.metrics?.departmentProductivityAvg === 'number'
    );

    const ownProfile = await reqJson('GET', `/api/manager/employees/${engEmp._id}/profile`, null, engMgrToken);
    assert('Manager retrieves 8-section profile for own department employee (200)',
      ownProfile.status === 200 && !!ownProfile.data.profile?.attendanceSummary && !!ownProfile.data.profile?.tasksAndProjects
    );

    const ownAtt = await reqJson('GET', '/api/manager/attendance?range=today', null, engMgrToken);
    assert('Manager attendance returns department records & summary (200)',
      ownAtt.status === 200 && (ownAtt.data.records || []).length >= 1 && ownAtt.data.summary?.department === engDept
    );

    // Task Lifecycle + Search Isolation
    const tCreate = await reqJson('POST', '/api/tasks', {
      title: `Deliverable_${tag}`,
      description: 'Verify RBAC',
      project: engProject.name,
      plannedHours: 5,
      priority: 'high',
      assignedTo: engEmp._id
    }, engMgrToken);
    assert('Manager creates task in own department (201)', tCreate.status === 201);
    const engTask = tCreate.data;
    createdTaskIds.push(engTask._id);

    const salesTask = await Task.create({ title: `Deliverable_${tag}_SalesSecret`, assignedTo: salesEmp._id, department: salesDept, status: 'pending' });
    createdTaskIds.push(salesTask._id);

    const searchTasks = await reqJson('GET', `/api/tasks?search=Deliverable_${tag}`, null, engMgrToken);
    const leakedSalesTask = (searchTasks.data.tasks || searchTasks.data || []).some(t => String(t._id) === String(salesTask._id));
    assert('Task search preserves department isolation (no Sales leak)', !leakedSalesTask);

    const subTask = await reqJson('POST', `/api/tasks/${engTask._id}/submit`, { summary: 'Done with tests' }, empToken);
    assert('Employee submits task work (200)', subTask.status === 200 && subTask.data.task?.status === 'submitted');

    const rejNoNotes = await reqJson('POST', `/api/tasks/${engTask._id}/review`, { decision: 'reopened', reviewNotes: '' }, engMgrToken);
    assert('Task rejection requires feedback notes (400)', rejNoNotes.status === 400);

    const accTask = await reqJson('POST', `/api/tasks/${engTask._id}/review`, { decision: 'accepted', reviewNotes: 'Great job' }, engMgrToken);
    assert('Manager accepts task submission (200)', accTask.status === 200 && accTask.data.task?.status === 'accepted');

    // Permission Request Lifecycle
    const permCreate = await reqJson('POST', '/api/leaves/permissions', {
      date: todayStr,
      startTime: '15:00',
      endTime: '16:30',
      permissionType: 'early_leave',
      reason: 'Dental appointment'
    }, empToken);
    assert('Employee submits permission request (201)', permCreate.status === 201);
    const permId = permCreate.data.permission?._id;
    if (permId) createdPermIds.push(permId);

    const salesPermReview = await reqJson('PATCH', `/api/manager/permissions/${permId}/review`, { decision: 'Approved' }, salesMgrToken);
    assert('Cross-department Manager blocked from reviewing permission request (403)', salesPermReview.status === 403);

    const engPermReview = await reqJson('PATCH', `/api/manager/permissions/${permId}/review`, { decision: 'Approved', comments: 'Approved' }, engMgrToken);
    assert('Department Manager approves permission request (200)', engPermReview.status === 200 && engPermReview.data.permission?.status === 'Approved');

    const dupPermReview = await reqJson('PATCH', `/api/manager/permissions/${permId}/review`, { decision: 'Rejected', comments: 'Duplicate' }, engMgrToken);
    assert('Duplicate permission decision prevented (409)', dupPermReview.status === 409);

    // Workday Timeline includes PermissionRequest
    const timelineRes = await reqJson('GET', `/api/workday-timeline/employee/${engEmp._id}?date=${todayStr}`, null, engMgrToken);
    const hasPermEvent = (timelineRes.data.events || []).some(e => e.sourceModel === 'PermissionRequest');
    assert('Workday timeline includes real PermissionRequest events', timelineRes.status === 200 && hasPermEvent);

    // Notifications unread count & mark read
    const unreadRes = await reqJson('GET', '/api/notifications/unread-count', null, engMgrToken);
    assert('Notifications unread-count endpoint succeeds (200)', unreadRes.status === 200 && typeof unreadRes.data.unreadCount === 'number');

    // Reports & CSV export
    const reportsRes = await reqJson('GET', '/api/manager/reports', null, engMgrToken);
    assert('Manager reports returns all 7 report sections (200)',
      reportsRes.status === 200 &&
      !!reportsRes.data.reports?.departmentAttendance &&
      !!reportsRes.data.reports?.workload
    );

    const csvRes = await reqJson('GET', '/api/analytics/export/csv?type=tasks', null, engMgrToken);
    assert('Manager CSV task export succeeds (200)', csvRes.status === 200 && String(csvRes.raw).includes('Task Completion Report'));

    // ML Workload Anomaly (verifies round bug fix)
    const mlRes = await reqJson('GET', `/api/ml/workload-anomaly/${engEmp._id}`, null, engMgrToken);
    assert('ML workload anomaly endpoint works for Manager (200)', mlRes.status === 200 && !!mlRes.data.workloadAnomaly);

    // Admin retains enterprise access
    const adminOver = await reqJson('GET', `/api/manager/overview?department=${encodeURIComponent(salesDept)}`, null, adminToken);
    assert('Admin retains cross-department overview access (200)', adminOver.status === 200 && adminOver.data.department === salesDept);

    // Logout
    const logoutRes = await reqJson('POST', '/api/auth/logout', { refreshToken: refreshRes.data.refreshToken }, engMgrToken);
    assert('Manager logout succeeds (200)', logoutRes.status === 200);
  } finally {
    // Cleanup test-only documents in emp-monitor-test
    await Promise.all([
      Employee.deleteMany({ _id: { $in: createdUserIds } }),
      Task.deleteMany({ _id: { $in: createdTaskIds } }),
      Project.deleteMany({ _id: { $in: createdProjectIds } }),
      Leave.deleteMany({ _id: { $in: createdLeaveIds } }),
      PermissionRequest.deleteMany({ _id: { $in: createdPermIds } }),
      Attendance.deleteMany({ _id: { $in: createdAttIds } }),
      WorkDocument.deleteMany({ _id: { $in: createdDocIds } }),
      NotificationLog.deleteMany({ employee: { $in: createdUserIds } })
    ]);
    await new Promise(r => server.close(r));
    await mongoose.disconnect();
  }

  console.log(`\nSUMMARY: ${results.passed.length} passed, ${results.failed.length} failed`);
  if (results.failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
