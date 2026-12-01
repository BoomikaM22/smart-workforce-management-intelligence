const crypto = require('crypto');
const Employee = require('../models/Employee');
const EmployeeActivityEvent = require('../models/EmployeeActivityEvent');
const EmployeeActivitySession = require('../models/EmployeeActivitySession');
const ManagerActivityAlert = require('../models/ManagerActivityAlert');
const EmailDeliveryLog = require('../models/EmailDeliveryLog');
const { isAdmin, isManager } = require('../middleware/auth');
const managerAlertService = require('./managerAlertService');

function resolveMonitoringDepartmentScope(user, requestedDepartment = null) {
  if (isAdmin(user)) {
    return requestedDepartment ? String(requestedDepartment).trim() : null;
  }
  if (isManager(user)) {
    if (requestedDepartment && String(requestedDepartment).trim() !== user.department) {
      const err = new Error(`Forbidden: Managers cannot access monitoring data outside ${user.department}.`);
      err.statusCode = 403;
      throw err;
    }
    return user.department;
  }
  const err = new Error('Forbidden: Manager or Administrator access required.');
  err.statusCode = 403;
  throw err;
}

async function recordActivityEvent({ req = null, user, payload, smtpConfig = null, allowReservedLocal = false }) {
  const {
    eventId,
    sessionId,
    eventType,
    visibilityState = 'unknown',
    windowFocused = true,
    clientTimestamp = null,
    tabCount = 1,
    metadata = {}
  } = payload;

  const serverTimestamp = new Date();
  const safeEventId = eventId || `EVT-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  // Replay / duplicate event protection
  const dup = await EmployeeActivityEvent.findOne({ eventId: safeEventId }).select('_id').lean();
  if (dup) {
    return { duplicate: true, eventId: safeEventId };
  }

  let session = await EmployeeActivitySession.findOne({ sessionId });
  if (!session) {
    session = new EmployeeActivitySession({
      sessionId,
      employee: user._id,
      employeeIdCode: user.employeeIdCode || user.externalId || null,
      employeeName: user.name,
      department: user.department || 'General',
      status: 'active',
      visibilityState,
      windowFocused,
      tabCount: Math.max(1, Number(tabCount) || 1),
      startedAt: serverTimestamp,
      lastHeartbeatAt: serverTimestamp,
      lastVisibilityChangeAt: serverTimestamp
    });
  }

  // Ensure session ownership (prevent IDOR session hijacking)
  if (String(session.employee) !== String(user._id)) {
    const err = new Error('Forbidden: Session belongs to another employee.');
    err.statusCode = 403;
    throw err;
  }

  let awayDurationSeconds = 0;
  let returnTimestamp = null;
  const config = await managerAlertService.getEffectiveConfig(user.department);

  if (eventType === 'visibility_hidden') {
    session.visibilityState = 'hidden';
    session.status = 'away';
    session.lastVisibilityChangeAt = serverTimestamp;
    if (!session.awayStartedAt) {
      session.awayStartedAt = serverTimestamp;
    }
    session.tabSwitchCount += 1;
  } else if (eventType === 'visibility_visible') {
    session.visibilityState = 'visible';
    session.status = 'active';
    session.lastVisibilityChangeAt = serverTimestamp;
    returnTimestamp = serverTimestamp;
    if (session.awayStartedAt) {
      awayDurationSeconds = Math.max(0, Math.round((serverTimestamp.getTime() - new Date(session.awayStartedAt).getTime()) / 1000));
      session.totalAwaySeconds += awayDurationSeconds;
      session.awayStartedAt = null;
    }
  } else if (eventType === 'window_blur') {
    // Losing focus alone does NOT prove the employee stopped working (e.g., dual monitors / IDE)
    session.windowFocused = false;
    session.blurCount += 1;
    if (session.visibilityState === 'visible') {
      session.status = 'blurred';
    }
  } else if (eventType === 'window_focus') {
    session.windowFocused = true;
    if (session.visibilityState === 'visible') {
      session.status = 'active';
    }
  } else if (eventType === 'heartbeat') {
    session.lastHeartbeatAt = serverTimestamp;
    session.tabCount = Math.max(1, Number(tabCount) || session.tabCount || 1);
    if (session.status === 'timeout' || session.status === 'unknown') {
      session.status = session.visibilityState === 'hidden' ? 'away' : 'active';
    }
    if (session.status === 'away' && session.awayStartedAt) {
      awayDurationSeconds = Math.max(0, Math.round((serverTimestamp.getTime() - new Date(session.awayStartedAt).getTime()) / 1000));
    }
  } else if (eventType === 'page_exit') {
    session.status = 'closed';
    session.endedAt = serverTimestamp;
    session.endReason = 'best_effort_page_exit';
  } else if (eventType === 'network_offline') {
    session.status = 'unknown';
  } else if (eventType === 'network_online') {
    session.status = session.visibilityState === 'hidden' ? 'away' : 'active';
    session.lastHeartbeatAt = serverTimestamp;
  }

  await session.save();

  const eventDoc = await EmployeeActivityEvent.create({
    eventId: safeEventId,
    employee: user._id,
    employeeIdCode: user.employeeIdCode || user.externalId || null,
    department: user.department || 'General',
    sessionId,
    eventType,
    visibilityState: session.visibilityState,
    windowFocused: session.windowFocused,
    awayDurationSeconds,
    clientTimestamp: clientTimestamp ? new Date(clientTimestamp) : null,
    serverTimestamp,
    returnTimestamp,
    metadata
  });

  // Trigger automated Manager alert if inactivity threshold or repeated tab-switch threshold exceeded
  let alertResult = null;
  if (awayDurationSeconds >= (config.inactivityThresholdSeconds || 300)) {
    alertResult = await managerAlertService.triggerActivityAlert({
      req,
      employeeDoc: user,
      sessionId,
      alertType: 'inactivity_threshold',
      awayDurationSeconds,
      thresholdSeconds: config.inactivityThresholdSeconds || 300,
      severity: awayDurationSeconds >= (config.inactivityThresholdSeconds || 300) * 2 ? 'high' : 'medium',
      smtpConfig,
      allowReservedLocal
    });
  } else if (session.tabSwitchCount >= (config.repeatedEventThreshold || 5) && eventType === 'visibility_hidden') {
    alertResult = await managerAlertService.triggerActivityAlert({
      req,
      employeeDoc: user,
      sessionId,
      alertType: 'repeated_tab_switch',
      awayDurationSeconds: session.totalAwaySeconds,
      thresholdSeconds: config.inactivityThresholdSeconds || 300,
      severity: 'medium',
      smtpConfig,
      allowReservedLocal
    });
  }

  return { duplicate: false, event: eventDoc, session, alertResult };
}

async function checkHeartbeatTimeouts({ req = null, department = null, timeoutSecondsOverride = null, smtpConfig = null, allowReservedLocal = false } = {}) {
  const config = await managerAlertService.getEffectiveConfig(department);
  const timeoutSec = timeoutSecondsOverride || config.heartbeatTimeoutSeconds || 90;
  const cutoff = new Date(Date.now() - timeoutSec * 1000);

  const filter = {
    status: { $in: ['active', 'away', 'blurred'] },
    lastHeartbeatAt: { $lt: cutoff }
  };
  if (department) filter.department = department;

  const staleSessions = await EmployeeActivitySession.find(filter);
  const timedOut = [];

  for (const s of staleSessions) {
    // Missing heartbeat is recorded as 'timeout' (connection timeout / unknown), never confirmed browser closure
    s.status = 'timeout';
    s.timeoutCount += 1;
    s.endReason = 'heartbeat_timeout';
    await s.save();

    await EmployeeActivityEvent.create({
      eventId: `TMO-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      employee: s.employee,
      employeeIdCode: s.employeeIdCode,
      department: s.department,
      sessionId: s.sessionId,
      eventType: 'session_timeout',
      visibilityState: 'unknown',
      windowFocused: false,
      serverTimestamp: new Date(),
      metadata: { reason: 'heartbeat_timeout', timeoutSeconds: timeoutSec }
    });

    const empDoc = await Employee.findById(s.employee).lean();
    if (empDoc) {
      await managerAlertService.triggerActivityAlert({
        req,
        employeeDoc: empDoc,
        sessionId: s.sessionId,
        alertType: 'connection_timeout',
        awayDurationSeconds: timeoutSec,
        thresholdSeconds: timeoutSec,
        severity: 'high',
        smtpConfig,
        allowReservedLocal
      });
    }
    timedOut.push(s.sessionId);
  }

  return { checkedCutoff: cutoff, timedOutCount: timedOut.length, timedOutSessionIds: timedOut };
}

