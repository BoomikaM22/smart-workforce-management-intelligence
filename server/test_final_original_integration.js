/**
 * SWMI — Final Enterprise Integration Test Suite
 * Tests Onboarding, Projects, Extended Task Submission/Review, Document Access Governance,
 * and emp-monitor-demo full-scale integrity (strictly read-only on emp-monitor).
 */

const crypto = require('crypto');
const path = require('path');
const http = require('http');
const mongoose = require('mongoose');
const express = require('express');
const cookieParser = require('cookie-parser');

require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const Employee = require('./models/Employee');
const Task = require('./models/Task');
const Project = require('./models/Project');
const WorkDocument = require('./models/WorkDocument');
const DocumentAccessRequest = require('./models/DocumentAccessRequest');
const AuditLog = require('./models/AuditLog');
const { signAccessToken } = require('./config/jwtConfig');

const onboardingRoutes = require('./routes/onboardingRoutes');
const projectRoutes = require('./routes/projectRoutes');
const taskRoutes = require('./routes/taskRoutes');
const documentRoutes = require('./routes/documentRoutes');

const TEST_PORT = 5102;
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
        try { resolve({ status: res.statusCode, data: JSON.parse(raw || '{}') }); }
        catch { resolve({ status: res.statusCode, data: { raw } }); }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function run() {
  await mongoose.connect(TEST_URI);
  assert('Connected to emp-monitor-test for enterprise feature tests', mongoose.connection.name === 'emp-monitor-test');

  const app = express();
  app.use(cookieParser());
  app.use(express.json());
  app.use('/api/onboarding', onboardingRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/documents', documentRoutes);

  const server = await new Promise((r) => { const s = app.listen(TEST_PORT, '127.0.0.1', () => r(s)); });
  const tag = `ent_${Date.now()}`;
  const createdUserIds = [];
  const createdTaskIds = [];
  const createdProjectIds = [];
  const createdDocIds = [];

  try {
    const [mgrEng, mgrSales, empEng, empOther] = await Employee.create([
      { name: `MgrEng ${tag}`, email: `mgreng_${tag}@test.local`, password: 'InitPassword123!', role: 'manager', department: `Eng_${tag}`, status: 'active' },
      { name: `MgrSales ${tag}`, email: `mgrsales_${tag}@test.local`, password: 'InitPassword123!', role: 'manager', department: `Sales_${tag}`, status: 'active' },
      { name: `EmpEng ${tag}`, email: `empeng_${tag}@test.local`, password: 'InitPassword123!', role: 'employee', department: `Eng_${tag}`, status: 'inactive' },
      { name: `EmpOther ${tag}`, email: `empother_${tag}@test.local`, password: 'InitPassword123!', role: 'employee', department: `Sales_${tag}`, status: 'active' }
    ]);
    createdUserIds.push(mgrEng._id, mgrSales._id, empEng._id, empOther._id);

    const mgrEngToken = signAccessToken({ id: mgrEng._id });
    const mgrSalesToken = signAccessToken({ id: mgrSales._id });
    const empToken = signAccessToken({ id: empEng._id });
    const empOtherToken = signAccessToken({ id: empOther._id });

    // 1. Onboarding: Invite -> Activate -> Change Password -> Forgot/Reset
    const inv = await reqJson('POST', '/api/onboarding/invite', { employeeId: empEng._id }, mgrEngToken);
    assert('Manager generates onboarding activation invite (200)', inv.status === 200 && Boolean(inv.data.activationToken));

    const act = await reqJson('POST', '/api/onboarding/activate', { token: inv.data.activationToken, newPassword: 'ActivatedPass99!' });
    const empAfterAct = await Employee.findById(empEng._id).lean();
    assert('Account activated, email verified, token cleared, status active', act.status === 200 && empAfterAct.isEmailVerified === true && empAfterAct.status === 'active' && !empAfterAct.activationTokenHash);

    const chg = await reqJson('POST', '/api/onboarding/change-password', { currentPassword: 'ActivatedPass99!', newPassword: 'ChangedPass88!' }, empToken);
    const empAfterChg = await Employee.findById(empEng._id).lean();
    assert('Self-service password change increments refreshTokenVersion', chg.status === 200 && empAfterChg.refreshTokenVersion > empAfterAct.refreshTokenVersion);

    const fgt = await reqJson('POST', '/api/onboarding/forgot-password', { identifier: empEng.email });
    const fgtUnknown = await reqJson('POST', '/api/onboarding/forgot-password', { identifier: 'nonexistent.user@test.local' });
    assert('Forgot password never exposes resetToken and prevents enumeration', fgt.status === 200 && !fgt.data.resetToken && fgt.data.message === fgtUnknown.data.message);

    // Simulate out-of-band email token delivery cleanly inside isolated test DB
    const testResetToken = crypto.randomBytes(24).toString('hex');
    await Employee.updateOne(
      { _id: empEng._id },
      {
        $set: {
          passwordResetTokenHash: crypto.createHash('sha256').update(testResetToken).digest('hex'),
          passwordResetExpiresAt: new Date(Date.now() + 3600000)
        }
      }
    );
    const rst = await reqJson('POST', '/api/onboarding/reset-password', { token: testResetToken, newPassword: 'ResetPass77!' });
    assert('Reset password flow succeeds with valid hashed token', rst.status === 200);

    // 2. Projects & Extended Task Lifecycle
    const projRes = await reqJson('POST', '/api/projects', { name: `Project_${tag}`, description: 'Enterprise demo project' }, mgrEngToken);
    assert('Manager creates project in own department (201)', projRes.status === 201 && Boolean(projRes.data.project?._id));
    if (projRes.data.project?._id) createdProjectIds.push(projRes.data.project._id);

    const empProjBlock = await reqJson('POST', '/api/projects', { name: 'Blocked' }, empToken);
    assert('Employee blocked from creating project (403)', empProjBlock.status === 403);

    const task = await Task.create({
      title: `Deliverable_${tag}`,
      assignedTo: empEng._id,
      assignedBy: mgrEng._id,
      department: `Eng_${tag}`,
      project: `Project_${tag}`,
      status: 'in-progress',
      plannedHours: 6
    });
    createdTaskIds.push(task._id);

    const subRes = await reqJson('POST', `/api/tasks/${task._id}/submit`, { summary: 'Completed API module', artifactUrl: 'https://repo.local/pr/1' }, empToken);
    assert('Assigned employee submits task work (status=submitted)', subRes.status === 200 && subRes.data.task?.status === 'submitted');

    const revReopen = await reqJson('POST', `/api/tasks/${task._id}/review`, { decision: 'reopened', reviewNotes: 'Add unit tests' }, mgrEngToken);
    assert('Manager can reopen submitted task (status=reopened)', revReopen.status === 200 && revReopen.data.task?.status === 'reopened');

    const revAccept = await reqJson('POST', `/api/tasks/${task._id}/review`, { decision: 'accepted', reviewNotes: 'Looks great' }, mgrEngToken);
    assert('Manager can accept task submission (status=accepted)', revAccept.status === 200 && revAccept.data.task?.status === 'accepted');

    // 3. Document Management, Real File Upload/Download, Versioning & Access Expiry
    const badFile = await reqJson('POST', '/api/documents', { title: 'Bad Exe', fileName: 'malware.exe', visibility: 'private' }, mgrEngToken);
    assert('Executable file upload (.exe) rejected (400)', badFile.status === 400);

    const samplePdfBase64 = Buffer.from('%PDF-1.4\n%SWMI Test Document\n').toString('base64');
    const docRes = await reqJson('POST', '/api/documents', {
      title: `Spec_${tag}`,
      fileName: 'architecture.pdf',
      mimeType: 'application/pdf',
      visibility: 'private',
      contentBase64: samplePdfBase64
    }, mgrEngToken);
    assert('Manager uploads real private PDF document (201, sizeBytes>0)', docRes.status === 201 && docRes.data.document?.sizeBytes > 0 && Boolean(docRes.data.document?.storagePath));
    const docId = docRes.data.document.docId;
    createdDocIds.push(docRes.data.document._id);

    const verRes = await reqJson('POST', `/api/documents/${docId}/versions`, { fileName: 'architecture_v2.pdf', contentBase64: samplePdfBase64 }, mgrEngToken);
    assert('Document version increments cleanly to v2', verRes.status === 200 && verRes.data.document?.version === 2);

    const unauthRead = await reqJson('GET', `/api/documents/${docId}`, null, empOtherToken);
    const unauthDl = await reqJson('GET', `/api/documents/${docId}/download`, null, empOtherToken);
    assert('Unauthorized employee blocked from reading & downloading private document (403)', unauthRead.status === 403 && unauthDl.status === 403);

    const reqAcc = await reqJson('POST', `/api/documents/${docId}/request-access`, { reason: 'Cross-team review' }, empOtherToken);
    assert('Employee submits document access request (201)', reqAcc.status === 201 && reqAcc.data.request?.status === 'PENDING');
    const requestId = reqAcc.data.request.requestId;

    const crossMgrApprove = await reqJson('POST', `/api/documents/requests/${requestId}/approve`, {}, mgrSalesToken);
    assert('Cross-department Manager blocked from approving document request (403)', crossMgrApprove.status === 403);

    const mgrApprove = await reqJson('POST', `/api/documents/requests/${requestId}/approve`, { expiresAt: new Date(Date.now() + 3600000).toISOString() }, mgrEngToken);
    const nowAllowedRead = await reqJson('GET', `/api/documents/${docId}`, null, empOtherToken);
    const nowAllowedDl = await reqJson('GET', `/api/documents/${docId}/download`, null, empOtherToken);
    assert('Owning Manager approves access and employee can read & download (200)', mgrApprove.status === 200 && nowAllowedRead.status === 200 && nowAllowedDl.status === 200);

    // Expired access blocks download/read automatically
    await DocumentAccessRequest.updateOne({ requestId }, { $set: { expiresAt: new Date(Date.now() - 60000) } });
    const expiredDl = await reqJson('GET', `/api/documents/${docId}/download`, null, empOtherToken);
    assert('Expired document access automatically blocked (403)', expiredDl.status === 403);

    const mgrRevoke = await reqJson('POST', `/api/documents/requests/${requestId}/revoke`, {}, mgrEngToken);
    const afterRevokeRead = await reqJson('GET', `/api/documents/${docId}`, null, empOtherToken);
    assert('Owning Manager revokes access and employee is blocked again (403)', mgrRevoke.status === 200 && afterRevokeRead.status === 403);

    // 4. Paginated Onboarding Employee List
    const onbList = await reqJson('GET', '/api/onboarding/employees?page=1&limit=10', null, mgrEngToken);
    assert('Manager paginated onboarding employee list scoped to department (200)', onbList.status === 200 && Array.isArray(onbList.data.employees) && onbList.data.employees.every((e) => e.department === `Eng_${tag}`));
  } finally {
    if (createdDocIds.length) {
      await DocumentAccessRequest.deleteMany({ document: { $in: createdDocIds } });
      await WorkDocument.deleteMany({ _id: { $in: createdDocIds } });
    }
    if (createdTaskIds.length) await Task.deleteMany({ _id: { $in: createdTaskIds } });
    if (createdProjectIds.length) await Project.deleteMany({ _id: { $in: createdProjectIds } });
    if (createdUserIds.length) {
      await mongoose.connection.db.collection('auditlogs').deleteMany({ actor: { $in: createdUserIds } });
      await Employee.deleteMany({ _id: { $in: createdUserIds } });
    }
    server.close();
    await mongoose.disconnect();
  }

  console.log(`\n=== ENTERPRISE INTEGRATION SUMMARY: ${results.passed.length} PASSED, ${results.failed.length} FAILED ===`);
  if (results.failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
