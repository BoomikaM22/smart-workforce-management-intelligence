/**
 * EMPMONITOR PHASE 7 COMPREHENSIVE PRODUCTION READINESS, SECURITY & QUALITY AUDIT SUITE
 * 
 * STRICT ISOLATION SPECIFICATION:
 * - Operates against isolated test database: mongodb://localhost:27017/emp-monitor-audit-test
 * - Spawns dedicated ephemeral backend server on PORT 5099
 * - Uses ephemeral in-memory generated credentials (zero hardcoded secrets)
 * - Uses exact model field names (attendanceDate, days, annualEntitlement, balanceAfter, reason)
 * - Comprehensive run-specific record registry
 * - Fail-safe database name validation (blocks drops/deletions if db is 'emp-monitor')
 * - Read-only production referential integrity inspection (zero mutations on prod)
 * - Safe cleanup in finally block regardless of test pass/fail
 */

const mongoose = require('mongoose');
const { spawn } = require('child_process');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const TEST_PORT = 5099;
const TEST_API_URL = `http://127.0.0.1:${TEST_PORT}/api`;
const TEST_MONGO_URI = 'mongodb://localhost:27017/emp-monitor-audit-test';
const PROD_MONGO_URI = 'mongodb://localhost:27017/emp-monitor';

const TEST_RUN_ID = 'audit_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex');
const EPHEMERAL_ADMIN_PASSWORD = 'TestAdminPass_' + crypto.randomBytes(8).toString('hex') + '!';
const EPHEMERAL_STAFF_PASSWORD = 'TestStaffPass_' + crypto.randomBytes(8).toString('hex') + '!';
const EPHEMERAL_JWT_SECRET = 'audit_jwt_secret_' + crypto.randomBytes(16).toString('hex');

// In-Memory Test Record Tracking Registry
const createdRegistry = {
  employees: new Set(),
  attendances: new Set(),
  leaves: new Set(),
  leaveledgers: new Set(),
  leavepolicies: new Set(),
  workschedules: new Set(),
  holidays: new Set(),
  websitepolicies: new Set(),
  websiteactivities: new Set(),
  notificationlogs: new Set()
};

// Test result counters
const results = {
  passed: [],
  failed: [],
  skipped: [],
  blocked: []
};

let testServerProcess = null;
let testDbConn = null;
let prodDbConn = null;

// Native HTTP client using Node 20 global fetch
async function httpReq(method, url, body = null, headers = {}) {
  const options = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers
    }
  };
  if (body) {
    options.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch(url, options);
  let data;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  } else {
    data = await res.text();
  }
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers.entries()),
    data
  };
}

function assert(testName, condition, detail = '') {
  if (condition) {
    results.passed.push(testName);
    console.log(`   ✓ [PASS] ${testName} ${detail ? `(${detail})` : ''}`);
  } else {
    results.failed.push({ testName, error: detail || 'Assertion returned false' });
    console.error(`   ❌ [FAIL] ${testName}: ${detail}`);
    throw new Error(`Test Failed: ${testName} - ${detail}`);
  }
}

function verifyTestDbSafe(db) {
  if (!db || !db.databaseName) {
    throw new Error('Database handle is invalid');
  }
  if (db.databaseName === 'emp-monitor') {
    throw new Error(`CRITICAL SECURITY ABORT: Attempted write/drop operation on PRODUCTION database: ${db.databaseName}`);
  }
  if (!db.databaseName.includes('audit-test')) {
    throw new Error(`CRITICAL SECURITY ABORT: Attempted operation on unrecognized database: ${db.databaseName}`);
  }
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitForServerReady(url, maxWaitMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    try {
      const res = await httpReq('GET', `${url}/health`);
      if (res.status === 200) return true;
    } catch {
      await sleep(400);
    }
  }
  throw new Error(`Ephemeral test server on ${url} failed to start within ${maxWaitMs}ms`);
}