async function getMonitoringDashboard({ user, department = null }) {
  const deptScope = resolveMonitoringDepartmentScope(user, department);
  const scopeFilter = deptScope ? { department: deptScope } : {};

  const [
    activeSessions,
    awaySessions,
    timeoutSessions,
    blurredSessions,
    tabSwitchEvents,
    pendingAlerts,
    recentAlerts,
    emailDelivered,
    emailFailed,
    emailSimulated,
    recentEvents,
    recentEmailLogs,
    deptSummary
  ] = await Promise.all([
    EmployeeActivitySession.countDocuments({ ...scopeFilter, status: 'active' }),
    EmployeeActivitySession.countDocuments({ ...scopeFilter, status: 'away' }),
    EmployeeActivitySession.countDocuments({ ...scopeFilter, status: 'timeout' }),
    EmployeeActivitySession.countDocuments({ ...scopeFilter, status: 'blurred' }),
    EmployeeActivityEvent.countDocuments({ ...scopeFilter, eventType: { $in: ['visibility_hidden', 'visibility_visible'] } }),
    ManagerActivityAlert.countDocuments({ ...scopeFilter, status: 'PENDING' }),
    ManagerActivityAlert.find(scopeFilter).sort({ createdAt: -1 }).limit(20).lean(),
    EmailDeliveryLog.countDocuments({ ...scopeFilter, status: 'DELIVERED' }),
    EmailDeliveryLog.countDocuments({ ...scopeFilter, status: 'FAILED' }),
    EmailDeliveryLog.countDocuments({ ...scopeFilter, status: 'SIMULATED' }),
    EmployeeActivityEvent.find(scopeFilter)
      .populate('employee', 'name email employeeIdCode department')
      .sort({ serverTimestamp: -1 })
      .limit(30)
      .lean(),
    EmailDeliveryLog.find(scopeFilter).sort({ createdAt: -1 }).limit(20).lean(),
    EmployeeActivitySession.aggregate([
      { $match: scopeFilter },
      {
        $group: {
          _id: '$department',
          totalSessions: { $sum: 1 },
          activeCount: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
          awayCount: { $sum: { $cond: [{ $eq: ['$status', 'away'] }, 1, 0] } },
          timeoutCount: { $sum: { $cond: [{ $eq: ['$status', 'timeout'] }, 1, 0] } },
          totalTabSwitches: { $sum: '$tabSwitchCount' },
          totalAwaySeconds: { $sum: '$totalAwaySeconds' }
        }
      },
      { $sort: { _id: 1 } }
    ])
  ]);

  const config = await managerAlertService.getEffectiveConfig(deptScope || 'GLOBAL');

  return {
    scope: deptScope || 'Organization',
    counts: {
      activeSessions,
      awaySessions,
      blurredSessions,
      timeoutSessions,
      tabSwitchEvents,
      pendingAlerts,
      emailDelivered,
      emailFailed,
      emailSimulated
    },
    departmentSummary: deptSummary,
    recentAlerts,
    recentEvents,
    recentEmailLogs,
    config
  };
}

