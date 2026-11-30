/**
 * SWMI PHASE 2: MACHINE LEARNING MICROSERVICE & INTELLIGENCE TEST SUITE
 * 
 * Verifies:
 * 1. Direct Python FastAPI microservice health and empirical model metrics (port 8000).
 * 2. Node.js Express Gateway ML endpoints (/api/ml/*) on port 5001.
 * 3. Supervised Task Duration Prediction (HistGradientBoosting Regressor, unit, CI, baseline).
 * 4. Unsupervised Workload Anomaly Detection (Isolation Forest, cold-start fallback).
 * 5. Department-level RBAC & Security Isolation (Manager/Staff boundaries, cross-department 403).
 * 6. Non-regression of Phase 0 & Phase 1 endpoints (Manager Overview, Attendance, Analytics).
 */

const http     = require('http');
const jwt      = require('jsonwebtoken');
const mongoose = require('mongoose');
const path     = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const Employee = require('./models/Employee');

const NODE_API_BASE = 'http://localhost:5001/api';
const FASTAPI_BASE  = 'http://localhost:8000';
const JWT_SECRET    = process.env.JWT_SECRET || 'empmonitorsecret';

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

function httpRequest({ url, method = 'GET', token = null, body = null }) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port,
      path: parsedUrl.pathname + parsedUrl.search,
      method,
      headers: {
        'Content-Type': 'application/json'
      }
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { json = data; }
        resolve({ status: res.statusCode, headers: res.headers, body: json });
      });
    });

    req.on('error', err => reject(err));
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runTests() {
  console.log('\n================================================================');
  console.log('🤖  SWMI PHASE 2: MACHINE LEARNING & INTELLIGENCE TEST SUITE');
  console.log('================================================================\n');

  await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/emp-monitor');

  // Load test accounts
  const adminEmp     = await Employee.findOne({ email: 'admin@company.com' });
  const engManager   = await Employee.findOne({ email: 'eng.mgr@company.com' });
  const salesManager = await Employee.findOne({ email: 'sales.mgr@company.com' });
  const staffEmp     = await Employee.findOne({ email: 'sarah@company.com' });
  const johnEmp      = await Employee.findOne({ email: 'john@company.com' });

  if (!adminEmp || !engManager || !salesManager || !staffEmp || !johnEmp) {
    throw new Error('Required test accounts missing in MongoDB emp-monitor.');
  }

  const adminToken    = jwt.sign({ id: adminEmp._id }, JWT_SECRET, { expiresIn: '1h' });
  const engMgrToken   = jwt.sign({ id: engManager._id }, JWT_SECRET, { expiresIn: '1h' });
  const salesMgrToken = jwt.sign({ id: salesManager._id }, JWT_SECRET, { expiresIn: '1h' });
  const staffToken    = jwt.sign({ id: staffEmp._id }, JWT_SECRET, { expiresIn: '1h' });

  // ─────────────────────────────────────────────────────────────
  console.log('--- TEST GROUP 1: FASTAPI MICROSERVICE DIRECT HEALTH & METRICS (PORT 8000) ---');
  {
    // Health check
    const healthRes = await httpRequest({ url: `${FASTAPI_BASE}/health` });
    assert('FastAPI /health returns 200 OK', healthRes.status === 200);
    assert('FastAPI reports status: healthy', healthRes.body?.status === 'healthy');
    assert('FastAPI reports task duration regressor loaded', 
      healthRes.body?.models_loaded?.task_duration_regressor === 'HistGradientBoosting Regressor');
    assert('FastAPI reports workload anomaly detector loaded', 
      !!healthRes.body?.models_loaded?.workload_anomaly_detector);
    assert('FastAPI reports Figshare Gryzzly dataset source', 
      healthRes.body?.dataset_source?.includes('28114247'));

    // Metrics check
    const metricsRes = await httpRequest({ url: `${FASTAPI_BASE}/metrics` });
    assert('FastAPI /metrics returns 200 OK', metricsRes.status === 200);
    assert('FastAPI returns task duration regression report', !!metricsRes.body?.task_duration_regression);
    assert('FastAPI reports champion model is HistGradientBoosting Regressor', 
      metricsRes.body?.task_duration_regression?.champion_model === 'HistGradientBoosting Regressor');
    assert('FastAPI reports positive R^2 score for HistGradientBoosting Regressor', 
      metricsRes.body?.task_duration_regression?.evaluation_metrics?.['HistGradientBoosting Regressor']?.R2_score > 0);
    assert('FastAPI returns workload isolation forest metadata', 
      !!metricsRes.body?.workload_anomaly_detection);
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 2: EXPRESS GATEWAY ML AUTHENTICATION & REJECTION (PORT 5001) ---');
  {
    const unauthMetrics = await httpRequest({ url: `${NODE_API_BASE}/ml/metrics` });
    assert('Unauthenticated access to /api/ml/metrics rejected with 401', unauthMetrics.status === 401);

    const unauthPredict = await httpRequest({ 
      url: `${NODE_API_BASE}/ml/predict-duration`,
      method: 'POST',
      body: { planned_hours: 5.0 }
    });
    assert('Unauthenticated access to /api/ml/predict-duration rejected with 401', unauthPredict.status === 401);

    const unauthAnomaly = await httpRequest({ url: `${NODE_API_BASE}/ml/workload-anomaly/${staffEmp._id}` });
    assert('Unauthenticated access to /api/ml/workload-anomaly/:id rejected with 401', unauthAnomaly.status === 401);
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 3: TASK DURATION INFERENCE (SUPERVISED REGRESSION) ---');
  {
    const predictRes = await httpRequest({
      url: `${NODE_API_BASE}/ml/predict-duration`,
      method: 'POST',
      token: engMgrToken,
      body: {
        task_title: 'Implement OAuth Authentication Gateway',
        planned_hours: 8.0,
        is_container: false,
        department: 'Engineering'
      }
    });

    assert('POST /api/ml/predict-duration returns 200 OK', predictRes.status === 200);
    assert('Response contains predicted_duration_hours as positive number', 
      typeof predictRes.body?.prediction?.predicted_duration_hours === 'number' && 
      predictRes.body.prediction.predicted_duration_hours > 0);
    assert('Response unit is explicitly "hours"', predictRes.body?.prediction?.unit === 'hours');
    assert('Response contains nominal planning range [lower, upper] in hours', 
      Array.isArray(predictRes.body?.prediction?.confidence_interval_hours) &&
      predictRes.body.prediction.confidence_interval_hours.length === 2 &&
      predictRes.body.prediction.confidence_interval_hours[1] >= predictRes.body.prediction.confidence_interval_hours[0]);
    assert('Response identifies champion model name', 
      predictRes.body?.prediction?.model_name === 'HistGradientBoosting Regressor');
    assert('Response includes project/baseline prior median', 
      typeof predictRes.body?.prediction?.project_prior_median === 'number');

    // Input validation: planned_hours < 0 should fail validation
    const invalidPredict = await httpRequest({
      url: `${NODE_API_BASE}/ml/predict-duration`,
      method: 'POST',
      token: engMgrToken,
      body: {
        task_title: 'Invalid Task',
        planned_hours: -2.0
      }
    });
    assert('Validation: negative planned_hours returns 400 Bad Request', invalidPredict.status === 400);
    assert('Validation error message specifies invalid planned duration', 
      invalidPredict.body?.message?.includes('cannot be negative'));
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 4: WORKLOAD ANOMALY DETECTION & COLD-START FALLBACK ---');
  {
    // Self-lookup by staff employee
    const selfRes = await httpRequest({
      url: `${NODE_API_BASE}/ml/workload-anomaly/${staffEmp._id}`,
      token: staffToken
    });
    assert('Employee can query own workload anomaly with 200 OK', selfRes.status === 200);
    assert('Workload response contains recognized anomaly_category', 
      ['Normal Workload', 'Elevated Workload', 'High Workload Anomaly'].includes(selfRes.body?.workloadAnomaly?.anomaly_category));
    assert('Workload response contains anomaly_score between 0 and 100', 
      typeof selfRes.body?.workloadAnomaly?.anomaly_score === 'number' && 
      selfRes.body.workloadAnomaly.anomaly_score >= 0 && 
      selfRes.body.workloadAnomaly.anomaly_score <= 100);
    assert('Cold-start fallback flag is present (boolean)', 
      typeof selfRes.body?.workloadAnomaly?.is_cold_start_fallback === 'boolean');
    assert('Workload profile includes analyzed metrics breakdown', 
      selfRes.body?.workloadAnomaly?.analyzed_metrics !== undefined);
    assert('Ethical AI disclaimer is returned', 
      selfRes.body?.workloadAnomaly?.disclaimer?.includes('NOT a medical burnout diagnosis'));

    // Subordinate lookup by department manager (Engineering Manager querying John Doe)
    const subRes = await httpRequest({
      url: `${NODE_API_BASE}/ml/workload-anomaly/${johnEmp._id}`,
      token: engMgrToken
    });
    assert('Department manager can query subordinate workload anomaly with 200 OK', subRes.status === 200);
    assert('Subordinate query matches correct employee name', subRes.body?.employee?.name === 'John Doe');
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 5: RBAC & CROSS-DEPARTMENT SECURITY ISOLATION ---');
  {
    // 1. Regular staff employee blocked from querying peer employee's workload anomaly
    const peerRes = await httpRequest({
      url: `${NODE_API_BASE}/ml/workload-anomaly/${johnEmp._id}`,
      token: staffToken
    });
    assert('Regular staff blocked from viewing peer workload anomaly with 403', peerRes.status === 403);

    // 2. Cross-department access: Engineering Manager querying Sales Manager employee
    const crossRes = await httpRequest({
      url: `${NODE_API_BASE}/ml/workload-anomaly/${salesManager._id}`,
      token: engMgrToken
    });
    assert('Engineering Manager blocked from querying Sales department employee anomaly with 403', crossRes.status === 403);

    // 3. Department workload overview: Manager authorized for own department
    const deptWorkload = await httpRequest({
      url: `${NODE_API_BASE}/ml/department-workload`,
      token: engMgrToken
    });
    assert('Department Manager can access /api/ml/department-workload with 200 OK', deptWorkload.status === 200);
    assert('Department workload returns correct department name', deptWorkload.body?.department === 'Engineering');
    assert('Department workload includes team evaluations array', Array.isArray(deptWorkload.body?.evaluations));
    assert('Department workload team size matches evaluations count', 
      deptWorkload.body?.evaluations?.length === deptWorkload.body?.teamSize);

    // 4. Regular staff employee blocked from manager-only department workload overview
    const staffDept = await httpRequest({
      url: `${NODE_API_BASE}/ml/department-workload`,
      token: staffToken
    });
    assert('Regular staff blocked from /api/ml/department-workload with 403 (managerOnly)', staffDept.status === 403);

    // 5. System Administrator can access any department workload overview
    const adminDept = await httpRequest({
      url: `${NODE_API_BASE}/ml/department-workload?department=Sales`,
      token: adminToken
    });
    assert('Administrator can access department workload for Sales with 200 OK', adminDept.status === 200);
    assert('Administrator query returns requested Sales department', adminDept.body?.department === 'Sales');
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 6: NON-REGRESSION OF PHASE 0 & PHASE 1 CORE PLATFORM ---');
  {
    // Manager Overview
    const mgrOverview = await httpRequest({
      url: `${NODE_API_BASE}/manager/overview`,
      token: engMgrToken
    });
    assert('Phase 1 /manager/overview remains functional (200 OK)', mgrOverview.status === 200);
    assert('Manager overview reports correct department and metrics', 
      mgrOverview.body?.department === 'Engineering' && !!mgrOverview.body?.metrics);

    // Executive Dashboard Analytics
    const analyticsRes = await httpRequest({
      url: `${NODE_API_BASE}/analytics/dashboard`,
      token: adminToken
    });
    assert('Analytics executive dashboard remains functional (200 OK)', analyticsRes.status === 200);
    assert('Analytics reports verified operational headcount', 
      analyticsRes.body?.headcount?.verifiedOperationalStaff >= 4);
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n--- TEST GROUP 7: STRICT TEMPORAL LEAKAGE & INVARIANCE (14 AUTOMATED TESTS) ---');
  {
    const { execSync } = require('child_process');
    try {
      const pyOutput = execSync('ml_service/venv/bin/python ml_service/test_temporal_leakage.py', {
        cwd: path.resolve(__dirname, '..'),
        encoding: 'utf-8'
      });
      assert('Temporal Test 1: Missing task_id column rejected', pyOutput.includes('test_01_missing_task_id_column_rejected'));
      assert('Temporal Test 2: Null/NaN task_id rejected', pyOutput.includes('test_02_null_task_id_rejected'));
      assert('Temporal Test 3: Empty string task_id rejected', pyOutput.includes('test_03_empty_task_id_rejected'));
      assert('Temporal Test 4: Intra-timestamp duplicate task_id rejected', pyOutput.includes('test_04_duplicate_task_id_within_timestamp_rejected'));
      assert('Temporal Test 5: Cross-timestamp duplicate task_id rejected', pyOutput.includes('test_05_duplicate_task_id_across_timestamps_rejected'));
      assert('Temporal Test 6: Valid unique IDs invariant under row shuffling', pyOutput.includes('test_06_valid_unique_ids_with_shuffled_input'));
      assert('Temporal Test 7: Large batch (>500) order invariance passes', pyOutput.includes('test_07_large_batch_order_invariance'));
      assert('Temporal Test 8: Straddling batch order invariance passes', pyOutput.includes('test_08_straddling_batch_order_invariance'));
      assert('Temporal Test 9: Project prior order invariance passes', pyOutput.includes('test_09_project_prior_order_invariance'));
      assert('Temporal Test 10: Own-target leakage prevention passes', pyOutput.includes('test_10_own_target_leakage_prevention'));
      assert('Temporal Test 11: Future-target leakage prevention passes', pyOutput.includes('test_11_future_target_leakage_prevention'));
      assert('Temporal Test 12: Fallback for unseen projects passes', pyOutput.includes('test_12_unseen_project_fallback'));
      assert('Temporal Test 13: Identical-timestamp isolation passes', pyOutput.includes('test_13_identical_timestamp_isolation'));
      assert('Temporal Test 14: Test-target isolation and boundary non-overlapping passes', pyOutput.includes('test_14_test_target_isolation_and_boundary'));
      assert('All 14 fail-safe identity & temporal unit tests executed and passed successfully', pyOutput.includes('ALL 14 FAIL-SAFE IDENTITY & TEMPORAL INVARIANCE TESTS PASSED'));
    } catch (err) {
      assert('All 14 fail-safe identity & temporal unit tests executed and passed successfully', false, err.message);
    }
  }

  // ─────────────────────────────────────────────────────────────
  console.log('\n================================================================');
  console.log(`📊 TEST EXECUTION SUMMARY:`);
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
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
