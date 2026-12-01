/**
 * SWMI — Final Demo Database & Employee ID Login Verification Suite
 * Strictly read-only on emp-monitor; tests Employee ID + Email login & DB integrity on emp-monitor-test.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const mongoose = require('mongoose');
const express = require('express');
const cookieParser = require('cookie-parser');

require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const employeeRoutes = require('./routes/employeeRoutes');
const taskRoutes = require('./routes/taskRoutes');

const TEST_PORT = 5099;
const TEST_URI = process.env.TEST_MONGO_URI || 'mongodb://localhost:27017/emp-monitor-test';
const PROD_URI = 'mongodb://localhost:27017/emp-monitor';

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
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path: urlPath,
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
            resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(raw || '{}') });
          } catch {
            resolve({ status: res.statusCode, headers: res.headers, data: { raw } });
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
  await mongoose.connect(TEST_URI);
  assert('Connected to emp-monitor-test', mongoose.connection.name === 'emp-monitor-test');

  const app = express();
  app.use(cookieParser());
  app.use(express.json());
  app.use('/api/auth', employeeRoutes);
  app.use('/api/tasks', taskRoutes);
  const server = await new Promise((resolve) => {
    const s = app.listen(TEST_PORT, '127.0.0.1', () => resolve(s));
  });

  try {
    const db = mongoose.connection.db;

    // 1. DB Integrity Checks
    const phase12Left = await db.collection('employees').countDocuments({ employeeIdCode: /^SWMI-EMP-/ });
    assert('All 50 Phase 12 demo accounts removed', phase12Left === 0, `remaining=${phase12Left}`);

    const origCount = await db.collection('employees').countDocuments({ employeeIdCode: /^SWMI-ORIG-/ });
    assert('14 original demo employees present (SWMI-ORIG-001..014)', origCount === 14, `count=${origCount}`);

    const emps = await db.collection('employees').find({}).toArray();
    const emails = emps.map((e) => e.email);
    const idCodes = emps.map((e) => e.employeeIdCode).filter(Boolean);
    assert('No duplicate email addresses', new Set(emails).size === emails.length);
    assert('No duplicate employeeIdCodes', new Set(idCodes).size === idCodes.length);
    assert('Zero plaintext passwords in MongoDB (all bcrypt $2*)', emps.every((e) => String(e.password || '').startsWith('$2')));

    const empIdsSet = new Set(emps.map((e) => String(e._id)));
    const tasks = await db.collection('tasks').find({ assignedTo: { $ne: null } }).toArray();
    const brokenTasks = tasks.filter((t) => !empIdsSet.has(String(t.assignedTo)));
    assert('Zero broken task assignedTo references', brokenTasks.length === 0, `broken=${brokenTasks.length}`);

    // 2. Parse git-ignored credentials CSV to test Email + Employee ID login
    const csvPath = path.resolve(__dirname, '../credentials/demo_employee_credentials.csv');
    const lines = fs.readFileSync(csvPath, 'utf8').trim().split('\n').slice(1);
    const firstCols = lines[0].match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)/g).map((s) => s.replace(/^"|"$/g, ''));
    const [empId, , , email, , , , loginId, tempPass] = firstCols;

    const idLogin = await reqJson('POST', '/api/auth/login', { email: loginId, password: tempPass });
    assert('Employee ID login (SWMI-ORIG-001) succeeds with JWT & refresh cookie', idLogin.status === 200 && Boolean(idLogin.data.token) && Boolean(idLogin.headers['set-cookie']));

    const emailLogin = await reqJson('POST', '/api/auth/login', { email, password: tempPass });
    assert('Email login continues working with JWT', emailLogin.status === 200 && Boolean(emailLogin.data.token));

    const badLogin = await reqJson('POST', '/api/auth/login', { email: empId, password: 'WrongPassword!' });
    assert('Invalid password rejected with 401', badLogin.status === 401);

    // 3. Verify Production emp-monitor untouched
    const prodConn = await mongoose.createConnection(PROD_URI).asPromise();
    const prodEmps = await prodConn.db.collection('employees').countDocuments();
    const prodTasks = await prodConn.db.collection('tasks').countDocuments();
    await prodConn.close();
    assert('Production emp-monitor untouched (20563 employees, 717475 tasks)', prodEmps === 20563 && prodTasks === 717475, `emps=${prodEmps}, tasks=${prodTasks}`);
  } finally {
    server.close();
    await mongoose.disconnect();
  }

  console.log(`\n=== FINAL DEMO INTEGRITY SUMMARY: ${results.passed.length} PASSED, ${results.failed.length} FAILED ===`);
  if (results.failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal integrity test error:', err);
  process.exit(1);
});
