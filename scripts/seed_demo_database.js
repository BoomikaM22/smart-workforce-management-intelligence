#!/usr/bin/env node
/**
 * ==============================================================================
 * EMPMONITOR — SANITIZED DEMO DATABASE SEEDER (HARDENED)
 * For MongoDB Atlas Free Tier (M0) Demo Deployments
 * ==============================================================================
 *
 * CRITICAL SAFETY RULES:
 * 1. Requires explicit confirmation: CONFIRM_DEMO_SEED=true.
 * 2. ONLY permits the exact database name: 'emp-monitor-demo'.
 * 3. Strictly rejects any production database name, URI, or connection string.
 * 4. Generates or requires a strong random admin password (no default 'password123').
 * 5. Seeds ONLY fictional, synthetic sample data.
 * 6. Never touches, copies, or exposes Gryzzly research data or real employees.
 *
 * Usage:
 *   CONFIRM_DEMO_SEED=true \
 *   DEMO_ADMIN_PASSWORD="YourStrongDemoAdminPassword!" \
 *   DEMO_MONGO_URI="mongodb+srv://user:pass@cluster.mongodb.net/emp-monitor-demo" \
 *   node scripts/seed_demo_database.js
 */

const path = require('path');
const crypto = require('crypto');
// Resolve dependencies from server/node_modules if executed from repo root
module.paths.push(path.resolve(__dirname, '../server/node_modules'));

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// ------------------------------------------------------------------------------
// SAFETY GUARD 1: EXPLICIT CONFIRMATION VARIABLE
// ------------------------------------------------------------------------------
if (process.env.CONFIRM_DEMO_SEED !== 'true') {
  console.error('\n🛑 CRITICAL SAFETY ABORT: Missing confirmation variable CONFIRM_DEMO_SEED=true.');
  console.error('To protect against accidental execution, you must explicitly confirm:');
  console.error('CONFIRM_DEMO_SEED=true DEMO_MONGO_URI="mongodb+srv://..." node scripts/seed_demo_database.js\n');
  process.exit(1);
}

// ------------------------------------------------------------------------------
// SAFETY GUARD 2: TARGET URI EXTRACTION & STRICT DATABASE NAME WHITELIST
// ------------------------------------------------------------------------------
const targetUri = process.env.DEMO_MONGO_URI || process.argv[2];

if (!targetUri) {
  console.error('\n❌ ERROR: DEMO_MONGO_URI environment variable or CLI argument is required.');
  console.error('Usage: CONFIRM_DEMO_SEED=true DEMO_MONGO_URI="mongodb+srv://..." node scripts/seed_demo_database.js\n');
  process.exit(1);
}

const normalized = targetUri.toLowerCase().trim();

// Reject any production connection references
if (
  normalized.includes('localhost:27017/emp-monitor') ||
  normalized.includes('127.0.0.1:27017/emp-monitor') ||
  normalized.includes('prod') ||
  normalized.includes('production')
) {
  console.error('\n🛑 CRITICAL SAFETY ABORT: Refusing to seed over production database or production keywords!');
  console.error(`Target URI contains prohibited production identifiers: ${targetUri}\n`);
  process.exit(1);
}

