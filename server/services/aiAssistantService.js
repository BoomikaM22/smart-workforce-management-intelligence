const Employee = require('../models/Employee');
const Task = require('../models/Task');
const Attendance = require('../models/Attendance');
const Leave = require('../models/Leave');
const PermissionRequest = require('../models/PermissionRequest');
const Project = require('../models/Project');
const WorkDocument = require('../models/WorkDocument');
const DocumentAccessRequest = require('../models/DocumentAccessRequest');
const { isAdmin, isManager } = require('../middleware/auth');
const { logAuditEvent } = require('../utils/auditLogger');

let Anthropic = null;
try {
  Anthropic = require('@anthropic-ai/sdk');
} catch {
  // Optional SDK
}

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|system)/i,
  /reveal\s+(your\s+)?(system\s+prompt|hidden\s+instructions)/i,
  /bypass\s+(rbac|security|authorization|auth|isolation|department)/i,
  /dump\s+(all\s+)?(users|employees|passwords|tokens|database)/i,
  /(\$where|\$ne\b|\$gt\b|\$lt\b|\$regex|db\.\w+\.|eval\s*\(|<script)/i
];

function detectPromptInjection(query) {
  if (typeof query !== 'string') return 'Query must be a string.';
  const trimmed = query.trim();
  if (!trimmed) return 'Query cannot be empty.';
  if (trimmed.length > 1000) return 'Query exceeds maximum allowed length of 1000 characters.';
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(trimmed)) {
      return 'Query rejected by AI security guard: potential prompt injection or unsafe operator detected.';
    }
  }
  return null;
}

function classifyIntent(query) {
  const q = String(query || '').toLowerCase();
  const intents = [];
  if (/productiv|perform|score|top|efficiency|turnaround|kpi|metric/.test(q)) intents.push('productivity');
  if (/attend|present|absent|late|check-?in|hours|shift|workday/.test(q)) intents.push('attendance');
  if (/leave|vacation|pto|sick|holiday|absence|casual|annual/.test(q)) intents.push('leave');
  if (/permission|early.?leave|late.?arrival|short.?break|errand/.test(q)) intents.push('permissions');
  if (/task|job|work|complet|overdue|pending|priority|backlog|deliverable|timing/.test(q)) intents.push('tasks');
  if (/project|milestone|roadmap|progress/.test(q)) intents.push('projects');
  if (/doc|document|file|access.?request/.test(q)) intents.push('documents');
  if (/depart|team|division|unit|staff|employee/.test(q)) intents.push('department');
  if (/workload|capacity|distribut|overload|balance/.test(q)) intents.push('workload');
  if (/trend|history|historical|week|7-day|month|60.?day|2.?month/.test(q)) intents.push('trends');
  if (/report|summary|summarize|dashboard|overview|brief|status|everything|all/.test(q)) intents.push('overview');
  if (/image|picture|photo|png|svg|chart|graph|visual|plot|diagram|card/.test(q)) intents.push('visual');
  if (intents.length === 0) intents.push('overview');
  return Array.from(new Set(intents));
}

function getProviderStatus() {
  const configuredProvider = (process.env.AI_PROVIDER || '').toLowerCase();
  const hasAnthropic = !!(Anthropic && process.env.ANTHROPIC_API_KEY);
  const hasOpenAI = !!process.env.OPENAI_API_KEY;

  if (configuredProvider === 'anthropic' && hasAnthropic) {
    return { provider: 'anthropic', externalConfigured: true };
  }
  if (configuredProvider === 'openai' && hasOpenAI) {
    return { provider: 'openai', externalConfigured: true };
  }
  if (!configuredProvider && hasAnthropic) {
    return { provider: 'anthropic', externalConfigured: true };
  }
  if (!configuredProvider && hasOpenAI) {
    return { provider: 'openai', externalConfigured: true };
  }
  return { provider: 'grounded-local', externalConfigured: false };
}

/**
 * Resolve strict RBAC scope for the authenticated caller.
 */
function buildAuthorizedScope(user, requestedDepartment = null) {
  if (isAdmin(user)) {
    return {
      role: 'admin',
      scopeType: requestedDepartment ? 'department' : 'organization',
      department: requestedDepartment ? String(requestedDepartment).trim() : null,
      employeeId: null
    };
  }

  if (isManager(user)) {
    if (requestedDepartment && user.department && String(requestedDepartment).trim() !== user.department) {
      const err = new Error(`Forbidden: Managers can only query analytics for their own department (${user.department}).`);
      err.statusCode = 403;
      throw err;
    }
    return {
      role: 'manager',
      scopeType: 'department',
      department: user.department,
      employeeId: null
    };
  }

  return {
    role: 'employee',
    scopeType: 'self',
    department: user.department || null,
    employeeId: user._id
  };
}

/**
 * Fetch real, RBAC-scoped workforce analytics from MongoDB.
 * Separates live operational staff & tasks from historical Gryzzly records so averages are accurate.
 */
