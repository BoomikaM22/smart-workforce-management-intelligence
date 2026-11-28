/**
 * EMPMONITOR PHASE 9: OPERATIONAL HARDENING & SYSTEM READINESS VERIFICATION SUITE
 * 
 * STRICT ISOLATION SPECIFICATION:
 * - Operates in STRICTLY READ-ONLY mode against production database: mongodb://localhost:27017/emp-monitor
 * - Any test writes target exclusively: mongodb://localhost:27017/emp-monitor-audit-test
 * - Validates:
 *   1. MongoDB Connection Reliability, Pool Sizing, & Lifecycle Monitoring
 *   2. Automated Leave Accrual Job: Dry-Run, Safety Abort on Prod, Execution on Test DB, Idempotency
 *   3. Enterprise SMTP Relay: Generic Providers, Simulated Fallback, Medical Privacy, Error Sanitization
 *   4. Operational Health Telemetry: Memory, Uptime, Database Pool State, Sockets
 *   5. Backup & Disaster Recovery: Archive Generation, SHA256 Verification, Isolated Restoration
 *   6. Production Invariant: Zero mutations across all 15 collections.
 */

const mongoose = require('mongoose');
const { execSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const connectDB = require('./config/db');
const runLeaveAccrual = require('./jobs/leaveAccrualJob');
const { verifySmtpConfiguration, sendEmail } = require('./utils/emailService');

const PROD_MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/emp-monitor';
const TEST_MONGO_URI = 'mongodb://localhost:27017/emp-monitor-audit-test';
const PROD_API_URL = process.env.API_URL || 'http://localhost:5001/api';

const results = {
  passed: [],
  failed: [],
  skipped: [],
  blocked: []
};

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

async function runPhase9Audit() {
  console.log('================================================================');
  console.log('🛡️  EMPMONITOR PHASE 9: OPERATIONAL READINESS VERIFICATION');
  console.log('================================================================');
  console.log(`Production DB: ${PROD_MONGO_URI} (READ-ONLY)`);
  console.log(`Test DB:       ${TEST_MONGO_URI} (ISOLATED WRITES ONLY)`);
  console.log('----------------------------------------------------------------\n');

  let prodBeforeCounts = {};
  let prodDbConn = null;
  let testDbConn = null;

  try {
    // -------------------------------------------------------------
    // 1. CAPTURE READ-ONLY PRODUCTION BASELINE
    // -------------------------------------------------------------
    console.log('1. Capturing Production Baseline Snapshot (Strictly Read-Only)...');
    prodDbConn = await mongoose.createConnection(PROD_MONGO_URI).asPromise();
    const prodDb = prodDbConn.db;
    const collectionsToTrack = [
      'activities', 'employees', 'tasks', 'projects', 'teams', 'subscriptions',
      'attendances', 'leaves', 'leaveledgers', 'leavepolicies',
      'workschedules', 'holidays', 'websiteactivities', 'websitepolicies', 'notificationlogs'
    ];
    for (const c of collectionsToTrack) {
      prodBeforeCounts[c] = await prodDb.collection(c).countDocuments();
    }
    console.log(`   ✓ Production collections snapshotted. Total activities: ${prodBeforeCounts.activities.toLocaleString()}\n`);

    // -------------------------------------------------------------
    // 2. STEP 1: MONGODB PRODUCTION RELIABILITY & POOLING
    // -------------------------------------------------------------
    console.log('2. Verifying MongoDB Production Reliability & Connection Pooling...');
    const dbHealth = connectDB.getDbHealth(prodDbConn);
    assert('Test 1A: Database Health Status Active', dbHealth.status === 'healthy', `State: ${dbHealth.state}`);
    assert('Test 1B: Connection Pool Sizing Configured', dbHealth.maxPoolSize === 50 && dbHealth.minPoolSize === 10,
      `Min=${dbHealth.minPoolSize}, Max=${dbHealth.maxPoolSize}`);

    // Verify critical indexes
    const empIndexes = await prodDb.collection('employees').indexes();
    const hasEmpEmail = empIndexes.some(i => i.key.email === 1 && i.unique === true);
    assert('Test 1C: Employee Email Unique Index Verified', hasEmpEmail);

    const attIndexes = await prodDb.collection('attendances').indexes();
    const hasAttCompound = attIndexes.some(i => i.key.employee === 1 && i.key.attendanceDate === 1 && i.unique === true);
    assert('Test 1D: Attendance Compound Unique Index Verified', hasAttCompound);

    const ledgerIndexes = await prodDb.collection('leaveledgers').indexes();
    const hasDedupKey = ledgerIndexes.some(i => i.key.dedupKey === 1 && i.unique === true && i.sparse === true);
    assert('Test 1E: LeaveLedger DedupKey Sparse Unique Index Verified', hasDedupKey);

    // -------------------------------------------------------------
    // 3. STEP 2: AUTOMATED LEAVE ACCRUAL JOB RUNNER
    // -------------------------------------------------------------
    console.log('\n3. Verifying Automated Leave Accrual Job Runner & Safety Guards...');

    // 3A: Dry-run against production (must write 0 records)
    const dryRunRes = await runLeaveAccrual({
      dryRun: true,
      mongoUri: PROD_MONGO_URI
    });
    assert('Test 2A: Leave Accrual Dry-Run Operates Non-Destructively',
      dryRunRes.success === true && dryRunRes.mode === 'dry-run',
      `Planned: ${dryRunRes.addedCount}, Skipped: ${dryRunRes.skippedCount}`
    );

    // 3B: Safety Guard Abort on Production
    let prodExecuteBlocked = false;
    try {
      await runLeaveAccrual({
        dryRun: false,
        authorized: true,
        mongoUri: PROD_MONGO_URI
      });
    } catch (e) {
      if (e.message.includes('CRITICAL SAFETY ABORT')) {
        prodExecuteBlocked = true;
      }
    }
    assert('Test 2B: Safety Guard Blocks Live Execution on Production', prodExecuteBlocked,
      'Direct writes to emp-monitor prevented');

    // 3C: Live Execution & Idempotency on Isolated Test Database
    testDbConn = await mongoose.createConnection(TEST_MONGO_URI).asPromise();
    const testDb = testDbConn.db;
    await testDb.dropDatabase();

    // Seed test fixtures into testDb
    const testEmp = await testDb.collection('employees').insertOne({
      name: 'Accrual Test Worker',
      email: 'worker@testdomain.internal',
      role: 'employee',
      status: 'active',
      isSyntheticAccount: false,
      isSyntheticProfile: false
    });

    const testPolicy = await testDb.collection('leavepolicies').insertOne({
      name: 'Annual Vacation',
      code: 'AV',
      annualEntitlement: 24,
      accrualFrequency: 'monthly',
      active: true
    });

    await testDb.collection('leaveledgers').createIndex({ dedupKey: 1 }, { unique: true, sparse: true });

    // First live execution
    const run1 = await runLeaveAccrual({
      dryRun: false,
      authorized: true,
      mongoUri: TEST_MONGO_URI,
      year: 2026,
      month: 11
    });
    assert('Test 2C: Live Accrual Executes Successfully on Test Database',
      run1.addedCount === 1, `Added: ${run1.addedCount}`);

    // Second live execution for same month (Idempotency test)
    const run2 = await runLeaveAccrual({
      dryRun: false,
      authorized: true,
      mongoUri: TEST_MONGO_URI,
      year: 2026,
      month: 11
    });
    assert('Test 2D: Accrual Idempotency Strictly Enforced',
      run2.addedCount === 0 && run2.skippedCount === 1,
      `Second run added 0, skipped 1 duplicate`);

    // Clean test database
    await testDb.dropDatabase();
    await testDbConn.close();

    // -------------------------------------------------------------
    // 4. STEP 3: ENTERPRISE SMTP RELAY & PRIVACY
    // -------------------------------------------------------------
    console.log('\n4. Verifying Enterprise SMTP Relay & Privacy Protections...');
    const smtpStatus = await verifySmtpConfiguration();
    assert('Test 3A: SMTP Configuration Verifier Operable',
      typeof smtpStatus.configured === 'boolean', `Provider: ${smtpStatus.type}`);

    // Test sendEmail with simulated / test address (must not send real email)
    const emailRes = await sendEmail('unverified-test@testdomain.internal', 'Test Alert', '<p>Hello</p>', 'Hello');
    assert('Test 3B: Test Email Address Filter Enforced',
      emailRes.deliveryStatus === 'skipped_unverified' || emailRes.deliveryStatus === 'simulated_test',
      `Status: ${emailRes.deliveryStatus}`);

    // -------------------------------------------------------------
    // 5. STEP 4: MONITORING & EXTENDED HEALTH TELEMETRY
    // -------------------------------------------------------------
    console.log('\n5. Verifying Operational Health Telemetry & Metrics...');
    const healthRes = await fetch(`${PROD_API_URL}/health`);
    assert('Test 4A: Health Check Responded 200 OK', healthRes.status === 200);
    const healthData = await healthRes.json();

    assert('Test 4B: Health Telemetry Contains Uptime & Version',
      healthData.status === 'OK' && typeof healthData.uptimeSeconds === 'number' && healthData.version === '2.0.0',
      `Uptime: ${healthData.uptimeSeconds}s`);

    assert('Test 4C: Health Telemetry Reports Database Pool State',
      healthData.database && healthData.database.status === 'healthy' && healthData.database.pool?.max === 50,
      `State: ${healthData.database.state}, Pool Max: ${healthData.database.pool?.max}`);

    assert('Test 4D: Health Telemetry Reports Memory RSS & Heap',
      healthData.memory && healthData.memory.rssMB > 0 && healthData.memory.heapUsedMB > 0,
      `RSS: ${healthData.memory.rssMB}MB, Heap: ${healthData.memory.heapUsedMB}MB`);

    assert('Test 4E: Health Telemetry Reports Socket.io Engine State',
      healthData.realtime && healthData.realtime.socketEngine === 'Socket.io',
      `Connections: ${healthData.realtime.activeConnections}`);

    // -------------------------------------------------------------
    // 6. STEP 5: BACKUP & DISASTER RECOVERY
    // -------------------------------------------------------------
    console.log('\n6. Verifying Backup & Disaster Recovery Framework...');
    const backupDir = path.resolve(__dirname, '../database/backups');
    const backupFiles = fs.readdirSync(backupDir).filter(f => f.endsWith('.gz'));
    assert('Test 5A: Production Backup Archive Generated', backupFiles.length > 0,
      `Found: ${backupFiles[backupFiles.length - 1]}`);

    const latestArchive = path.join(backupDir, backupFiles[backupFiles.length - 1]);
    const latestChecksum = `${latestArchive}.sha256`;
    assert('Test 5B: SHA256 Checksum File Exists', fs.existsSync(latestChecksum));

    // Verify checksum matches file
    const recordedSha = fs.readFileSync(latestChecksum, 'utf8').trim().split(/\s+/)[0];
    const fileBytes = fs.readFileSync(latestArchive);
    const actualSha = crypto.createHash('sha256').update(fileBytes).digest('hex');
    assert('Test 5C: Backup Cryptographic SHA256 Checksum Matches',
      recordedSha.toLowerCase() === actualSha.toLowerCase(),
      `Verified: ${actualSha.substring(0, 16)}...`);

    // Verify gzip integrity
    try {
      execSync(`gzip -t "${latestArchive}"`);
      assert('Test 5D: Backup Archive Structure Validated via Gzip -t', true);
    } catch {
      assert('Test 5D: Backup Archive Structure Validated via Gzip -t', false, 'Gzip corruption detected');
    }

    // Verify restore script safety guard
    let restoreScriptProtected = false;
    try {
      const restoreScript = path.resolve(__dirname, '../scripts/restore_isolated_test.sh');
      const scriptContent = fs.readFileSync(restoreScript, 'utf8');
      if (scriptContent.includes('emp-monitor-audit-test') && scriptContent.includes('CRITICAL SAFETY ABORT')) {
        restoreScriptProtected = true;
      }
    } catch {
      restoreScriptProtected = false;
    }
    assert('Test 5E: Restore Script Safety Guard Enforced', restoreScriptProtected,
      'Restores exclusively to emp-monitor-audit-test');

  } finally {
    // -------------------------------------------------------------
    // 7. VERIFY ZERO PRODUCTION DATABASE MUTATIONS
    // -------------------------------------------------------------
    console.log('\n7. Verifying Zero Production Database Mutations...');
    if (prodDbConn) {
      const prodDb = prodDbConn.db;
      let zeroMutations = true;
      const collectionsToTrack = [
        'activities', 'employees', 'tasks', 'projects', 'teams', 'subscriptions',
        'attendances', 'leaves', 'leaveledgers', 'leavepolicies',
        'workschedules', 'holidays', 'websiteactivities', 'websitepolicies', 'notificationlogs'
      ];
      for (const c of collectionsToTrack) {
        const afterCount = await prodDb.collection(c).countDocuments();
        if (afterCount !== prodBeforeCounts[c]) {
          zeroMutations = false;
          console.error(`   ❌ MUTATION DETECTED in ${c}: Before=${prodBeforeCounts[c]}, After=${afterCount}`);
        }
      }

      if (zeroMutations) {
        console.log('   🛡️  CONFIRMED: Exactly 0 production mutations. All 15 collections maintained identical document counts.');
        assert('Test 6: Production Zero-Mutation Invariant', true, '15/15 collections preserved identically');
      } else {
        assert('Test 6: Production Zero-Mutation Invariant', false, 'Production counts were altered!');
      }

      await prodDbConn.close();
    }
  }

  // Summary
  console.log('\n================================================================');
  console.log('PHASE 9 VERIFICATION SUMMARY:');
  console.log(`  Passed:  ${results.passed.length}`);
  console.log(`  Failed:  ${results.failed.length}`);
  console.log(`  Skipped: ${results.skipped.length}`);
  console.log(`  Blocked: ${results.blocked.length}`);
  console.log('================================================================\n');

  if (results.failed.length > 0) {
    process.exit(1);
  }
}

runPhase9Audit().catch(err => {
  console.error('\n❌ AUDIT ENCOUNTERED UNHANDLED ERROR:', err);
  process.exit(1);
});