// Extract target database name strictly
let targetDbName = '';
try {
  // Strip protocol and query parameters
  const withoutProtocol = normalized.replace(/^mongodb(\+srv)?:\/\//, '');
  const pathPart = withoutProtocol.split('/')[1] || '';
  targetDbName = pathPart.split('?')[0].trim();
} catch (err) {
  console.error('\n🛑 CRITICAL SAFETY ABORT: Could not parse database name from target URI.');
  process.exit(1);
}

// STRICT WHITELIST: Only 'emp-monitor-demo' is permitted
if (targetDbName !== 'emp-monitor-demo') {
  console.error('\n🛑 CRITICAL SAFETY ABORT: Database name validation failed!');
  console.error(`Target database was: "${targetDbName}". ONLY "emp-monitor-demo" is allowed.`);
  console.error('Please configure your connection string to target /emp-monitor-demo explicitly.\n');
  process.exit(1);
}

// ------------------------------------------------------------------------------
// DEMO ADMIN PASSWORD RESOLUTION (NO PREDICTABLE DEFAULTS)
// ------------------------------------------------------------------------------
let demoAdminPassword = process.env.DEMO_ADMIN_PASSWORD;
let isGeneratedPassword = false;

if (!demoAdminPassword) {
  // Generate high-entropy 16-character random password
  demoAdminPassword = crypto.randomBytes(12).toString('base64url');
  isGeneratedPassword = true;
} else if (demoAdminPassword.length < 10 || demoAdminPassword.toLowerCase().includes('password')) {
  console.error('\n❌ ERROR: DEMO_ADMIN_PASSWORD must be at least 10 characters and cannot contain "password".');
  process.exit(1);
}

async function seedDemo() {
  console.log('================================================================');
  console.log('🌱 EMPMONITOR: SEEDING SANITIZED DEMO DATABASE (ATLAS / DEMO)');
  console.log('================================================================');
  console.log(`Target Database: ${targetDbName} (Verified Safe)`);
  console.log(`Connecting to:   ${targetUri.replace(/:([^:@]+)@/, ':****@')}...\n`);

  const conn = await mongoose.createConnection(targetUri).asPromise();
  const db = conn.db;

  try {
    // 1. Clean existing demo collections
    console.log('1. Resetting demo collections...');
    const collections = [
      'employees', 'teams', 'leavepolicies', 'leaveledgers', 'leaves',
      'workschedules', 'holidays', 'projects', 'tasks', 'activities',
      'websitepolicies', 'websiteactivities', 'notificationlogs'
    ];
    for (const c of collections) {
      try {
        await db.collection(c).drop();
      } catch (e) {
        // collection may not exist yet, ignore
      }
    }
    console.log('   ✓ Existing demo collections cleared.');

    // 2. Hash demo passwords
    const hashedAdminPassword = await bcrypt.hash(demoAdminPassword, 10);
    const staffPassword = crypto.randomBytes(12).toString('base64url');
    const hashedStaffPassword = await bcrypt.hash(staffPassword, 10);

    // 3. Seed Teams
    console.log('2. Seeding organizational teams...');
    const teamRes = await db.collection('teams').insertMany([
      { name: 'Core Platform Engineering', department: 'Engineering', description: 'Backend and cloud infrastructure' },
      { name: 'Product Experience & UI', department: 'Product', description: 'Design systems and frontend engineering' },
      { name: 'Growth & Customer Success', department: 'Marketing', description: 'Client acquisition and support' },
      { name: 'People & Operations', department: 'HR', description: 'Workforce operations and culture' }
    ]);
    const teamIds = Object.values(teamRes.insertedIds);

    // 4. Seed Fictional Employees
    console.log('3. Seeding fictional demo employees...');
    const employeeDocs = [
      {
        name: 'Admin User',
        email: 'admin@company.com',
        password: hashedAdminPassword,
        role: 'admin',
        department: 'Operations',
        status: 'active',
        isSyntheticAccount: true,
        hourlyRate: 85,
        team: teamIds[0],
        createdAt: new Date('2025-01-01')
      },
      {
        name: 'Sarah Connor',
        email: 'sarah@company.com',
        password: hashedStaffPassword,
        role: 'manager',
        department: 'Engineering',
        status: 'active',
        isSyntheticAccount: true,
        hourlyRate: 65,
        team: teamIds[0],
        createdAt: new Date('2025-02-01')
      },
      {
        name: 'John Doe',
        email: 'john@company.com',
        password: hashedStaffPassword,
        role: 'employee',
        department: 'Engineering',
        status: 'active',
        isSyntheticAccount: true,
        hourlyRate: 50,
        team: teamIds[0],
        createdAt: new Date('2025-02-15')
      },
      {
        name: 'Alex Morgan',
        email: 'alex@company.com',
        password: hashedStaffPassword,
        role: 'employee',
        department: 'Product',
        status: 'active',
        isSyntheticAccount: true,
        hourlyRate: 48,
        team: teamIds[1],
        createdAt: new Date('2025-03-01')
      },
      {
        name: 'Elena Rostova',
        email: 'elena@company.com',
        password: hashedStaffPassword,
        role: 'employee',
        department: 'Engineering',
        status: 'active',
        isSyntheticAccount: true,
        hourlyRate: 52,
        team: teamIds[0],
        createdAt: new Date('2025-03-15')
      },
      {
        name: 'Carlos Gomez',
        email: 'carlos@company.com',
        password: hashedStaffPassword,
        role: 'employee',
        department: 'Marketing',
        status: 'active',
        isSyntheticAccount: true,
        hourlyRate: 45,
        team: teamIds[2],
        createdAt: new Date('2025-04-01')
      },
      {
        name: 'Maya Patel',
        email: 'maya@company.com',
        password: hashedStaffPassword,
        role: 'employee',
        department: 'HR',
        status: 'active',
        isSyntheticAccount: true,
        hourlyRate: 42,
        team: teamIds[3],
        createdAt: new Date('2025-04-10')
      }
    ];
    const empRes = await db.collection('employees').insertMany(employeeDocs);
    const empIds = Object.values(empRes.insertedIds);
    await db.collection('employees').createIndex({ email: 1 }, { unique: true });
    console.log(`   ✓ Seeded ${employeeDocs.length} fictional employee accounts.`);

    // 5. Seed Work Schedule & Holidays
    console.log('4. Seeding work schedules and holidays...');
    await db.collection('workschedules').insertOne({
      name: 'Standard Core Schedule',
      weeklyWorkingHours: 40,
      workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      coreHoursStart: '09:00',
      coreHoursEnd: '17:00',
      timezone: 'UTC',
      active: true
    });

    await db.collection('holidays').insertMany([
      { name: "New Year's Day", holidayDate: new Date('2026-01-01'), affectsAll: true },
      { name: 'Memorial Day', holidayDate: new Date('2026-05-25'), affectsAll: true },
      { name: 'Independence Day', holidayDate: new Date('2026-07-04'), affectsAll: true },
      { name: 'Labor Day', holidayDate: new Date('2026-09-07'), affectsAll: true },
      { name: 'Thanksgiving', holidayDate: new Date('2026-11-26'), affectsAll: true }
    ]);

    // 6. Seed Leave Policies & Initial Ledgers
    console.log('5. Seeding leave policies & balance ledger...');
    const policyDocs = [
      { name: 'Annual Leave', code: 'AL', annualEntitlement: 18, accrualFrequency: 'monthly', carryForwardLimit: 5, active: true },
      { name: 'Sick Leave', code: 'SL', annualEntitlement: 12, accrualFrequency: 'annual', carryForwardLimit: 0, active: true },
      { name: 'Casual Leave', code: 'CL', annualEntitlement: 10, accrualFrequency: 'annual', carryForwardLimit: 0, active: true }
    ];
    const policyRes = await db.collection('leavepolicies').insertMany(policyDocs);
    const policyIds = Object.values(policyRes.insertedIds);

    const ledgerEntries = [];
    for (const empId of empIds) {
      ledgerEntries.push({
        employee: empId,
        leavePolicy: policyIds[0],
        transactionType: 'accrual',
        amount: 18,
        description: 'Initial Annual Leave Entitlement',
        createdAt: new Date(),
        dedupKey: `accrual_${policyIds[0]}_${empId}_2026_init`
      });
      ledgerEntries.push({
        employee: empId,
        leavePolicy: policyIds[1],
        transactionType: 'accrual',
        amount: 12,
        description: 'Initial Sick Leave Entitlement',
        createdAt: new Date(),
        dedupKey: `accrual_${policyIds[1]}_${empId}_2026_init`
      });
    }
    await db.collection('leaveledgers').insertMany(ledgerEntries);
    await db.collection('leaveledgers').createIndex({ dedupKey: 1 }, { unique: true, sparse: true });

    // 7. Seed Sample Projects & Tasks
    console.log('6. Seeding sample projects and task catalog...');
    const projectDocs = [
      { name: 'Customer Portal 2.0', code: 'CP2', status: 'active', client: 'Enterprise Client A' },
      { name: 'Cloud Infrastructure Modernization', code: 'CIM', status: 'active', client: 'Internal Platform' },
      { name: 'Mobile App Redesign', code: 'MAR', status: 'active', client: 'Consumer Product' },
      { name: 'Enterprise SOC2 Compliance', code: 'SOC2', status: 'completed', client: 'Security & Legal' }
    ];
    const projRes = await db.collection('projects').insertMany(projectDocs);
    const projIds = Object.values(projRes.insertedIds);

    const taskTitles = [
      'Design Responsive Navigation Shell', 'Implement Token Invalidation Middleware',
      'Optimize MongoDB Compound Indexes', 'Build Real-Time Activity Feed',
      'Implement CSV Formula Injection Defense', 'Refactor Attendance Timesheet Grid',
      'Integrate Automated Leave Accrual Runner', 'Set Up TLS Certificate Rotation',
      'Conduct Accessibility WCAG 2.1 Audit', 'Implement Redis Cache Layer',
      'Add Dark Mode Theme Tokens', 'Configure Socket.io Heartbeat Timeouts'
    ];

    const taskDocs = [];
    const now = new Date();
    for (let i = 0; i < taskTitles.length; i++) {
      taskDocs.push({
        name: taskTitles[i],
        projectId: projIds[i % projIds.length],
        assignedTo: empIds[i % empIds.length],
        status: i % 3 === 0 ? 'completed' : (i % 3 === 1 ? 'in-progress' : 'pending'),
        priority: i % 2 === 0 ? 'high' : 'medium',
        hoursLogged: Math.floor(Math.random() * 25) + 5,
        createdAt: new Date(now.getTime() - (i * 2 * 24 * 60 * 60 * 1000))
      });
    }
    await db.collection('tasks').insertMany(taskDocs);

    // 8. Seed Sample Work Activity Declarations
    console.log('7. Seeding sample activity declarations...');
    const activityDocs = [];
    for (let i = 0; i < 40; i++) {
      activityDocs.push({
        employeeId: empIds[i % empIds.length],
        teamId: teamIds[i % teamIds.length],
        projectId: projIds[i % projIds.length],
        taskName: taskTitles[i % taskTitles.length],
        durationHours: (Math.random() * 4 + 1).toFixed(1) * 1,
        date: new Date(now.getTime() - (i % 14) * 24 * 60 * 60 * 1000),
        comment: `Verified work declaration on ${taskTitles[i % taskTitles.length]}`,
        status: 'verified',
        createdAt: new Date()
      });
    }
    await db.collection('activities').insertMany(activityDocs);

    // 9. Seed Website Policies & Activities
    console.log('8. Seeding website monitoring policies & activity...');
    await db.collection('websitepolicies').insertMany([
      { domain: 'github.com', category: 'Productive', rule: 'allow' },
      { domain: 'stackoverflow.com', category: 'Productive', rule: 'allow' },
      { domain: 'figma.com', category: 'Productive', rule: 'allow' },
      { domain: 'jira.atlassian.com', category: 'Productive', rule: 'allow' },
      { domain: 'reddit.com', category: 'Non-Productive', rule: 'monitor' },
      { domain: 'youtube.com', category: 'Neutral', rule: 'allow' }
    ]);

    await db.collection('websiteactivities').insertMany([
      { employee: empIds[1], domain: 'github.com', title: 'Pull Request Review #102', category: 'Productive', durationSeconds: 1840, timestamp: new Date() },
      { employee: empIds[2], domain: 'stackoverflow.com', title: 'Mongoose Connection Pooling', category: 'Productive', durationSeconds: 920, timestamp: new Date() },
      { employee: empIds[3], domain: 'figma.com', title: 'EmpMonitor UI Tokens', category: 'Productive', durationSeconds: 2450, timestamp: new Date() }
    ]);

    console.log('\n================================================================');
    console.log('✅ DEMO DATABASE SEEDING COMPLETED SUCCESSFULLY!');
    console.log('================================================================');
    console.log('Summary of Seeded Fictional Data:');
    console.log(`  - Employees:       ${employeeDocs.length}`);
    console.log(`  - Teams:           4`);
    console.log(`  - Projects:        ${projectDocs.length}`);
    console.log(`  - Tasks:           ${taskDocs.length}`);
    console.log(`  - Activities:      ${activityDocs.length}`);
    console.log(`  - Leave Policies:  ${policyDocs.length}`);
    console.log('----------------------------------------------------------------');
    console.log('🔐 DEMO ADMINISTRATOR LOGIN CREDENTIALS:');
    console.log('   Email:    admin@company.com');
    console.log(`   Password: ${demoAdminPassword}`);
    if (isGeneratedPassword) {
      console.log('   * (Generated cryptographically. Save this password now to log in!)');
    }
    console.log('----------------------------------------------------------------');
    console.log('This database is 100% sanitized, fictional, and isolated from production.\n');

  } finally {
    await conn.close();
  }
}

seedDemo().catch(err => {
  console.error('\n❌ SEEDING FAILED:', err.message);
  process.exit(1);
});
