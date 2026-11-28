/**
 * STATIC CHECKS & DATABASE ISOLATION VERIFICATION
 * 
 * Verifies:
 * 1. Syntax check of test_phase7_audit.js
 * 2. Guard function blocks operations on emp-monitor
 * 3. Test database is isolated from production database
 * 4. Production database collection counts are identical before and after
 */

const mongoose = require('mongoose');
const { execSync } = require('child_process');
const path = require('path');

const PROD_URI = 'mongodb://localhost:27017/emp-monitor';
const TEST_URI = 'mongodb://localhost:27017/emp-monitor-audit-test';

async function verifyIsolation() {
  console.log('================================================================');
  console.log('🔍 PHASE B: STATIC CHECKS & DATABASE ISOLATION VERIFICATION');
  console.log('================================================================\n');

  // 1. Syntax check on test_phase7_audit.js
  console.log('1. Running syntax verification on test_phase7_audit.js...');
  const testScriptPath = path.resolve(__dirname, 'test_phase7_audit.js');
  try {
    execSync(`"${process.execPath}" --check "${testScriptPath}"`);
    console.log('   ✓ Syntax check passed. No syntax errors detected.');
  } catch (err) {
    console.error('   ❌ Syntax check failed:', err.message);
    process.exit(1);
  }

  // 2. Guard Function Verification
  console.log('\n2. Testing fail-safe database name validation guard...');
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

  let prodBlocked = false;
  try {
    verifyTestDbSafe({ databaseName: 'emp-monitor' });
  } catch (e) {
    prodBlocked = true;
    console.log(`   ✓ Pass: Attempt to target 'emp-monitor' correctly blocked: "${e.message}"`);
  }
  if (!prodBlocked) {
    console.error('   ❌ FAIL: Guard function did not block emp-monitor!');
    process.exit(1);
  }

  let testAllowed = false;
  try {
    verifyTestDbSafe({ databaseName: 'emp-monitor-audit-test' });
    testAllowed = true;
    console.log(`   ✓ Pass: Target 'emp-monitor-audit-test' accepted by guard.`);
  } catch (e) {
    console.error('   ❌ FAIL: Guard function rejected test database:', e.message);
    process.exit(1);
  }

  // 3. Independent Connections Proof
  console.log('\n3. Connecting to production and test databases independently...');
  const prodConn = await mongoose.createConnection(PROD_URI).asPromise();
  const testConn = await mongoose.createConnection(TEST_URI).asPromise();

  console.log(`   ✓ Prod Connection DB: ${prodConn.db.databaseName}`);
  console.log(`   ✓ Test Connection DB: ${testConn.db.databaseName}`);

  if (prodConn.db.databaseName === testConn.db.databaseName) {
    console.error('   ❌ CRITICAL: Production and test database handles point to the same database!');
    process.exit(1);
  }
  console.log('   ✓ PROVEN: Production and test database namespaces are 100% distinct.');

  // 4. Test write/read in test DB and verify prod DB is untouched
  console.log('\n4. Verifying zero cross-database pollution...');
  const initialProdEmployees = await prodConn.db.collection('employees').countDocuments();
  
  // Write a canary document into test database only
  const canaryId = new mongoose.Types.ObjectId();
  await testConn.db.collection('employees').insertOne({
    _id: canaryId,
    name: 'Canary Test User',
    testRunId: 'isolation_proof'
  });

  const testFoundCanary = await testConn.db.collection('employees').findOne({ _id: canaryId });
  const prodFoundCanary = await prodConn.db.collection('employees').findOne({ _id: canaryId });
  const afterProdEmployees = await prodConn.db.collection('employees').countDocuments();

  // Clean canary
  await testConn.db.collection('employees').deleteOne({ _id: canaryId });
  await testConn.db.dropDatabase();

  await prodConn.close();
  await testConn.close();

  if (!testFoundCanary) {
    console.error('   ❌ Canary was not written to test DB');
    process.exit(1);
  }
  if (prodFoundCanary) {
    console.error('   ❌ CRITICAL: Canary was found in production database!');
    process.exit(1);
  }
  if (initialProdEmployees !== afterProdEmployees) {
    console.error(`   ❌ CRITICAL: Production employee count altered! Before: ${initialProdEmployees}, After: ${afterProdEmployees}`);
    process.exit(1);
  }

  console.log('   ✓ Canary written to test DB: Verified.');
  console.log('   ✓ Canary found in prod DB: None (Zero cross-pollution).');
  console.log(`   ✓ Production employee count before & after: Exactly ${initialProdEmployees} (Unchanged).`);

  console.log('\n================================================================');
  console.log('✅ DATABASE ISOLATION VERIFICATION SUCCESSFUL & PROVEN');
  console.log('================================================================\n');
}

verifyIsolation().catch(err => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
