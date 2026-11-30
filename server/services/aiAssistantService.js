const Employee = require('../models/Employee');
const Task = require('../models/Task');
const Attendance = require('../models/Attendance');
const Leave = require('../models/Leave');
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
  if (/productiv|perform|score|top|efficiency/.test(q)) intents.push('productivity');
  if (/attend|present|absent|late|check-?in|hours/.test(q)) intents.push('attendance');
  if (/leave|vacation|pto|sick|holiday|absence/.test(q)) intents.push('leave');
  if (/task|complet|overdue|pending|priority|backlog/.test(q)) intents.push('tasks');
  if (/depart|team|division|unit/.test(q)) intents.push('department');
  if (/workload|capacity|distribut|overload|balance/.test(q)) intents.push('workload');
  if (/trend|history|historical|week|7-day|month/.test(q)) intents.push('trends');
  if (intents.length === 0) intents.push('overview');
  return intents;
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
 */
async function fetchAuthorizedMetrics(scope) {
  const empMatch = {};
  const taskMatch = {};
  const attMatch = {};
  const leaveMatch = {};

  if (scope.scopeType === 'self') {
    empMatch._id = scope.employeeId;
    taskMatch.assignedTo = scope.employeeId;
    attMatch.employee = scope.employeeId;
    leaveMatch.employee = scope.employeeId;
  } else if (scope.scopeType === 'department' && scope.department) {
    empMatch.department = scope.department;
    const deptEmps = await Employee.find({ department: scope.department }).select('_id').lean();
    const deptEmpIds = deptEmps.map(e => e._id);
    taskMatch.$or = [{ department: scope.department }, { assignedTo: { $in: deptEmpIds } }];
    attMatch.employee = { $in: deptEmpIds };
    leaveMatch.employee = { $in: deptEmpIds };
  }

  const todayStr = new Date().toISOString().split('T')[0];
  const sevenDaysAgoStr = new Date(Date.now() - 6 * 86400000).toISOString().split('T')[0];

  const [
    empStatsAgg,
    topPerformers,
    taskStatsAgg,
    todayAttCount,
    todayLateCount,
    attTrendAgg,
    leaveStatsAgg,
    deptPerfAgg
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
          avgProductivity: { $avg: '$productivityScore' },
          totalTasksDone: { $sum: '$tasksDone' },
          totalTasksAssigned: { $sum: '$tasksAssigned' }
        }
      }
    ]),
    scope.scopeType === 'self'
      ? Employee.find(empMatch).select('name department role productivityScore tasksDone tasksAssigned status').lean()
      : Employee.find({ ...empMatch, status: { $nin: ['disabled', 'terminated'] } })
          .select('name department role productivityScore tasksDone tasksAssigned status')
          .sort({ productivityScore: -1 })
          .limit(5)
          .lean(),
    Task.aggregate([
      { $match: taskMatch },
      {
        $group: {
          _id: null,
          totalTasks: { $sum: 1 },
          completedTasks: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          pendingTasks: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
          inProgressTasks: { $sum: { $cond: [{ $eq: ['$status', 'in-progress'] }, 1, 0] } },
          overdueTasks: { $sum: { $cond: [{ $eq: ['$status', 'overdue'] }, 1, 0] } },
          highPriorityTasks: { $sum: { $cond: [{ $eq: ['$priority', 'high'] }, 1, 0] } }
        }
      }
    ]),
    Attendance.countDocuments({ ...attMatch, attendanceDate: todayStr }),
    Attendance.countDocuments({ ...attMatch, attendanceDate: todayStr, lateArrivalMinutes: { $gt: 0 } }),
    Attendance.aggregate([
      { $match: { ...attMatch, attendanceDate: { $gte: sevenDaysAgoStr } } },
      {
        $group: {
          _id: '$attendanceDate',
          present: { $sum: 1 },
          late: { $sum: { $cond: [{ $gt: ['$lateArrivalMinutes', 0] }, 1, 0] } },
          avgMinutes: { $avg: '$totalWorkingMinutes' }
        }
      },
      { $sort: { _id: 1 } }
    ]),
    Leave.aggregate([
      { $match: leaveMatch },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]),
    scope.scopeType === 'organization'
      ? Employee.aggregate([
          { $match: { status: { $nin: ['disabled', 'terminated'] } } },
          {
            $group: {
              _id: '$department',
              headcount: { $sum: 1 },
              activeCount: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
              avgProductivity: { $avg: '$productivityScore' },
              tasksDone: { $sum: '$tasksDone' }
            }
          },
          { $sort: { headcount: -1 } },
          { $limit: 10 }
        ])
      : Promise.resolve([])
  ]);

  const empSummary = empStatsAgg[0] || {
    totalEmployees: 0,
    activeEmployees: 0,
    inactiveEmployees: 0,
    breakEmployees: 0,
    avgProductivity: 0,
    totalTasksDone: 0,
    totalTasksAssigned: 0
  };

  const taskSummary = taskStatsAgg[0] || {
    totalTasks: 0,
    completedTasks: 0,
    pendingTasks: 0,
    inProgressTasks: 0,
    overdueTasks: 0,
    highPriorityTasks: 0
  };

  const leaveMap = { Pending: 0, Approved: 0, Rejected: 0, Cancelled: 0 };
  for (const row of leaveStatsAgg) {
    if (row._id) leaveMap[row._id] = row.count;
  }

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
      avgProductivityScore: Number((empSummary.avgProductivity || 0).toFixed(1))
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
      completionRatePct: taskSummary.totalTasks > 0
        ? Number(((taskSummary.completedTasks / taskSummary.totalTasks) * 100).toFixed(1))
        : 0
    },
    attendance: {
      todayPresent: todayAttCount,
      todayLate: todayLateCount,
      recent7DayTrend: attTrendAgg
    },
    leaves: leaveMap,
    departments: deptPerfAgg.map(d => ({
      department: d._id || 'Unassigned',
      headcount: d.headcount,
      activeCount: d.activeCount,
      avgProductivity: Number((d.avgProductivity || 0).toFixed(1)),
      tasksDone: d.tasksDone || 0
    }))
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

  if (intents.includes('overview') || intents.includes('productivity')) {
    if (metrics.workforce.totalEmployees === 0) {
      lines.push('- **Workforce:** No employee records available in this scope.');
    } else {
      lines.push(
        `- **Workforce & Productivity:** ${metrics.workforce.totalEmployees.toLocaleString()} employee(s) ` +
        `(${metrics.workforce.activeEmployees.toLocaleString()} active), average productivity score **${metrics.workforce.avgProductivityScore}/100**.`
      );
      if (metrics.topPerformers.length > 0 && metrics.scope.scopeType !== 'self') {
        const topList = metrics.topPerformers
          .slice(0, 3)
          .map(p => `${p.name} (${p.productivityScore}/100)`)
          .join(', ');
        lines.push(`- **Top Performers:** ${topList}.`);
      }
    }
  }

  if (intents.includes('overview') || intents.includes('tasks') || intents.includes('workload')) {
    if (metrics.tasks.totalTasks === 0) {
      lines.push('- **Tasks & Workload:** No task records found in this scope.');
    } else {
      lines.push(
        `- **Tasks & Workload:** ${metrics.tasks.totalTasks.toLocaleString()} total tasks — ` +
        `${metrics.tasks.completedTasks.toLocaleString()} completed (${metrics.tasks.completionRatePct}%), ` +
        `${metrics.tasks.pendingTasks.toLocaleString()} pending, ${metrics.tasks.inProgressTasks.toLocaleString()} in-progress, ` +
        `and ${metrics.tasks.overdueTasks.toLocaleString()} overdue.`
      );
    }
  }

  if (intents.includes('overview') || intents.includes('attendance') || intents.includes('trends')) {
    if (metrics.attendance.todayPresent === 0 && metrics.attendance.recent7DayTrend.length === 0) {
      lines.push('- **Attendance:** No attendance check-in records are currently available for today or the last 7 days.');
    } else {
      lines.push(
        `- **Attendance (Today):** ${metrics.attendance.todayPresent} check-in(s), ${metrics.attendance.todayLate} late arrival(s); ` +
        `${metrics.attendance.recent7DayTrend.length} day(s) of 7-day trend data recorded.`
      );
    }
  }

  if (intents.includes('overview') || intents.includes('leave')) {
    const totalLeaves = Object.values(metrics.leaves).reduce((a, b) => a + b, 0);
    if (totalLeaves === 0) {
      lines.push('- **Leave Analytics:** No leave applications recorded in this scope.');
    } else {
      lines.push(
        `- **Leave Analytics:** ${metrics.leaves.Approved} approved, ${metrics.leaves.Pending} pending, ${metrics.leaves.Rejected} rejected.`
      );
    }
  }

  if ((intents.includes('department') || intents.includes('overview')) && metrics.departments.length > 0) {
    const topDepts = metrics.departments
      .slice(0, 4)
      .map(d => `${d.department} (${d.headcount} staff, ${d.avgProductivity}/100 avg)`)
      .join('; ');
    lines.push(`- **Department Summary:** ${topDepts}.`);
  }

  return lines.join('\n');
}

/**
 * Main AI Analytics Assistant entry point.
 */
async function analyzeWorkforceQuery({ req, query, department = null, requireExternalProvider = false }) {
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

  let responseText = null;
  let usedProvider = 'grounded-local';

  const aiTimeoutMs = Math.max(1000, Number(process.env.AI_TIMEOUT_MS) || 10000);

  if (providerInfo.provider === 'anthropic' && providerInfo.externalConfigured) {
    try {
      const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
      const msg = await Promise.race([
        client.messages.create({
          model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
          max_tokens: 600,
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
          max_tokens: 600,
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
    data: metrics
  };
}

module.exports = {
  analyzeWorkforceQuery,
  detectPromptInjection,
  buildAuthorizedScope,
  fetchAuthorizedMetrics,
  getProviderStatus
};
