/**
 * Idempotent seed script for department Projects, Tasks with realistic
 * creation/completion timings, and realistic core staff productivityScore values.
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const Project = require('../models/Project');
const Task = require('../models/Task');
const { assertSafeSeedDb } = require('./assertSafeSeedDb');

function shiftUtc(baseYmd, deltaDays, hour = 10, minute = 0) {
  const [y, m, d] = baseYmd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays, hour, minute, 0));
}

(async () => {
  try {
    const safeUri = assertSafeSeedDb(process.env.MONGO_URI);
    await mongoose.connect(safeUri);

    const todayStr = new Date().toISOString().slice(0, 10);

    const staff = await Employee.find({
      email: {
        $in: [
          'sarah@company.com',
          'john@company.com',
          'mboomika205@gmail.com',
          'eng.mgr@company.com',
          'alex@company.com',
          'sales.mgr@company.com',
          'admin@company.com'
        ]
      }
    });
    const byEmail = new Map(staff.map((s) => [s.email, s]));

    // 1. Update realistic productivity scores on core staff
    const productivityTargets = {
      'admin@company.com': 91,
      'eng.mgr@company.com': 89,
      'sarah@company.com': 87,
      'john@company.com': 86,
      'mboomika205@gmail.com': 84,
      'sales.mgr@company.com': 85,
      'alex@company.com': 83
    };
    for (const [email, score] of Object.entries(productivityTargets)) {
      const emp = byEmail.get(email);
      if (emp) {
        emp.productivityScore = score;
        await emp.save();
      }
    }

    const engMgr = byEmail.get('eng.mgr@company.com');
    const salesMgr = byEmail.get('sales.mgr@company.com');
    const adminUser = byEmail.get('admin@company.com');

    // 2. Seed department Projects
    const projectSeeds = [
      {
        externalId: 'PROJ-ENG-SWMI-CORE',
        name: 'SWMI Telemetry Engine v2',
        description: 'Real-time employee activity ingestion, Socket.io alerts, and MongoDB analytics.',
        department: 'Engineering',
        owner: engMgr?._id,
        status: 'active',
        startDate: shiftUtc(todayStr, -58),
        dueDate: shiftUtc(todayStr, 25)
      },
      {
        externalId: 'PROJ-ENG-ML-OPS',
        name: 'Workforce ML Anomaly Pipeline',
        description: 'Isolation Forest workload detection and task duration forecasting service.',
        department: 'Engineering',
        owner: engMgr?._id,
        status: 'active',
        startDate: shiftUtc(todayStr, -45),
        dueDate: shiftUtc(todayStr, 18)
      },
      {
        externalId: 'PROJ-ENG-UI-REVAMP',
        name: 'Enterprise Command Deck UI',
        description: 'Role-themed dashboard, dark mode, and document governance portal.',
        department: 'Engineering',
        owner: engMgr?._id,
        status: 'active',
        startDate: shiftUtc(todayStr, -30),
        dueDate: shiftUtc(todayStr, 14)
      },
      {
        externalId: 'PROJ-ENG-SEC-AUDIT',
        name: 'RBAC & JWT Hardening',
        description: 'Dual-token refresh rotation, audit trails, and cross-department guards.',
        department: 'Engineering',
        owner: engMgr?._id,
        status: 'completed',
        startDate: shiftUtc(todayStr, -55),
        dueDate: shiftUtc(todayStr, -5)
      },
      {
        externalId: 'PROJ-SLS-Q4-REV',
        name: 'Q4 Enterprise Expansion',
        description: 'Mid-market & enterprise client onboarding and renewal pipeline.',
        department: 'Sales',
        owner: salesMgr?._id,
        status: 'active',
        startDate: shiftUtc(todayStr, -40),
        dueDate: shiftUtc(todayStr, 20)
      },
      {
        externalId: 'PROJ-DSN-SYS',
        name: 'SWMI Design System 2.0',
        description: 'Component library tokens, accessibility audit, and responsive layout polish.',
        department: 'Design',
        owner: adminUser?._id,
        status: 'active',
        startDate: shiftUtc(todayStr, -35),
        dueDate: shiftUtc(todayStr, 15)
      }
    ];

    let projectsCreated = 0;
    for (const p of projectSeeds) {
      const existing = await Project.findOne({ externalId: p.externalId }).lean();
      if (!existing) {
        await Project.create(p);
        projectsCreated++;
      }
    }

    // 3. Seed realistic Tasks with completion timing spread across past 2 months + current week
    const taskSeeds = [
      // Completed / Accepted tasks in Engineering (spread over -54d to 0d)
      { ext: 'TASK-ENG-001', title: 'Implement JWT Refresh Token Rotation', dept: 'Engineering', email: 'john@company.com', proj: 'RBAC & JWT Hardening', prio: 'high', status: 'accepted', startOffset: -54, durHours: 14, planned: 12, dueOffset: -50 },
      { ext: 'TASK-ENG-002', title: 'Add Department Scope RBAC Middleware', dept: 'Engineering', email: 'john@company.com', proj: 'RBAC & JWT Hardening', prio: 'high', status: 'completed', startOffset: -49, durHours: 10, planned: 10, dueOffset: -46 },
      { ext: 'TASK-ENG-003', title: 'Build Sidebar & Role Theme Tokens', dept: 'Engineering', email: 'sarah@company.com', proj: 'Enterprise Command Deck UI', prio: 'medium', status: 'accepted', startOffset: -46, durHours: 8, planned: 8, dueOffset: -43 },
      { ext: 'TASK-ENG-004', title: 'Optimize MongoDB Attendance Indexes', dept: 'Engineering', email: 'john@company.com', proj: 'SWMI Telemetry Engine v2', prio: 'high', status: 'completed', startOffset: -42, durHours: 11, planned: 12, dueOffset: -39 },
      { ext: 'TASK-ENG-005', title: 'Create Workday Timeline Event Aggregator', dept: 'Engineering', email: 'mboomika205@gmail.com', proj: 'SWMI Telemetry Engine v2', prio: 'medium', status: 'accepted', startOffset: -37, durHours: 16, planned: 16, dueOffset: -34 },
      { ext: 'TASK-ENG-006', title: 'Train Workload Isolation Forest Baseline', dept: 'Engineering', email: 'john@company.com', proj: 'Workforce ML Anomaly Pipeline', prio: 'high', status: 'completed', startOffset: -32, durHours: 18, planned: 16, dueOffset: -28 },
      { ext: 'TASK-ENG-007', title: 'Integrate Recharts Area & Bar Dashboards', dept: 'Engineering', email: 'sarah@company.com', proj: 'Enterprise Command Deck UI', prio: 'medium', status: 'accepted', startOffset: -26, durHours: 9, planned: 10, dueOffset: -23 },
      { ext: 'TASK-ENG-008', title: 'Document Access Request Notification Hook', dept: 'Engineering', email: 'mboomika205@gmail.com', proj: 'RBAC & JWT Hardening', prio: 'medium', status: 'completed', startOffset: -21, durHours: 7, planned: 8, dueOffset: -19 },
      { ext: 'TASK-ENG-009', title: 'Build Leave Balance Ledger Reversal Guard', dept: 'Engineering', email: 'john@company.com', proj: 'SWMI Telemetry Engine v2', prio: 'high', status: 'accepted', startOffset: -15, durHours: 12, planned: 12, dueOffset: -12 },
      { ext: 'TASK-ENG-010', title: 'Implement Dark Mode Chart Tooltips', dept: 'Engineering', email: 'sarah@company.com', proj: 'Enterprise Command Deck UI', prio: 'low', status: 'completed', startOffset: -11, durHours: 6, planned: 6, dueOffset: -9 },
      { ext: 'TASK-ENG-011', title: 'Add CSV Workforce Export Endpoint', dept: 'Engineering', email: 'mboomika205@gmail.com', proj: 'SWMI Telemetry Engine v2', prio: 'medium', status: 'accepted', startOffset: -6, durHours: 8, planned: 8, dueOffset: -4 },
      { ext: 'TASK-ENG-012', title: 'Tune ML Duration Prediction Priors', dept: 'Engineering', email: 'john@company.com', proj: 'Workforce ML Anomaly Pipeline', prio: 'high', status: 'completed', startOffset: -5, durHours: 11, planned: 12, dueOffset: -3 },
      { ext: 'TASK-ENG-013', title: 'Polish Employee Dashboard Attendance Controls', dept: 'Engineering', email: 'sarah@company.com', proj: 'Enterprise Command Deck UI', prio: 'medium', status: 'accepted', startOffset: -4, durHours: 7, planned: 8, dueOffset: -2 },
      { ext: 'TASK-ENG-014', title: 'Verify Socket.io Real-Time Alert Rooms', dept: 'Engineering', email: 'mboomika205@gmail.com', proj: 'SWMI Telemetry Engine v2', prio: 'medium', status: 'completed', startOffset: -2, durHours: 9, planned: 10, dueOffset: -1 },
      { ext: 'TASK-ENG-015', title: 'Audit Cross-Department Timeline Isolation', dept: 'Engineering', email: 'john@company.com', proj: 'RBAC & JWT Hardening', prio: 'high', status: 'accepted', startOffset: -1, durHours: 6, planned: 8, dueOffset: 0 },

      // Submitted (Pending Approval) in Engineering
      { ext: 'TASK-ENG-016', title: 'Add Department Permission Request Filter', dept: 'Engineering', email: 'sarah@company.com', proj: 'Enterprise Command Deck UI', prio: 'medium', status: 'submitted', startOffset: -3, durHours: 0, planned: 6, dueOffset: 1 },
      { ext: 'TASK-ENG-017', title: 'Optimize Redis Rate-Limit Fallback', dept: 'Engineering', email: 'john@company.com', proj: 'SWMI Telemetry Engine v2', prio: 'high', status: 'submitted', startOffset: -2, durHours: 0, planned: 8, dueOffset: 2 },
      { ext: 'TASK-ENG-018', title: 'Implement Document Expiry Cron Check', dept: 'Engineering', email: 'mboomika205@gmail.com', proj: 'RBAC & JWT Hardening', prio: 'medium', status: 'submitted', startOffset: -2, durHours: 0, planned: 5, dueOffset: 2 },

      // Active / In-progress / Pending / Overdue in Engineering
      { ext: 'TASK-ENG-019', title: 'Build Team Velocity Weekly Digest', dept: 'Engineering', email: 'sarah@company.com', proj: 'Enterprise Command Deck UI', prio: 'medium', status: 'in-progress', startOffset: -2, durHours: 0, planned: 10, dueOffset: 4 },
      { ext: 'TASK-ENG-020', title: 'Add Anomaly Drift Alert Thresholds', dept: 'Engineering', email: 'john@company.com', proj: 'Workforce ML Anomaly Pipeline', prio: 'high', status: 'in-progress', startOffset: -3, durHours: 0, planned: 14, dueOffset: 5 },
      { ext: 'TASK-ENG-021', title: 'Refactor Activity Monitoring Feed Pagination', dept: 'Engineering', email: 'mboomika205@gmail.com', proj: 'SWMI Telemetry Engine v2', prio: 'low', status: 'pending', startOffset: -1, durHours: 0, planned: 6, dueOffset: 7 },
      { ext: 'TASK-ENG-022', title: 'Configure Automated Regression Smoke Suite', dept: 'Engineering', email: 'sarah@company.com', proj: 'SWMI Telemetry Engine v2', prio: 'high', status: 'pending', startOffset: 0, durHours: 0, planned: 8, dueOffset: 8 },
      { ext: 'TASK-ENG-023', title: 'Legacy Activity Archive Cleanup Script', dept: 'Engineering', email: 'john@company.com', proj: 'SWMI Telemetry Engine v2', prio: 'medium', status: 'overdue', startOffset: -10, durHours: 0, planned: 6, dueOffset: -3 },
      { ext: 'TASK-ENG-024', title: 'Mobile Responsive Table Breakpoint QA', dept: 'Engineering', email: 'mboomika205@gmail.com', proj: 'Enterprise Command Deck UI', prio: 'low', status: 'overdue', startOffset: -8, durHours: 0, planned: 5, dueOffset: -2 },

      // Sales & Design tasks
      { ext: 'TASK-SLS-001', title: 'Prepare Q4 Enterprise Renewal Deck', dept: 'Sales', email: 'sales.mgr@company.com', proj: 'Q4 Enterprise Expansion', prio: 'high', status: 'completed', startOffset: -18, durHours: 10, planned: 10, dueOffset: -14 },
      { ext: 'TASK-SLS-002', title: 'Finalize Channel Partner Commission Tiering', dept: 'Sales', email: 'sales.mgr@company.com', proj: 'Q4 Enterprise Expansion', prio: 'medium', status: 'accepted', startOffset: -6, durHours: 8, planned: 8, dueOffset: -3 },
      { ext: 'TASK-SLS-003', title: 'Conduct Top 10 Account Executive Briefings', dept: 'Sales', email: 'sales.mgr@company.com', proj: 'Q4 Enterprise Expansion', prio: 'high', status: 'in-progress', startOffset: -2, durHours: 0, planned: 12, dueOffset: 6 },
      { ext: 'TASK-DSN-001', title: 'Design Role-Themed Sidebar Color Tokens', dept: 'Design', email: 'alex@company.com', proj: 'SWMI Design System 2.0', prio: 'high', status: 'accepted', startOffset: -20, durHours: 9, planned: 10, dueOffset: -16 },
      { ext: 'TASK-DSN-002', title: 'Audit WCAG Contrast for Dark Mode Cards', dept: 'Design', email: 'alex@company.com', proj: 'SWMI Design System 2.0', prio: 'medium', status: 'completed', startOffset: -4, durHours: 7, planned: 8, dueOffset: -1 },
      { ext: 'TASK-DSN-003', title: 'Create Vector Icon Spec for Workforce Hub', dept: 'Design', email: 'alex@company.com', proj: 'SWMI Design System 2.0', prio: 'medium', status: 'in-progress', startOffset: -1, durHours: 0, planned: 8, dueOffset: 5 }
    ];

    let tasksCreated = 0;
    for (const item of taskSeeds) {
      const existing = await Task.findOne({ externalId: item.ext }).lean();
      if (existing) continue;

      const assignee = byEmail.get(item.email);
      if (!assignee) continue;
      const assigner = item.dept === 'Engineering' ? engMgr : item.dept === 'Sales' ? salesMgr : adminUser;

      const createdAt = shiftUtc(todayStr, item.startOffset, 9, 30);
      const isDone = item.status === 'completed' || item.status === 'accepted';
      const completedAt = isDone ? new Date(createdAt.getTime() + item.durHours * 3600000) : undefined;
      const dueDate = shiftUtc(todayStr, item.dueOffset, 18, 0);

      const submissions = [];
      if (item.status === 'submitted' || item.status === 'accepted') {
        submissions.push({
          submittedBy: assignee._id,
          summary: `Completed ${item.title} and verified test coverage.`,
          submittedAt: completedAt || shiftUtc(todayStr, -1, 16, 0),
          reviewStatus: item.status === 'accepted' ? 'accepted' : 'pending_review',
          reviewedBy: item.status === 'accepted' ? assigner?._id : null,
          reviewNotes: item.status === 'accepted' ? 'Verified and accepted.' : '',
          reviewedAt: item.status === 'accepted' ? completedAt : null
        });
      }

      // Insert via collection/create with explicit timestamps so createdAt reflects real startOffset
      const doc = new Task({
        externalId: item.ext,
        title: item.title,
        description: `${item.title} (${item.proj})`,
        assignedTo: assignee._id,
        assignedBy: assigner?._id,
        priority: item.prio,
        status: item.status,
        dueDate,
        completedAt,
        department: item.dept,
        plannedHours: item.planned,
        mlPredictedHours: Number((item.planned * 1.05).toFixed(1)),
        project: item.proj,
        workSubmissions: submissions,
        createdAt,
        updatedAt: completedAt || createdAt
      });
      await doc.save({ timestamps: false });
      tasksCreated++;
    }

    // 4. Sync tasksAssigned and tasksDone counts on core staff
    for (const emp of staff) {
      const empTasks = await Task.find({ assignedTo: emp._id }).select('status').lean();
      if (empTasks.length > 0) {
        const done = empTasks.filter((t) => ['completed', 'accepted'].includes(t.status)).length;
        await Employee.updateOne(
          { _id: emp._id },
          { $set: { tasksAssigned: empTasks.length, tasksDone: done } }
        );
      }
    }

    console.log('Seeded projects:', projectsCreated, '| Seeded tasks:', tasksCreated);
  } catch (err) {
    console.error('Error:', err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
