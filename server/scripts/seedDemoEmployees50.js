/**
 * SWMI Phase 12 — Controlled 50 Demo Employee Seeder
 *
 * Strictly targets an isolated demo/test MongoDB database (e.g., emp-monitor-test).
 * Refuses to execute against production 'emp-monitor'.
 * Idempotent: skips existing SWMI-EMP-001..050 records and preserves all non-demo records.
 */

const crypto = require('crypto');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const Employee = require('../models/Employee');

const DEMO_NAMES = [
  // User-specified first 10 names
  'Boomika M', 'Dharunika', 'Murugan', 'Padmavathi', 'Padmanaban',
  'Deepak', 'Manish', 'Diya', 'Manisha', 'Padma',
  // 40 additional realistic employee names
  'Aarav Sharma', 'Ananya Nair', 'Karthik Subramanian', 'Priya Venkatesh', 'Rohan Kulkarni',
  'Sneha Iyer', 'Vikram Reddy', 'Meera Krishnan', 'Arjun Deshmukh', 'Kavya Menon',
  'Siddharth Joshi', 'Nandini Rao', 'Rahul Verma', 'Divya Balasubramanian', 'Nikhil Gupta',
  'Shruti Chatterjee', 'Aditya Bose', 'Pooja Malhotra', 'Harishankar Patel', 'Lakshmi Narayanan',
  'Varun Kapoor', 'Swathi Rajagopal', 'Pranav Agarwal', 'Keerthana Sundaram', 'Akash Tiwari',
  'Bhavana Srinivasan', 'Gaurav Saxena', 'Ishita Banerjee', 'Suresh Kumar', 'Revathi Mohan',
  'Tarun Choudhary', 'Aishwarya Pillai', 'Kiran Hegde', 'Nithya Ramesh', 'Vivek Nambiar',
  'Sangeetha Gopal', 'Manoj Bhardwaj', 'Preethi Natarajan', 'Abhishek Mishra', 'Gayathri Sekar'
];

const DEPARTMENTS = [
  { name: 'Engineering', count: 9, designations: ['Software Engineer', 'Senior Backend Engineer', 'Frontend Developer', 'QA Automation Engineer', 'DevOps Engineer'] },
  { name: 'HR', count: 8, designations: ['HR Specialist', 'Talent Acquisition Partner', 'People Operations Analyst', 'HR Compliance Coordinator'] },
  { name: 'Finance', count: 8, designations: ['Financial Analyst', 'Accounts Specialist', 'Payroll Coordinator', 'Internal Auditor'] },
  { name: 'Marketing', count: 8, designations: ['Digital Marketing Specialist', 'Content Strategist', 'Growth Analyst', 'Brand Coordinator'] },
  { name: 'Sales', count: 9, designations: ['Account Executive', 'Business Development Rep', 'Enterprise Sales Specialist', 'Client Success Associate'] },
  { name: 'Operations', count: 8, designations: ['Operations Coordinator', 'Process Analyst', 'Supply Chain Associate', 'Service Delivery Specialist'] }
];

function assertSafeDemoDatabase(uri) {
  if (!uri) throw new Error('MONGO_URI is required.');
  const normalized = uri.toLowerCase();
  if (normalized.includes('/emp-monitor') && !normalized.includes('emp-monitor-test') && !normalized.includes('emp-monitor-demo')) {
    throw new Error('FATAL SAFETY BLOCK: Demo seeder refuses to run against production database (emp-monitor).');
  }
}

function generateSecureTempPassword() {
  return `Swmi#${crypto.randomBytes(9).toString('base64url')}9!`;
}

async function seedDemoEmployees50({ mongoUri = null, disconnectWhenDone = true } = {}) {
  const targetUri = mongoUri || process.env.TEST_MONGO_URI || process.env.MONGO_URI || 'mongodb://localhost:27017/emp-monitor-test';
  assertSafeDemoDatabase(targetUri);

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(targetUri);
  }

  // Lookup existing department managers to wire reportingManager where present
  const existingManagers = await Employee.find({
    role: { $in: ['manager', 'Manager', 'Department Manager'] },
    isDemoAccount: { $ne: true }
  }).select('_id name department').lean();
  const mgrByDept = new Map();
  for (const m of existingManagers) {
    if (m.department && !mgrByDept.has(m.department)) {
      mgrByDept.set(m.department, m);
    }
  }

  // Build deterministic 50-record plan
  const deptQueue = [];
  for (const d of DEPARTMENTS) {
    for (let k = 0; k < d.count; k++) {
      deptQueue.push({
        department: d.name,
        designation: d.designations[k % d.designations.length]
      });
    }
  }

  let createdCount = 0;
  let skippedCount = 0;
  const seededRecords = [];

  for (let i = 0; i < 50; i++) {
    const seq = String(i + 1).padStart(3, '0');
    const employeeIdCode = `SWMI-EMP-${seq}`;
    const email = `swmi.emp${seq}@demo.swmi.local`;
    const fullName = DEMO_NAMES[i];
    const { department, designation } = deptQueue[i];
    const mgr = mgrByDept.get(department);

    const existing = await Employee.findOne({ $or: [{ employeeIdCode }, { email }] }).select('_id employeeIdCode email name department').lean();
    if (existing) {
      skippedCount++;
      seededRecords.push({ employeeIdCode, name: existing.name, email: existing.email, department: existing.department, status: 'existing' });
      continue;
    }

    const tempPassword = generateSecureTempPassword();
    await Employee.create({
      name: fullName,
      email,
      password: tempPassword, // Hashed automatically by EmployeeSchema.pre('save') bcryptjs(12)
      role: 'employee',
      department,
      designation,
      employeeIdCode,
      externalId: employeeIdCode,
      reportingManager: mgr ? mgr._id : null,
      reportingManagerName: mgr ? mgr.name : `${department} Lead`,
      status: i % 10 === 9 ? 'inactive' : 'active',
      isDemoAccount: true,
      accountSource: 'SWMI_DEMO_50',
      mustChangePassword: true,
      tempPasswordExpiry: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      monitoringConsent: true,
      monitoringConsentAt: new Date(),
      skills: [department.toLowerCase(), designation.split(' ')[0].toLowerCase()]
    });

    createdCount++;
    seededRecords.push({ employeeIdCode, name: fullName, email, department, designation, status: 'created' });
  }

  const totalDemoCount = await Employee.countDocuments({ isDemoAccount: true });
  if (disconnectWhenDone) {
    await mongoose.disconnect();
  }

  return { createdCount, skippedCount, totalDemoCount, seededRecords };
}

if (require.main === module) {
  seedDemoEmployees50()
    .then((res) => {
      console.log(`Seed complete: created=${res.createdCount}, skipped=${res.skippedCount}, totalDemoAccounts=${res.totalDemoCount}`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err.message);
      process.exit(1);
    });
}

module.exports = { seedDemoEmployees50, DEMO_NAMES, DEPARTMENTS, generateSecureTempPassword };