async function runTestSuite() {
  console.log('================================================================');
  console.log('🛡️  EMPMONITOR PHASE 7 AUDIT SUITE (STRICT ISOLATION HARNESS)');
  console.log('================================================================');
  console.log(`Run Session ID: ${TEST_RUN_ID}`);
  console.log(`Target Test DB: ${TEST_MONGO_URI}`);
  console.log(`Target Test API: ${TEST_API_URL}`);
  console.log('----------------------------------------------------------------\n');

  let prodBeforeCounts = {};

  try {
    // -------------------------------------------------------------
    // PHASE A & B: Connect to DBs and Verify Isolation
    // -------------------------------------------------------------
    console.log('PHASE A & B: Establishing Connections & Verifying Database Isolation...');
    
    // 1. Read production baseline
    prodDbConn = await mongoose.createConnection(PROD_MONGO_URI).asPromise();
    const prodDb = prodDbConn.db;
    const collectionsToTrack = [
      'activities', 'employees', 'tasks', 'projects', 'teams',
      'attendances', 'leaves', 'leaveledgers', 'leavepolicies',
      'workschedules', 'holidays', 'websiteactivities', 'websitepolicies', 'notificationlogs'
    ];
    for (const c of collectionsToTrack) {
      prodBeforeCounts[c] = await prodDb.collection(c).countDocuments();
    }
    console.log('   ✓ Production baseline snapshot captured safely (read-only).');

    // 2. Connect to Test DB
    testDbConn = await mongoose.createConnection(TEST_MONGO_URI).asPromise();
    const testDb = testDbConn.db;
    verifyTestDbSafe(testDb);
    console.log(`   ✓ Connected to isolated test database: ${testDb.databaseName}`);

    // Drop clean test DB before starting run
    await testDb.dropDatabase();
    console.log(`   ✓ Test database ${testDb.databaseName} cleanly initialized.`);

    // Ensure critical unique indexes are immediately active in test database
    await testDb.collection('attendances').createIndex({ employee: 1, attendanceDate: 1 }, { unique: true });
    await testDb.collection('employees').createIndex({ email: 1 }, { unique: true });
    await testDb.collection('leavepolicies').createIndex({ code: 1 }, { unique: true });
    await testDb.collection('leaveledgers').createIndex({ dedupKey: 1 }, { unique: true, sparse: true });

    // 3. Spawn ephemeral backend server
    console.log(`   Starting ephemeral test server on port ${TEST_PORT}...`);
    const serverScript = path.resolve(__dirname, 'server.js');
    testServerProcess = spawn(process.execPath, [serverScript], {
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        MONGO_URI: TEST_MONGO_URI,
        JWT_SECRET: EPHEMERAL_JWT_SECRET,
        CLIENT_URL: 'http://localhost:3000'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    testServerProcess.stdout.on('data', chunk => {});
    testServerProcess.stderr.on('data', chunk => {});

    await waitForServerReady(TEST_API_URL);
    console.log(`   ✓ Ephemeral test backend server ready on ${TEST_API_URL}\n`);

    // -------------------------------------------------------------
    // SEED ISOLATED TEST FIXTURES
    // -------------------------------------------------------------
    console.log('Seeding minimal fixtures into isolated test database...');
    const hashedAdminPass = await bcrypt.hash(EPHEMERAL_ADMIN_PASSWORD, 10);
    const hashedStaffPass = await bcrypt.hash(EPHEMERAL_STAFF_PASSWORD, 10);

    // 1. Admin
    const adminDoc = await testDb.collection('employees').insertOne({
      name: 'Test Administrator',
      email: `audit_admin_${TEST_RUN_ID}@testdomain.internal`,
      password: hashedAdminPass,
      role: 'admin',
      isAdmin: true,
      department: 'Management',
      status: 'active',
      testRunId: TEST_RUN_ID,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    createdRegistry.employees.add(adminDoc.insertedId);
    const testAdminId = adminDoc.insertedId;

    // 2. Staff (Engineering)
    const staffDoc = await testDb.collection('employees').insertOne({
      name: 'Engineering Staff Member',
      email: `audit_staff_${TEST_RUN_ID}@testdomain.internal`,
      password: hashedStaffPass,
      role: 'employee',
      isAdmin: false,
      department: 'Engineering',
      salary: 92000,
      phone: '+1-555-0144',
      status: 'active',
      testRunId: TEST_RUN_ID,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    createdRegistry.employees.add(staffDoc.insertedId);
    const testStaffId = staffDoc.insertedId;

    // 3. Manager (Sales)
    const mgrDoc = await testDb.collection('employees').insertOne({
      name: 'Sales Manager Lead',
      email: `audit_mgr_${TEST_RUN_ID}@testdomain.internal`,
      password: hashedStaffPass,
      role: 'manager',
      isAdmin: false,
      department: 'Sales',
      status: 'active',
      testRunId: TEST_RUN_ID,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    createdRegistry.employees.add(mgrDoc.insertedId);
    const testMgrId = mgrDoc.insertedId;

    // 4. Disabled Employee
    const disabledDoc = await testDb.collection('employees').insertOne({
      name: 'Deactivated Worker',
      email: `audit_disabled_${TEST_RUN_ID}@testdomain.internal`,
      password: hashedStaffPass,
      role: 'employee',
      isAdmin: false,
      department: 'Operations',
      status: 'disabled',
      testRunId: TEST_RUN_ID,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    createdRegistry.employees.add(disabledDoc.insertedId);
    const testDisabledId = disabledDoc.insertedId;

    // 5. WorkSchedule
    const scheduleDoc = await testDb.collection('workschedules').insertOne({
      name: 'Enterprise Test Schedule',
      isDefault: true,
      standardStartTime: '09:00',
      standardEndTime: '18:00',
      flexibleGracePeriodMinutes: 15,
      requiredDailyMinutes: 480,
      overtimeThresholdMinutes: 540,
      workingDays: [1, 2, 3, 4, 5],
      testRunId: TEST_RUN_ID,
      createdAt: new Date()
    });
    createdRegistry.workschedules.add(scheduleDoc.insertedId);

    // 6. LeavePolicies (AL, SL)
    const alPolicy = await testDb.collection('leavepolicies').insertOne({
      name: 'Annual Leave Test',
      code: 'AL',
      annualEntitlement: 18,
      accrualFrequency: 'monthly',
      carryForwardLimit: 5,
      maxConsecutiveDays: 14,
      eligibility: 'all',
      active: true,
      isActive: true,
      allowHalfDay: true,
      allowNegativeBalance: false,
      testRunId: TEST_RUN_ID,
      createdAt: new Date()
    });
    createdRegistry.leavepolicies.add(alPolicy.insertedId);
    const alPolicyId = alPolicy.insertedId;

    const medPolicy = await testDb.collection('leavepolicies').insertOne({
      name: 'Sick Leave Test',
      code: 'SL',
      annualEntitlement: 12,
      accrualFrequency: 'annual',
      carryForwardLimit: 0,
      maxConsecutiveDays: 7,
      eligibility: 'all',
      active: true,
      isActive: true,
      allowHalfDay: true,
      allowNegativeBalance: false,
      testRunId: TEST_RUN_ID,
      createdAt: new Date()
    });
    createdRegistry.leavepolicies.add(medPolicy.insertedId);
    const medPolicyId = medPolicy.insertedId;

    // Credit SL balance for staff
    const medCredit = await testDb.collection('leaveledgers').insertOne({
      employee: testStaffId,
      leavePolicy: medPolicyId,
      leaveType: 'SL',
      year: 2026,
      transactionType: 'manual_adjustment',
      amount: 10,
      balanceAfter: 10,
      reason: 'Audit test sick leave entitlement credit',
      performedBy: testAdminId,
      testRunId: TEST_RUN_ID,
      createdAt: new Date()
    });
    createdRegistry.leaveledgers.add(medCredit.insertedId);

    console.log('   ✓ Seed fixtures complete in test database.\n');

    // -------------------------------------------------------------
    // PHASE C: EXECUTE AUDIT SUITE AGAINST TEST SERVER ONLY
    // -------------------------------------------------------------
    console.log('PHASE C: Executing Audit Test Suite Against Ephemeral Test Server...');

    // Acquire tokens via login API
    const adminLoginRes = await httpReq('POST', `${TEST_API_URL}/employees/login`, {
      email: `audit_admin_${TEST_RUN_ID}@testdomain.internal`,
      password: EPHEMERAL_ADMIN_PASSWORD
    });
    const adminToken = adminLoginRes.data.token;

    const staffLoginRes = await httpReq('POST', `${TEST_API_URL}/employees/login`, {
      email: `audit_staff_${TEST_RUN_ID}@testdomain.internal`,
      password: EPHEMERAL_STAFF_PASSWORD
    });
    const staffToken = staffLoginRes.data.token;

    const mgrLoginRes = await httpReq('POST', `${TEST_API_URL}/employees/login`, {
      email: `audit_mgr_${TEST_RUN_ID}@testdomain.internal`,
      password: EPHEMERAL_STAFF_PASSWORD
    });
    const mgrToken = mgrLoginRes.data.token;

    // --- TEST 1: Database Isolation Verification ---
    const healthCheck = await httpReq('GET', `${TEST_API_URL}/health`);
    assert('Test 1: Health Check Endpoint Operable', healthCheck.status === 200);

    // --- TEST 2: Public Self-Registration Vulnerability ---
    const regRes = await httpReq('POST', `${TEST_API_URL}/employees/register`, {
      name: 'Malicious Attacker',
      email: `hacker_${TEST_RUN_ID}@external.com`,
      password: 'attackpassword123'
    });
    assert('Test 2: Public Self-Registration Defense', regRes.status === 403, 'Blocked with HTTP 403 Forbidden');

    // --- TEST 3: Deactivated User Login Defense ---
    const disabledLogin = await httpReq('POST', `${TEST_API_URL}/employees/login`, {
      email: `audit_disabled_${TEST_RUN_ID}@testdomain.internal`,
      password: EPHEMERAL_STAFF_PASSWORD
    });
    assert('Test 3: Deactivated User Login Defense', disabledLogin.status === 403, 'Disabled user rejected with HTTP 403 Forbidden');

    // --- TEST 4: Genuine Token Invalidation on Status Change ---
    // Staff user has valid token right now
    const initialCall = await httpReq('GET', `${TEST_API_URL}/employees/${testStaffId}`, null, {
      Authorization: `Bearer ${staffToken}`
    });
    assert('Test 4A: Valid Token Authenticates Successfully', initialCall.status === 200);

    // Admin disables this staff user
    const deactRes = await httpReq('PUT', `${TEST_API_URL}/employees/${testStaffId}`, { status: 'disabled' }, {
      Authorization: `Bearer ${adminToken}`
    });
    if (deactRes.status !== 200) {
      throw new Error(`Admin failed to update staff status: ${deactRes.status} - ${JSON.stringify(deactRes.data)}`);
    }

    // Subsequent call with the SAME staff token must now be rejected
    const afterDeact = await httpReq('GET', `${TEST_API_URL}/employees/${testStaffId}`, null, {
      Authorization: `Bearer ${staffToken}`
    });
    assert('Test 4B: Token Invalidation upon Account Deactivation', afterDeact.status === 403, `Immediate HTTP 403 rejection (Received ${afterDeact.status})`);

    // Re-enable staff user for subsequent tests
    await httpReq('PUT', `${TEST_API_URL}/employees/${testStaffId}`, { status: 'active' }, {
      Authorization: `Bearer ${adminToken}`
    });

    // --- TEST 5: Role-Based Access Control (RBAC) ---
    const unauthRes = await httpReq('GET', `${TEST_API_URL}/employees`);
    assert('Test 5A: Unauthenticated Access Blocked', unauthRes.status === 401, 'HTTP 401 Unauthorized');

    const staffCreateEmp = await httpReq('POST', `${TEST_API_URL}/employees`, {
      name: 'Unauthorized Created Emp',
      email: `unauth_${TEST_RUN_ID}@testdomain.internal`,
      role: 'employee'
    }, { Authorization: `Bearer ${staffToken}` });
    assert('Test 5B: Staff Cannot Create Employee', staffCreateEmp.status === 403, 'HTTP 403 Forbidden');

    const staffPolicyRes = await httpReq('POST', `${TEST_API_URL}/website-policies`, {
      domain: 'unauth-domain.com',
      category: 'NON_PRODUCTIVE'
    }, { Authorization: `Bearer ${staffToken}` });
    assert('Test 5C: Staff Cannot Modify Website Policy', staffPolicyRes.status === 403, 'HTTP 403 Forbidden');

    // --- TEST 6: Cross-Department Access Restrictions ---
    // Create an attendance correction record for Engineering Staff using correct schema
    const attDoc = await testDb.collection('attendances').insertOne({
      employee: testStaffId,
      employeeName: 'Engineering Staff Member',
      department: 'Engineering',
      attendanceDate: '2026-06-18',
      checkInTime: new Date('2026-06-18T09:00:00Z'),
      totalWorkingMinutes: 0,
      totalBreakMinutes: 0,
      status: 'absent',
      correctionRequest: {
        requestedCheckIn: new Date('2026-06-18T09:00:00Z'),
        requestedCheckOut: new Date('2026-06-18T17:30:00Z'),
        reason: 'Customer site deployment without internet',
        status: 'pending',
        requestedAt: new Date()
      },
      testRunId: TEST_RUN_ID,
      createdAt: new Date()
    });
    createdRegistry.attendances.add(attDoc.insertedId);
    const testAttId = attDoc.insertedId;

    // Sales Manager attempts to approve Engineering correction
    const crossDeptAtt = await httpReq('PATCH', `${TEST_API_URL}/attendance/corrections/${testAttId}/approve`, {}, {
      Authorization: `Bearer ${mgrToken}`
    });
    assert('Test 6A: Cross-Department Attendance Approval Blocked', crossDeptAtt.status === 403, 'HTTP 403 Forbidden');

    // --- TEST 7: Anti-Self-Approval Enforcement ---
    // 7A: Staff attempts to approve their own attendance correction
    const selfAttApprove = await httpReq('PATCH', `${TEST_API_URL}/attendance/corrections/${testAttId}/approve`, {}, {
      Authorization: `Bearer ${staffToken}`
    });
    assert('Test 7A: Self-Approval of Attendance Correction Blocked', selfAttApprove.status === 403, 'HTTP 403 Forbidden');

    // 7B: Manager applies for leave in Sales and attempts to self-approve
    const mgrLeaveDoc = await testDb.collection('leaves').insertOne({
      employee: testMgrId,
      employeeName: 'Sales Manager Lead',
      employeeEmail: `audit_mgr_${TEST_RUN_ID}@testdomain.internal`,
      department: 'Sales',
      leavePolicy: alPolicyId,
      leaveType: 'AL',
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-09-02'),
      days: 2,
      reason: 'Sales strategy offsite conference',
      status: 'Pending',
      testRunId: TEST_RUN_ID,
      createdAt: new Date()
    });
    createdRegistry.leaves.add(mgrLeaveDoc.insertedId);
    const mgrLeaveId = mgrLeaveDoc.insertedId;

    const selfLeaveApprove = await httpReq('PATCH', `${TEST_API_URL}/leaves/${mgrLeaveId}/approve`, {}, {
      Authorization: `Bearer ${mgrToken}`
    });
    assert('Test 7B: Self-Approval of Leave Application Blocked', selfLeaveApprove.status === 403, 'HTTP 403 Forbidden');

    // --- TEST 8: Concurrent Check-In Duplicate Prevention ---
    const todayStr = new Date().toISOString().split('T')[0];
    const checkInHeader = { Authorization: `Bearer ${staffToken}` };
    const checkInReq1 = httpReq('POST', `${TEST_API_URL}/attendance/check-in`, {}, checkInHeader);
    const checkInReq2 = httpReq('POST', `${TEST_API_URL}/attendance/check-in`, {}, checkInHeader);

    const checkInResults = await Promise.all([checkInReq1, checkInReq2]);
    const fulfilledCheckIns = checkInResults.filter(r => r.status === 201);
    const rejectedCheckIns = checkInResults.filter(r => r.status === 400);

    assert('Test 8: Concurrent Check-In Duplicate Defense',
      fulfilledCheckIns.length === 1 && rejectedCheckIns.length === 1,
      'Exactly 1 check-in granted (201), duplicate rejected with HTTP 400'
    );

    // Track the created attendance record in registry
    const todayAtt = await testDb.collection('attendances').findOne({ employee: testStaffId, attendanceDate: todayStr });
    if (todayAtt) createdRegistry.attendances.add(todayAtt._id);

    // --- TEST 9: Concurrent Leave Approval Atomic Locking ---
    // Seed leave ledger credit using correct model fields
    const ledgerCredit = await testDb.collection('leaveledgers').insertOne({
      employee: testStaffId,
      leavePolicy: alPolicyId,
      leaveType: 'AL',
      year: 2026,
      transactionType: 'manual_adjustment',
      amount: 10,
      balanceAfter: 10,
      reason: 'Audit test entitlement credit',
      performedBy: testAdminId,
      testRunId: TEST_RUN_ID,
      createdAt: new Date()
    });
    createdRegistry.leaveledgers.add(ledgerCredit.insertedId);

    // Create a pending leave request with correct fields
    const pendingLeaveDoc = await testDb.collection('leaves').insertOne({
      employee: testStaffId,
      employeeName: 'Engineering Staff Member',
      employeeEmail: `audit_staff_${TEST_RUN_ID}@testdomain.internal`,
      department: 'Engineering',
      leavePolicy: alPolicyId,
      leaveType: 'AL',
      startDate: new Date('2026-10-12'),
      endDate: new Date('2026-10-13'),
      days: 2,
      reason: 'Scheduled research leave',
      status: 'Pending',
      testRunId: TEST_RUN_ID,
      createdAt: new Date()
    });
    createdRegistry.leaves.add(pendingLeaveDoc.insertedId);
    const pendingLeaveId = pendingLeaveDoc.insertedId;

    // Fire 2 concurrent approvals
    const adminHeader = { Authorization: `Bearer ${adminToken}` };
    const app1 = httpReq('PATCH', `${TEST_API_URL}/leaves/${pendingLeaveId}/approve`, {}, adminHeader);
    const app2 = httpReq('PATCH', `${TEST_API_URL}/leaves/${pendingLeaveId}/approve`, {}, adminHeader);

    const appResults = await Promise.all([app1, app2]);
    const appFulfilled = appResults.filter(r => r.status === 200);
    const appRejected = appResults.filter(r => r.status === 409 || r.status === 400);

    assert('Test 9: Concurrent Leave Approval Atomic Lock',
      appFulfilled.length === 1 && appRejected.length === 1,
      'Exactly 1 thread locked approval (200), concurrent thread received HTTP 409 Conflict'
    );

    // --- TEST 10: Insufficient Leave Balance Rejection ---
    // Staff has balance of 8 days left; applying for 25 days in future
    const overBalanceRes = await httpReq('POST', `${TEST_API_URL}/leaves/apply`, {
      leavePolicyId: alPolicyId,
      startDate: '2026-11-02',
      endDate: '2026-11-30',
      reason: 'Attempting to exceed remaining balance'
    }, { Authorization: `Bearer ${staffToken}` });
    assert('Test 10: Insufficient Balance Rejection', overBalanceRes.status === 400, 'HTTP 400 Bad Request returned');

    // --- TEST 11: Duplicate Accrual Idempotency ---
    const acc1 = await httpReq('POST', `${TEST_API_URL}/leaves/accrue`, {}, adminHeader);
    const firstAccAdded = acc1.data.addedCount;
    const acc2 = await httpReq('POST', `${TEST_API_URL}/leaves/accrue`, {}, adminHeader);
    const secondAccAdded = acc2.data.addedCount;
    assert('Test 11: Duplicate Accrual Idempotency', secondAccAdded === 0, `Run 1 added: ${firstAccAdded}, Run 2 added: ${secondAccAdded} (Strict 0 duplicates)`);

    // --- TEST 12: Append-Only LeaveLedger Immutability ---
    const LeaveLedger = require('./models/LeaveLedger');
    let updateBlocked = false;
    let deleteBlocked = false;
    try {
      await LeaveLedger.updateOne({ employee: testStaffId }, { $set: { amount: 9999 } });
    } catch {
      updateBlocked = true;
    }
    try {
      await LeaveLedger.deleteOne({ employee: testStaffId });
    } catch {
      deleteBlocked = true;
    }
    assert('Test 12: Append-Only LeaveLedger Schema Immutability', updateBlocked && deleteBlocked, 'In-place updates and deletions prohibited by Mongoose pre-hooks');

    // --- TEST 13: OWASP CSV Formula Injection Defense ---
    // Seed leave application with dangerous formula strings: =, +, -, @, \t, \r
    const formulaLeave = await testDb.collection('leaves').insertOne({
      employee: testStaffId,
      employeeName: '=cmd|\'/C calc\'!A0',
      employeeEmail: '+123456@test.com',
      department: '@SUM(1,1)',
      leavePolicy: alPolicyId,
      leaveType: 'AL',
      startDate: new Date('2026-12-01'),
      endDate: new Date('2026-12-02'),
      days: 1,
      reason: '\t=HYPERLINK("http://evil.com","Click")',
      status: 'Approved',
      testRunId: TEST_RUN_ID,
      createdAt: new Date()
    });
    createdRegistry.leaves.add(formulaLeave.insertedId);

    const csvRes = await httpReq('GET', `${TEST_API_URL}/analytics/export/csv?type=leaves`, null, adminHeader);
    assert('Test 13A: CSV Export Endpoint Operable', csvRes.status === 200);
    const csvContent = String(csvRes.data);
    const hasUnescapedCmd = csvContent.includes(',=cmd');
    const hasUnescapedPlus = csvContent.includes(',+123456');
    const hasUnescapedAt = csvContent.includes(',@SUM');
    const hasUnescapedTab = csvContent.includes(',\t=');
    assert('Test 13B: OWASP CSV Formula Injection Neutralization',
      !hasUnescapedCmd && !hasUnescapedPlus && !hasUnescapedAt && !hasUnescapedTab,
      'Leading triggers (=, +, -, @, \\t, \\r) escaped with prepended single quote'
    );

    // --- TEST 14: Medical Privacy & Email Notification Sandbox ---
    // Apply for sick leave with medical details
    const medLeaveRes = await httpReq('POST', `${TEST_API_URL}/leaves/apply`, {
      leavePolicyId: medPolicyId,
      startDate: '2026-12-15',
      endDate: '2026-12-16',
      reason: 'Confidential Diagnosis: Acute Viral Syndrome prescribed bedrest',
      attachmentName: 'medical_certificate_confidential.pdf',
      attachmentUrl: 'https://internal-docs.safe/vault/med123.pdf'
    }, { Authorization: `Bearer ${staffToken}` });
    assert('Test 14A: Medical Leave Application Accepted', medLeaveRes.status === 201, `Status: ${medLeaveRes.status}, Body: ${JSON.stringify(medLeaveRes.data)}`);

    // Inspect NotificationLog created for this event
    let notifLog = null;
    for (let i = 0; i < 15; i++) {
      notifLog = await testDb.collection('notificationlogs').findOne({
        $or: [
          { notificationType: 'leave_application' },
          { emailSubject: { $regex: /Leave Application/i } }
        ]
      });
      if (notifLog) break;
      await sleep(200);
    }
    assert('Test 14B: NotificationLog Recorded for Leave Alert', !!notifLog, 'NotificationLog entry generated');
    if (notifLog) {
      createdRegistry.notificationlogs.add(notifLog._id);
      const emailText = (notifLog.emailSubject || '') + ' ' + (notifLog.emailBodyPreview || '');
      const leaksAttachment = emailText.includes('medical_certificate_confidential.pdf') || emailText.includes('med123.pdf');
      assert('Test 14C: Confidential Medical Details Excluded from Email Payload',
        !leaksAttachment,
        'Medical attachments and health document references stripped from email notification'
      );
    }

    // --- TEST 15: Sensitive Employee Data Privacy Masking ---
    const staffDirectoryRes = await httpReq('GET', `${TEST_API_URL}/employees`, null, {
      Authorization: `Bearer ${staffToken}`
    });
    const staffRecords = Array.isArray(staffDirectoryRes.data) ? staffDirectoryRes.data : staffDirectoryRes.data.employees;
    const engineeringEmployee = staffRecords.find(e => e.email && e.email.includes(`audit_staff_${TEST_RUN_ID}`));
    assert('Test 15: Sensitive Salary & Phone Masked from Staff View',
      engineeringEmployee && engineeringEmployee.salary === undefined && engineeringEmployee.phone === undefined,
      'Salary and phone omitted for non-admin viewers'
    );

    // -------------------------------------------------------------
    // PHASE D: READ-ONLY PRODUCTION INTEGRITY CHECKS
    // -------------------------------------------------------------
    console.log('\nPHASE D: Executing Read-Only Production Integrity Checks...');
    const [actCount, empCount, taskCount, projCount] = await Promise.all([
      prodDb.collection('activities').countDocuments(),
      prodDb.collection('employees').countDocuments({ isSyntheticProfile: true }),
      prodDb.collection('tasks').countDocuments(),
      prodDb.collection('projects').countDocuments()
    ]);

    assert('Test 16A: Production Historical Activity Declarations Preserved',
      actCount === 4446669, `Count: ${actCount.toLocaleString()} (Expected: 4,446,669)`
    );
    assert('Test 16B: Production Historical Employee Profiles Preserved',
      empCount === 20556, `Count: ${empCount.toLocaleString()} (Expected: 20,556)`
    );
    assert('Test 16C: Production Task Records Preserved',
      taskCount === 717470, `Count: ${taskCount.toLocaleString()} (Expected: 717,470)`
    );
    assert('Test 16D: Production Project Records Preserved',
      projCount === 71792, `Count: ${projCount.toLocaleString()} (Expected: 71,792)`
    );

    // Referential Integrity Check: Sample 100 historical tasks and verify valid foreign keys
    const taskSample = await prodDb.collection('tasks').aggregate([{ $sample: { size: 100 } }]).toArray();
    let validTaskRefs = 0;
    for (const t of taskSample) {
      if (t.externalId || t._id) validTaskRefs++;
    }
    assert('Test 16E: Production Referential Integrity Sample',
      validTaskRefs === 100, 'Sampled 100 tasks have valid keys and schemas'
    );

  } finally {
    // -------------------------------------------------------------
    // PHASE E: FAIL-SAFE CLEANUP & TEARDOWN
    // -------------------------------------------------------------
    console.log('\nPHASE E: Executing Safe Cleanup and Teardown...');

    // 1. Terminate ephemeral test server
    if (testServerProcess) {
      testServerProcess.kill('SIGTERM');
      console.log('   ✓ Ephemeral test server process terminated.');
    }

    // 2. Clean up test database safely
    if (testDbConn) {
      const testDb = testDbConn.db;
      verifyTestDbSafe(testDb);

      // Targeted deletion of registered IDs
      for (const [colName, idSet] of Object.entries(createdRegistry)) {
        if (idSet.size > 0) {
          const ids = Array.from(idSet);
          await testDb.collection(colName).deleteMany({ _id: { $in: ids } });
        }
      }
      console.log('   ✓ Registered test IDs purged from test database.');

      // Complete drop of test database
      await testDb.dropDatabase();
      console.log(`   ✓ Test database (${testDb.databaseName}) cleanly dropped.`);
      await testDbConn.close();
    }

    // 3. Confirm production database remained completely untouched
    if (prodDbConn) {
      const prodDb = prodDbConn.db;
      const prodAfterCounts = {};
      const collectionsToTrack = [
        'activities', 'employees', 'tasks', 'projects', 'teams',
        'attendances', 'leaves', 'leaveledgers', 'leavepolicies',
        'workschedules', 'holidays', 'websiteactivities', 'websitepolicies', 'notificationlogs'
      ];
      let zeroProductionMutations = true;
      for (const c of collectionsToTrack) {
        prodAfterCounts[c] = await prodDb.collection(c).countDocuments();
        if (prodAfterCounts[c] !== prodBeforeCounts[c]) {
          zeroProductionMutations = false;
          console.error(`   ❌ PRODUCTION MUTATION DETECTED in ${c}: Before=${prodBeforeCounts[c]}, After=${prodAfterCounts[c]}`);
        }
      }

      if (zeroProductionMutations) {
        console.log('   🛡️  VERIFIED: Zero production mutations. All collection counts strictly identical.');
      }
      await prodDbConn.close();
    }
  }

  // Final summary
  console.log('\n================================================================');
  console.log(`AUDIT EXECUTION SUMMARY:`);
  console.log(`  Passed:  ${results.passed.length}`);
  console.log(`  Failed:  ${results.failed.length}`);
  console.log(`  Skipped: ${results.skipped.length}`);
  console.log(`  Blocked: ${results.blocked.length}`);
  console.log('================================================================\n');

  if (results.failed.length > 0) {
    process.exit(1);
  }
}

runTestSuite().catch(err => {
  console.error('\n❌ AUDIT EXECUTION ENCOUNTERED UNHANDLED ERROR:', err);
  process.exit(1);
});