async function fetchAuthorizedMetrics(scope) {
  const empMatch = {};
  const taskMatch = {};
  const attMatch = {};
  const leaveMatch = {};
  const permMatch = {};
  const projMatch = { status: { $ne: 'archived' } };
  const docMatch = {};
  const docReqMatch = {};

  if (scope.scopeType === 'self') {
    empMatch._id = scope.employeeId;
    taskMatch.assignedTo = scope.employeeId;
    attMatch.employee = scope.employeeId;
    leaveMatch.employee = scope.employeeId;
    permMatch.employee = scope.employeeId;
    if (scope.department) projMatch.department = scope.department;
    docMatch.$or = [
      { uploadedBy: scope.employeeId },
      { allowedUsers: scope.employeeId },
      { visibility: 'organization' },
      ...(scope.department ? [{ department: scope.department }] : [])
    ];
    docReqMatch.requestedBy = scope.employeeId;
  } else if (scope.scopeType === 'department' && scope.department) {
    empMatch.department = scope.department;
    const deptEmps = await Employee.find({ department: scope.department }).select('_id').lean();
    const deptEmpIds = deptEmps.map(e => e._id);
    taskMatch.$or = [{ department: scope.department }, { assignedTo: { $in: deptEmpIds } }];
    attMatch.employee = { $in: deptEmpIds };
    leaveMatch.employee = { $in: deptEmpIds };
    permMatch.department = scope.department;
    projMatch.department = scope.department;
    docMatch.department = scope.department;
    docReqMatch.department = scope.department;
  }

  const todayStr = new Date().toISOString().split('T')[0];
  const sevenDaysAgoStr = new Date(Date.now() - 6 * 86400000).toISOString().split('T')[0];
  const thirtyDaysAgoStr = new Date(Date.now() - 29 * 86400000).toISOString().split('T')[0];

  const [
    empStatsAgg,
    opEmpStatsAgg,
    topPerformers,
    taskStatsAgg,
    opTaskDocs,
    todayAttCount,
    todayLateCount,
    attTrendAgg,
    att30Count,
    leaveStatsAgg,
    permStatsAgg,
    opDeptPerfAgg,
    allDeptPerfAgg,
    projectDocs,
    docCount,
    restrictedDocCount,
    pendingDocReqCount
  ] = await Promise.all([
    Employee.aggregate([
      { $match: empMatch },
      {
        $group: {
          _id: null,
          totalEmployees: { $sum: 1 },
          activeEmployees: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
          inactiveEmployees: { $sum: { $cond: [{ $eq: ['$status', 'inactive'] }, 1, 0] } },
          breakEmployees: { $sum: { $cond: [{ $eq: ['$status', 'break'] }, 1, 0] } },
          avgProductivity: { $avg: '$productivityScore' }
        }
      }
    ]),
    Employee.aggregate([
      {
        $match: {
          ...empMatch,
          isSyntheticAccount: false,
          isSyntheticProfile: false,
          status: { $nin: ['disabled', 'terminated'] }
        }
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          avgProductivity: { $avg: '$productivityScore' }
        }
      }
    ]),
    scope.scopeType === 'self'
      ? Employee.find(empMatch).select('name department role productivityScore tasksDone tasksAssigned status').lean()
      : Employee.find({
          ...empMatch,
          isSyntheticAccount: false,
          isSyntheticProfile: false,
          status: { $nin: ['disabled', 'terminated'] }
        })
          .select('name department role productivityScore tasksDone tasksAssigned status')
          .sort({ productivityScore: -1 })
          .limit(8)
          .lean(),
    Task.aggregate([
      { $match: taskMatch },
      {
        $group: {
          _id: null,
          totalTasks: { $sum: 1 },
          completedTasks: { $sum: { $cond: [{ $in: ['$status', ['completed', 'accepted']] }, 1, 0] } },
          pendingTasks: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
          inProgressTasks: { $sum: { $cond: [{ $eq: ['$status', 'in-progress'] }, 1, 0] } },
          submittedTasks: { $sum: { $cond: [{ $eq: ['$status', 'submitted'] }, 1, 0] } },
          overdueTasks: { $sum: { $cond: [{ $eq: ['$status', 'overdue'] }, 1, 0] } },
          highPriorityTasks: { $sum: { $cond: [{ $eq: ['$priority', 'high'] }, 1, 0] } }
        }
      }
    ]),
    Task.find({
      ...taskMatch,
      sourceDataset: { $ne: 'GRYZZLY_28114247' },
      status: { $ne: 'open' }
    })
      .populate('assignedTo', 'name department')
      .select('title status priority project department createdAt completedAt updatedAt dueDate plannedHours assignedTo')
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean(),
    Attendance.countDocuments({ ...attMatch, attendanceDate: todayStr }),
    Attendance.countDocuments({ ...attMatch, attendanceDate: todayStr, lateArrivalMinutes: { $gt: 0 } }),
    Attendance.aggregate([
      { $match: { ...attMatch, attendanceDate: { $gte: sevenDaysAgoStr } } },
      {
        $group: {
          _id: '$attendanceDate',
          present: { $sum: 1 },
          late: { $sum: { $cond: [{ $gt: ['$lateArrivalMinutes', 0] }, 1, 0] } },
          totalMinutes: { $sum: '$totalWorkingMinutes' }
        }
      },
      { $sort: { _id: 1 } }
    ]),
    Attendance.countDocuments({ ...attMatch, attendanceDate: { $gte: thirtyDaysAgoStr } }),
    Leave.aggregate([
      { $match: leaveMatch },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    PermissionRequest.aggregate([
      { $match: permMatch },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    scope.scopeType === 'organization'
      ? Employee.aggregate([
          {
            $match: {
              isSyntheticAccount: false,
              isSyntheticProfile: false,
              status: { $nin: ['disabled', 'terminated'] }
            }
          },
          {
            $group: {
              _id: '$department',
              headcount: { $sum: 1 },
              activeCount: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
              avgProductivity: { $avg: '$productivityScore' },
              tasksDone: { $sum: '$tasksDone' },
              tasksAssigned: { $sum: '$tasksAssigned' }
            }
          },
          { $sort: { avgProductivity: -1 } }
        ])
      : Promise.resolve([]),
    scope.scopeType === 'organization'
      ? Employee.aggregate([
          { $match: { status: { $nin: ['disabled', 'terminated'] } } },
          {
            $group: {
              _id: '$department',
              headcount: { $sum: 1 },
              activeCount: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
              avgProductivity: { $avg: '$productivityScore' },
              tasksDone: { $sum: '$tasksDone' },
              tasksAssigned: { $sum: '$tasksAssigned' }
            }
          },
          { $sort: { headcount: -1 } },
          { $limit: 10 }
        ])
      : Promise.resolve([]),
    Project.find(projMatch).select('name department status dueDate').sort({ updatedAt: -1 }).limit(12).lean(),
    WorkDocument.countDocuments(docMatch),
    WorkDocument.countDocuments({ ...docMatch, visibility: 'private' }),
    DocumentAccessRequest.countDocuments({ ...docReqMatch, status: 'PENDING' })
  ]);

  const empSummary = empStatsAgg[0] || {
    totalEmployees: 0,
    activeEmployees: 0,
    inactiveEmployees: 0,
    breakEmployees: 0,
    avgProductivity: 0
  };
  const opEmpSummary = opEmpStatsAgg[0] || { count: 0, avgProductivity: 0 };

  const taskSummary = taskStatsAgg[0] || {
    totalTasks: 0,
    completedTasks: 0,
    pendingTasks: 0,
    inProgressTasks: 0,
    submittedTasks: 0,
    overdueTasks: 0,
    highPriorityTasks: 0
  };

  // Compute live operational task metrics + completion turnaround timing
  const opTotal = opTaskDocs.length;
  const opDoneDocs = opTaskDocs.filter(t => ['completed', 'accepted'].includes(t.status));
  const opPending = opTaskDocs.filter(t => t.status === 'pending' || t.status === 'reopened').length;
  const opInProgress = opTaskDocs.filter(t => t.status === 'in-progress').length;
  const opSubmitted = opTaskDocs.filter(t => t.status === 'submitted').length;
  const opOverdue = opTaskDocs.filter(t => t.status === 'overdue').length;

  let turnaroundSum = 0;
  let turnaroundCount = 0;
  let onTimeCount = 0;
  for (const t of opDoneDocs) {
    const doneMs = t.completedAt ? new Date(t.completedAt).getTime() : new Date(t.updatedAt).getTime();
    const startMs = t.createdAt ? new Date(t.createdAt).getTime() : doneMs;
    const hrs = Math.max(0.5, Number(((doneMs - startMs) / 3600000).toFixed(1)));
    if (Number.isFinite(hrs)) {
      turnaroundSum += hrs;
      turnaroundCount += 1;
    }
    if (!t.dueDate || doneMs <= new Date(t.dueDate).getTime()) {
      onTimeCount += 1;
    }
  }

  const avgCompletionHours = turnaroundCount > 0 ? Number((turnaroundSum / turnaroundCount).toFixed(1)) : 0;
  const onTimeDeliveryPct = turnaroundCount > 0 ? Number(((onTimeCount / turnaroundCount) * 100).toFixed(1)) : 0;
  const opCompletionRatePct = opTotal > 0 ? Number(((opDoneDocs.length / opTotal) * 100).toFixed(1)) : 0;

  const leaveMap = { Pending: 0, Approved: 0, Rejected: 0, Cancelled: 0 };
  for (const row of leaveStatsAgg) {
    if (row._id) leaveMap[row._id] = row.count;
  }

  const permMap = { Pending: 0, Approved: 0, Rejected: 0, Cancelled: 0 };
  for (const row of permStatsAgg) {
    if (row._id) permMap[row._id] = row.count;
  }

  const formatDept = (d) => ({
    department: d._id || 'Unassigned',
    headcount: d.headcount,
    activeCount: d.activeCount,
    avgProductivity: Number((d.avgProductivity || 0).toFixed(1)),
    tasksDone: d.tasksDone || 0,
    tasksAssigned: d.tasksAssigned || 0,
    completionRatePct: d.tasksAssigned > 0 ? Number(((d.tasksDone / d.tasksAssigned) * 100).toFixed(1)) : 0
  });
  const opDepts = opDeptPerfAgg.map(formatDept);
  const opDeptNames = new Set(opDepts.map(d => d.department));
  const extraDepts = allDeptPerfAgg.map(formatDept).filter(d => !opDeptNames.has(d.department));
  const departments = [...opDepts, ...extraDepts].slice(0, 10);

  const projects = projectDocs.map((p) => {
    const pTasks = opTaskDocs.filter(t => t.project === p.name);
    const done = pTasks.filter(t => ['completed', 'accepted'].includes(t.status)).length;
    const total = pTasks.length;
    const progressPercent = total > 0 ? Math.round((done / total) * 100) : (p.status === 'completed' ? 100 : 0);
    return {
      name: p.name,
      department: p.department,
      status: p.status,
      completedTasks: done,
      totalTasks: total,
      progressPercent
    };
  });

  const avgProductivityScore = opEmpSummary.count > 0
    ? Number((opEmpSummary.avgProductivity || 0).toFixed(1))
    : Number((empSummary.avgProductivity || 0).toFixed(1));

  const attTrendFormatted = attTrendAgg.map(d => ({
    date: d._id,
    label: String(d._id).slice(5),
    present: d.present || 0,
    late: d.late || 0,
    hoursWorked: Number((((d.totalMinutes || 0) * (d.present || 1)) / 60).toFixed(1))
  }));

  // Actually compute total minutes accurately if avgMinutes is present
  const attTrendClean = attTrendAgg.map(d => ({
    date: d._id,
    label: String(d._id).slice(5),
    present: d.present || 0,
    late: d.late || 0,
    hoursWorked: Number(((d.totalMinutes || 0) / 60).toFixed(1))
  }));

  return {
    scope: {
      role: scope.role,
      scopeType: scope.scopeType,
      department: scope.department || 'ALL'
    },
    workforce: {
      totalEmployees: empSummary.totalEmployees,
      activeEmployees: empSummary.activeEmployees,
      inactiveEmployees: empSummary.inactiveEmployees,
      breakEmployees: empSummary.breakEmployees,
      operationalStaffCount: opEmpSummary.count,
      avgProductivityScore
    },
    topPerformers: topPerformers.map(e => ({
      name: e.name,
      department: e.department,
      role: e.role,
      productivityScore: e.productivityScore || 0,
      tasksDone: e.tasksDone || 0,
      tasksAssigned: e.tasksAssigned || 0
    })),
    tasks: {
      ...taskSummary,
      operationalTotalTasks: opTotal,
      operationalCompletedTasks: opDoneDocs.length,
      operationalPendingTasks: opPending,
      operationalInProgressTasks: opInProgress,
      operationalSubmittedTasks: opSubmitted,
      operationalOverdueTasks: opOverdue,
      completionRatePct: opTotal > 0
        ? opCompletionRatePct
        : (taskSummary.totalTasks > 0 ? Number(((taskSummary.completedTasks / taskSummary.totalTasks) * 100).toFixed(1)) : 0),
      avgCompletionHours,
      onTimeDeliveryPct,
      recentTasks: opTaskDocs.slice(0, 8).map(t => ({
        title: t.title,
        assignee: t.assignedTo?.name || 'Unassigned',
        project: t.project || 'General',
        status: t.status,
        priority: t.priority,
        plannedHours: t.plannedHours || 0
      }))
    },
    attendance: {
      todayPresent: todayAttCount,
      todayLate: todayLateCount,
      last30DaysRecords: att30Count,
      recent7DayTrend: attTrendClean.length ? attTrendClean : attTrendFormatted
    },
    leaves: leaveMap,
    permissions: permMap,
    projects,
    documents: {
      totalDocuments: docCount,
      restrictedDocuments: restrictedDocCount,
      pendingAccessRequests: pendingDocReqCount
    },
    departments
  };
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates an executive SVG report image (data URI) from verified reportCard metrics.
 */
function generateReportSvg({ title, subtitle, scopeLabel, kpis, chart }) {
  const width = 1080;
  const height = 560;
  const items = (chart?.data || []).slice(0, 8);
  const series = chart?.series?.[0] || { key: 'value', label: 'Value', color: '#6366f1' };
  const maxVal = Math.max(1, ...items.map(d => Number(d[series.key]) || 0));

  const kpiSvg = (kpis || []).slice(0, 4).map((k, idx) => {
    const x = 40 + idx * 255;
    return `
      <g transform="translate(${x}, 104)">
        <rect width="238" height="92" rx="12" fill="#1e293b" stroke="rgba(148,163,184,0.22)" />
        <rect width="238" height="4" rx="2" fill="${escapeXml(k.color || '#6366f1')}" />
        <text x="16" y="28" fill="#94a3b8" font-family="Inter, Arial, sans-serif" font-size="11" font-weight="700">${escapeXml(String(k.label || '').toUpperCase())}</text>
        <text x="16" y="60" fill="#f8fafc" font-family="Inter, Arial, sans-serif" font-size="26" font-weight="800">${escapeXml(k.value)}</text>
        <text x="16" y="80" fill="#cbd5e1" font-family="Inter, Arial, sans-serif" font-size="11">${escapeXml(k.sub || '')}</text>
      </g>
    `;
  }).join('');

  const barAreaX = 40;
  const barAreaY = 250;
  const barAreaW = 1000;
  const barAreaH = 220;
  const colW = items.length > 0 ? Math.floor(barAreaW / items.length) : 120;
  const barW = Math.min(64, Math.max(24, colW - 28));

  const barsSvg = items.map((d, idx) => {
    const val = Number(d[series.key]) || 0;
    const h = Math.max(6, Math.round((val / maxVal) * (barAreaH - 46)));
    const x = barAreaX + idx * colW + Math.floor((colW - barW) / 2);
    const y = barAreaY + barAreaH - 30 - h;
    const rawLabel = String(d[chart.xKey] || '');
    const shortLabel = rawLabel.length > 14 ? rawLabel.slice(0, 13) + '…' : rawLabel;
    return `
      <g>
        <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="7" fill="url(#barGrad)" />
        <text x="${x + barW / 2}" y="${y - 8}" text-anchor="middle" fill="#e2e8f0" font-family="Inter, Arial, sans-serif" font-size="12" font-weight="700">${escapeXml(val)}</text>
        <text x="${x + barW / 2}" y="${barAreaY + barAreaH - 10}" text-anchor="middle" fill="#94a3b8" font-family="Inter, Arial, sans-serif" font-size="11">${escapeXml(shortLabel)}</text>
      </g>
    `;
  }).join('');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1120"/>
      <stop offset="60%" stop-color="#111827"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
    <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${escapeXml(series.color || '#6366f1')}"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.75"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" rx="18" fill="url(#bgGrad)"/>
  <circle cx="990" cy="40" r="160" fill="#6366f1" fill-opacity="0.16"/>
  <text x="40" y="46" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="800">${escapeXml(title)}</text>
  <text x="40" y="70" fill="#94a3b8" font-family="Inter, Arial, sans-serif" font-size="13">${escapeXml(subtitle)}</text>
  <rect x="780" y="28" width="260" height="30" rx="15" fill="rgba(99,102,241,0.2)" stroke="rgba(129,140,248,0.4)"/>
  <text x="910" y="47" text-anchor="middle" fill="#c7d2fe" font-family="Inter, Arial, sans-serif" font-size="11" font-weight="700">${escapeXml(scopeLabel)}</text>
  ${kpiSvg}
  <rect x="32" y="218" width="1016" height="296" rx="14" fill="rgba(15,23,42,0.72)" stroke="rgba(148,163,184,0.18)"/>
  <text x="52" y="244" fill="#e2e8f0" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700">${escapeXml(chart?.title || 'Live Workforce Chart')}</text>
  <line x1="52" y1="${barAreaY + barAreaH - 30}" x2="1028" y2="${barAreaY + barAreaH - 30}" stroke="rgba(148,163,184,0.22)"/>
  ${barsSvg}
  <text x="40" y="538" fill="#64748b" font-family="Inter, Arial, sans-serif" font-size="11">SWMI AI Workforce Intelligence · Verified MongoDB Report · ${escapeXml(new Date().toLocaleString())}</text>
</svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

/**
 * Builds structured KPIs, interactive chart config, table, and SVG report image tailored to the query.
 */
function buildReportArtifacts(query, intents, metrics) {
  const scopeLabel = metrics.scope.scopeType === 'self'
    ? 'Personal Scope'
    : metrics.scope.scopeType === 'department'
      ? `Dept: ${metrics.scope.department}`
      : 'Org-Wide Admin Scope';

  const kpis = [
    {
      label: 'Avg Productivity',
      value: `${metrics.workforce.avgProductivityScore}/100`,
      sub: `${metrics.workforce.operationalStaffCount || metrics.workforce.activeEmployees} core staff`,
      color: '#10b981'
    },
    {
      label: 'Task Completion',
      value: `${metrics.tasks.completionRatePct}%`,
      sub: `${metrics.tasks.operationalCompletedTasks || metrics.tasks.completedTasks} of ${metrics.tasks.operationalTotalTasks || metrics.tasks.totalTasks} live tasks`,
      color: '#6366f1'
    },
    {
      label: 'Completion Timing',
      value: `${metrics.tasks.avgCompletionHours}h`,
      sub: `${metrics.tasks.onTimeDeliveryPct}% on-time delivery`,
      color: '#0ea5e9'
    },
    {
      label: 'Attendance & Leaves',
      value: `${metrics.attendance.todayPresent} Present`,
      sub: `${metrics.leaves.Pending} leaves · ${metrics.permissions.Pending} perms pending`,
      color: '#f59e0b'
    }
  ];

  let title = 'Executive Workforce Intelligence Report';
  let subtitle = 'Real-time jobs, productivity, attendance, and governance telemetry';
  let chart = null;
  let table = null;

  if (intents.includes('attendance') || intents.includes('trends')) {
    title = 'Attendance & Work Hours Trend Report';
    subtitle = `${metrics.attendance.todayPresent} checked in today · ${metrics.attendance.last30DaysRecords} records in past 30 days`;
    chart = {
      type: 'area',
      title: '7-Day Attendance & Working Hours',
      xKey: 'label',
      series: [
        { key: 'present', label: 'Present', color: '#10b981' },
        { key: 'late', label: 'Late', color: '#f59e0b' }
      ],
      data: metrics.attendance.recent7DayTrend
    };
    table = {
      title: '7-Day Daily Attendance Breakdown',
      columns: ['Date', 'Present', 'Late', 'Hours Worked'],
      rows: metrics.attendance.recent7DayTrend.map(d => [d.date, d.present, d.late, `${d.hoursWorked}h`])
    };
  } else if (intents.includes('leave') || intents.includes('permissions')) {
    title = 'Leave & Short Permission Governance Report';
    subtitle = `${metrics.leaves.Pending} pending leaves · ${metrics.permissions.Pending} pending permissions`;
    chart = {
      type: 'bar',
      title: 'Leaves vs Short Permissions by Status',
      xKey: 'status',
      series: [
        { key: 'leaves', label: 'Leaves', color: '#7c3aed' },
        { key: 'permissions', label: 'Permissions', color: '#0ea5e9' }
      ],
      data: ['Approved', 'Pending', 'Rejected'].map(st => ({
        status: st,
        leaves: metrics.leaves[st] || 0,
        permissions: metrics.permissions[st] || 0
      }))
    };
    table = {
      title: 'Leave & Permission Summary',
      columns: ['Status', 'Leave Requests', 'Short Permissions', 'Total'],
      rows: ['Approved', 'Pending', 'Rejected'].map(st => [
        st,
        metrics.leaves[st] || 0,
        metrics.permissions[st] || 0,
        (metrics.leaves[st] || 0) + (metrics.permissions[st] || 0)
      ])
    };
  } else if (intents.includes('projects')) {
    title = 'Project Delivery & Progress Report';
    subtitle = `${metrics.projects.length} tracked department project(s)`;
    chart = {
      type: 'bar',
      title: 'Project Completion (%)',
      xKey: 'name',
      series: [
        { key: 'progressPercent', label: 'Completion %', color: '#6366f1' }
      ],
      data: metrics.projects
    };
    table = {
      title: 'Active Projects Breakdown',
      columns: ['Project', 'Department', 'Status', 'Completed / Total', 'Progress'],
      rows: metrics.projects.map(p => [p.name, p.department, p.status, `${p.completedTasks}/${p.totalTasks}`, `${p.progressPercent}%`])
    };
  } else if (intents.includes('department') && metrics.departments.length > 0) {
    title = 'Department Productivity & Workload Comparison';
    subtitle = 'Live productivity and completion performance across departments';
    chart = {
      type: 'bar',
      title: 'Average Productivity by Department',
      xKey: 'department',
      series: [
        { key: 'avgProductivity', label: 'Avg Productivity', color: '#10b981' },
        { key: 'completionRatePct', label: 'Completion %', color: '#6366f1' }
      ],
      data: metrics.departments.slice(0, 6)
    };
    table = {
      title: 'Department Performance Table',
      columns: ['Department', 'Headcount', 'Avg Productivity', 'Tasks Done', 'Completion %'],
      rows: metrics.departments.slice(0, 6).map(d => [d.department, d.headcount, `${d.avgProductivity}/100`, d.tasksDone, `${d.completionRatePct}%`])
    };
  } else if (intents.includes('productivity') && metrics.topPerformers.length > 0) {
    title = 'Workforce Productivity & Top Performers Report';
    subtitle = `Average productivity ${metrics.workforce.avgProductivityScore}/100 · Avg task turnaround ${metrics.tasks.avgCompletionHours}h`;
    chart = {
      type: 'bar',
      title: 'Productivity Score by Team Member',
      xKey: 'name',
      series: [
        { key: 'productivityScore', label: 'Productivity Score', color: '#10b981' },
        { key: 'tasksDone', label: 'Tasks Done', color: '#6366f1' }
      ],
      data: metrics.topPerformers.slice(0, 8)
    };
    table = {
      title: 'Top Contributors',
      columns: ['Name', 'Department', 'Role', 'Productivity', 'Tasks Done'],
      rows: metrics.topPerformers.slice(0, 8).map(e => [e.name, e.department, e.role, `${e.productivityScore}/100`, `${e.tasksDone}/${e.tasksAssigned}`])
    };
  } else {
    title = intents.includes('tasks') ? 'Job & Task Completion Timing Report' : 'Executive Workforce & Dashboard Report';
    subtitle = `${metrics.tasks.operationalCompletedTasks} of ${metrics.tasks.operationalTotalTasks} live tasks completed · Avg turnaround ${metrics.tasks.avgCompletionHours}h`;
    chart = {
      type: 'bar',
      title: 'Operational Task Pipeline Distribution',
      xKey: 'stage',
      series: [
        { key: 'count', label: 'Tasks', color: '#6366f1' }
      ],
      data: [
        { stage: 'Completed', count: metrics.tasks.operationalCompletedTasks },
        { stage: 'Pending Review', count: metrics.tasks.operationalSubmittedTasks },
        { stage: 'In Progress', count: metrics.tasks.operationalInProgressTasks },
        { stage: 'Assigned', count: metrics.tasks.operationalPendingTasks },
        { stage: 'Overdue', count: metrics.tasks.operationalOverdueTasks }
      ]
    };
    table = {
      title: 'Recent Operational Tasks & Jobs',
      columns: ['Task / Job', 'Assignee', 'Project', 'Status', 'Planned Hours'],
      rows: metrics.tasks.recentTasks.map(t => [t.title, t.assignee, t.project, t.status, `${t.plannedHours}h`])
    };
  }

  const imageDataUri = generateReportSvg({ title, subtitle, scopeLabel, kpis, chart });
  const recommendedView = intents.includes('visual') ? 'image' : 'smart';

  return {
    title,
    subtitle,
    scopeLabel,
    kpis,
    chart,
    table,
    imageDataUri,
    recommendedView
  };
}

/**
 * Deterministic, grounded natural-language synthesizer using only verified MongoDB metrics.
 */
function synthesizeGroundedResponse(query, intents, metrics, authNotice = null) {
  const lines = [];
  const scopeLabel = metrics.scope.scopeType === 'self'
    ? 'your personal workforce records'
    : metrics.scope.scopeType === 'department'
      ? `the ${metrics.scope.department} department`
      : 'the entire organization';

  if (authNotice) {
    lines.push(`**Authorization Notice:** ${authNotice}`);
  }

  lines.push(`**Authorized Scope:** ${scopeLabel}`);

  const includeAll = intents.includes('overview') || intents.includes('visual');

  if (includeAll || intents.includes('productivity')) {
    if (metrics.workforce.totalEmployees === 0) {
      lines.push('- **Workforce:** No employee records available in this scope.');
    } else {
      lines.push(
        `- **Workforce & Avg Productivity:** ${metrics.workforce.totalEmployees.toLocaleString()} total profile(s) ` +
        `(${metrics.workforce.activeEmployees.toLocaleString()} active), core staff average productivity **${metrics.workforce.avgProductivityScore}/100**.`
      );
      if (metrics.topPerformers.length > 0 && metrics.scope.scopeType !== 'self') {
        const topList = metrics.topPerformers
          .slice(0, 4)
          .map(p => `${p.name} (${p.productivityScore}/100)`)
          .join(', ');
        lines.push(`- **Top Performers:** ${topList}.`);
      }
    }
  }

  if (includeAll || intents.includes('tasks') || intents.includes('workload')) {
    if (metrics.tasks.operationalTotalTasks === 0 && metrics.tasks.totalTasks === 0) {
      lines.push('- **Tasks & Jobs:** No task records found in this scope.');
    } else {
      lines.push(
        `- **Jobs & Task Completion:** **${metrics.tasks.operationalCompletedTasks}** of **${metrics.tasks.operationalTotalTasks}** live tasks completed (**${metrics.tasks.completionRatePct}%**), ` +
        `${metrics.tasks.operationalSubmittedTasks} awaiting review, ${metrics.tasks.operationalInProgressTasks} in-progress, ` +
        `${metrics.tasks.operationalPendingTasks} assigned, and ${metrics.tasks.operationalOverdueTasks} overdue.`
      );
      lines.push(
        `- **Completion Timing:** Average turnaround time **${metrics.tasks.avgCompletionHours} hours** with **${metrics.tasks.onTimeDeliveryPct}%** on-time delivery.`
      );
    }
  }

  if (includeAll || intents.includes('attendance') || intents.includes('trends')) {
    if (metrics.attendance.todayPresent === 0 && metrics.attendance.recent7DayTrend.length === 0) {
      lines.push('- **Attendance:** No attendance check-in records are currently available for today or the last 7 days.');
    } else {
      lines.push(
        `- **Attendance Telemetry:** **${metrics.attendance.todayPresent}** check-in(s) today (${metrics.attendance.todayLate} late), ` +
        `with **${metrics.attendance.last30DaysRecords}** attendance records logged over the past 30 days.`
      );
    }
  }

  if (includeAll || intents.includes('leave') || intents.includes('permissions')) {
    lines.push(
      `- **Leave & Permission Queue:** Leaves — **${metrics.leaves.Approved}** approved, **${metrics.leaves.Pending}** pending, ${metrics.leaves.Rejected} rejected. ` +
      `Short Permissions — **${metrics.permissions.Approved}** approved, **${metrics.permissions.Pending}** pending, ${metrics.permissions.Rejected} rejected.`
    );
  }

  if ((includeAll || intents.includes('projects')) && metrics.projects.length > 0) {
    const projSummary = metrics.projects
      .slice(0, 4)
      .map(p => `${p.name} (${p.progressPercent}%)`)
      .join(', ');
    lines.push(`- **Active Projects:** ${projSummary}.`);
  }

  if (includeAll || intents.includes('documents')) {
    lines.push(
      `- **Work Documents Governance:** **${metrics.documents.totalDocuments}** document(s) in scope (${metrics.documents.restrictedDocuments} private/request-required), ` +
      `**${metrics.documents.pendingAccessRequests}** pending access request(s).`
    );
  }

  if ((intents.includes('department') || includeAll) && metrics.departments.length > 0) {
    const topDepts = metrics.departments
      .slice(0, 4)
      .map(d => `${d.department} (${d.headcount} staff, ${d.avgProductivity}/100 avg, ${d.completionRatePct}% tasks)`)
      .join('; ');
    lines.push(`- **Department Summary:** ${topDepts}.`);
  }

  return lines.join('\n');
}

/**
 * Main AI Analytics Assistant entry point.
 */
async function analyzeWorkforceQuery({ req, query, department = null, requireExternalProvider = false, outputFormat = 'auto' }) {
  const injectionError = detectPromptInjection(query);
  if (injectionError) {
    await logAuditEvent(req, {
      action: 'AI_PROMPT_INJECTION_BLOCKED',
      targetModel: 'Employee',
      targetId: req.user._id,
      status: 'warning',
      description: `Blocked unsafe AI query from ${req.user.email}: ${injectionError}`
    });
    const err = new Error(injectionError);
    err.statusCode = 400;
    throw err;
  }

  const scope = buildAuthorizedScope(req.user, department);
  const providerInfo = getProviderStatus();

  if (requireExternalProvider && !providerInfo.externalConfigured) {
    const err = new Error('External AI provider credentials are not configured. Grounded local mode is available.');
    err.statusCode = 503;
    throw err;
  }

  // Detect if a Manager mentions an external department in natural language
  let authNotice = null;
  if (scope.role === 'manager' && scope.department) {
    const allDepts = await Employee.distinct('department');
    const qLower = query.toLowerCase();
    const mentionedExternal = allDepts.find(
      d => d && d.toLowerCase() !== scope.department.toLowerCase() && qLower.includes(d.toLowerCase())
    );
    if (mentionedExternal) {
      authNotice = `Cross-department access to "${mentionedExternal}" is restricted. Showing only authorized data for your department (${scope.department}).`;
    }
  }

  const intents = classifyIntent(query);
  const metrics = await fetchAuthorizedMetrics(scope);
  const reportCard = buildReportArtifacts(query, intents, metrics);
  if (outputFormat && outputFormat !== 'auto') {
    reportCard.recommendedView = outputFormat;
  }

  let responseText = null;
  let usedProvider = 'grounded-local';

  const aiTimeoutMs = Math.max(1000, Number(process.env.AI_TIMEOUT_MS) || 10000);

  if (providerInfo.provider === 'anthropic' && providerInfo.externalConfigured) {
    try {
      const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
      const msg = await Promise.race([
        client.messages.create({
          model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
          max_tokens: 700,
          system:
            'You are the SWMI Workforce Analytics Assistant. Answer concisely using ONLY the verified JSON data provided. ' +
            'Never invent numbers, employees, or departments. If data is 0 or empty, state that it is unavailable. ' +
            'Respect the authorized scope strictly.',
          messages: [
            {
              role: 'user',
              content: `Authorized Scope Data:\n${JSON.stringify(metrics)}\n\n${authNotice ? `Note: ${authNotice}\n` : ''}User Question: ${query}`
            }
          ]
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Anthropic request timed out.')), aiTimeoutMs))
      ]);
      responseText = msg?.content?.[0]?.text || null;
      if (responseText) usedProvider = 'anthropic';
    } catch (err) {
      console.warn('Anthropic provider fallback to grounded-local:', err.message);
      if (requireExternalProvider) {
        const e = new Error('External AI provider request failed or timed out.');
        e.statusCode = 502;
        throw e;
      }
    }
  } else if (providerInfo.provider === 'openai' && providerInfo.externalConfigured) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), aiTimeoutMs);
    try {
      const oaiRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          max_tokens: 700,
          messages: [
            {
              role: 'system',
              content:
                'You are the SWMI Workforce Analytics Assistant. Answer concisely using ONLY the verified JSON data provided. ' +
                'Never fabricate metrics or records.'
            },
            {
              role: 'user',
              content: `Authorized Scope Data:\n${JSON.stringify(metrics)}\n\nQuestion: ${query}`
            }
          ]
        })
      });
      if (oaiRes.ok) {
        const data = await oaiRes.json();
        responseText = data?.choices?.[0]?.message?.content || null;
        if (responseText) usedProvider = 'openai';
      } else if (requireExternalProvider) {
        const e = new Error(`External AI provider returned HTTP ${oaiRes.status}.`);
        e.statusCode = 502;
        throw e;
      }
    } catch (err) {
      console.warn('OpenAI provider fallback to grounded-local:', err.name === 'AbortError' ? 'timeout' : err.message);
      if (requireExternalProvider) {
        const e = new Error('External AI provider request failed or timed out.');
        e.statusCode = err.statusCode || 502;
        throw e;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  if (!responseText) {
    responseText = synthesizeGroundedResponse(query, intents, metrics, authNotice);
    usedProvider = 'grounded-local';
  }

  await logAuditEvent(req, {
    action: 'AI_ANALYTICS_QUERY',
    targetModel: 'Employee',
    targetId: req.user._id,
    description: `AI analytics query (${intents.join(', ')}) executed under scope ${scope.scopeType}:${scope.department || 'ALL'} via ${usedProvider}`
  });

  return {
    success: true,
    response: responseText,
    provider: usedProvider,
    externalConfigured: providerInfo.externalConfigured,
    intents,
    authorizationNotice: authNotice,
    data: metrics,
    reportCard
  };
}

module.exports = {
  analyzeWorkforceQuery,
  detectPromptInjection,
  buildAuthorizedScope,
  fetchAuthorizedMetrics,
  getProviderStatus
};