async function getEmployeeSelfActivity({ user }) {
  const [sessions, events, config] = await Promise.all([
    EmployeeActivitySession.find({ employee: user._id }).sort({ updatedAt: -1 }).limit(15).lean(),
    EmployeeActivityEvent.find({ employee: user._id }).sort({ serverTimestamp: -1 }).limit(40).lean(),
    managerAlertService.getEffectiveConfig(user.department)
  ]);

  return {
    employee: {
      _id: user._id,
      name: user.name,
      employeeIdCode: user.employeeIdCode || user.externalId || null,
      department: user.department,
      designation: user.designation || user.role
    },
    transparencyPolicy: {
      tracksBrowserVisibilityAndFocus: true,
      distinguishesFocusFromInactivity: true,
      heartbeatIntervalSeconds: config.heartbeatIntervalSeconds,
      inactivityThresholdSeconds: config.inactivityThresholdSeconds,
      retentionDays: config.retentionDays
    },
    sessions,
    events
  };
}

function sanitizeCsvCell(val) {
  let s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

async function exportActivityCSV({ user, department = null }) {
  const deptScope = resolveMonitoringDepartmentScope(user, department);
  const scopeFilter = deptScope ? { department: deptScope } : {};
  const sessions = await EmployeeActivitySession.find(scopeFilter).sort({ updatedAt: -1 }).limit(500).lean();

  const header = 'SessionID,EmployeeCode,EmployeeName,Department,Status,TabSwitches,BlurEvents,Timeouts,TotalAwaySeconds,LastHeartbeat\n';
  const rows = sessions.map((s) =>
    [
      sanitizeCsvCell(s.sessionId),
      sanitizeCsvCell(s.employeeIdCode || ''),
      sanitizeCsvCell(s.employeeName || ''),
      sanitizeCsvCell(s.department),
      sanitizeCsvCell(s.status),
      s.tabSwitchCount || 0,
      s.blurCount || 0,
      s.timeoutCount || 0,
      s.totalAwaySeconds || 0,
      sanitizeCsvCell(s.lastHeartbeatAt ? new Date(s.lastHeartbeatAt).toISOString() : '')
    ].join(',')
  );
  return header + rows.join('\n');
}

module.exports = {
  resolveMonitoringDepartmentScope,
  recordActivityEvent,
  checkHeartbeatTimeouts,
  getMonitoringDashboard,
  getEmployeeSelfActivity,
  exportActivityCSV
};
