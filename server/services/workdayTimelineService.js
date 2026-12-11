const Attendance = require('../models/Attendance');
const AuditLog = require('../models/AuditLog');
const Task = require('../models/Task');
const Employee = require('../models/Employee');
const EmployeeActivitySession = require('../models/EmployeeActivitySession');
const EmployeeActivityEvent = require('../models/EmployeeActivityEvent');
const WorkDocument = require('../models/WorkDocument');
const DocumentAccessRequest = require('../models/DocumentAccessRequest');
const Leave = require('../models/Leave');
const PermissionRequest = require('../models/PermissionRequest');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatDateYMD(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function enumerateDates(startYmd, endYmd) {
  const dates = [];
  const [sy, sm, sd] = startYmd.split('-').map(Number);
  const [ey, em, ed] = endYmd.split('-').map(Number);
  let cur = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  let guard = 0;
  while (cur <= end && guard < 31) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return dates;
}

function parseDateWindow({ date, startDate, endDate, tzOffsetMinutes } = {}) {
  const today = formatDateYMD(new Date());
  const effectiveStart = startDate || date || today;
  const effectiveEnd = endDate || date || effectiveStart;

  if (!DATE_RE.test(effectiveStart) || !DATE_RE.test(effectiveEnd)) {
    const err = new Error('Invalid date format. Expected YYYY-MM-DD.');
    err.statusCode = 400;
    throw err;
  }
  if (effectiveStart > effectiveEnd) {
    const err = new Error('startDate must be on or before endDate.');
    err.statusCode = 400;
    throw err;
  }

  const offsetMin = Number.isFinite(Number(tzOffsetMinutes)) ? Math.max(-840, Math.min(840, Number(tzOffsetMinutes))) : 0;
  const [sy, sm, sd] = effectiveStart.split('-').map(Number);
  const [ey, em, ed] = effectiveEnd.split('-').map(Number);

  // Convert local day boundaries to UTC using browser getTimezoneOffset() convention
  const rangeStart = new Date(Date.UTC(sy, sm - 1, sd, 0, 0, 0, 0) + offsetMin * 60000);
  const rangeEnd = new Date(Date.UTC(ey, em - 1, ed, 23, 59, 59, 999) + offsetMin * 60000);
  const dateStrings = enumerateDates(effectiveStart, effectiveEnd);

  return { effectiveStart, effectiveEnd, rangeStart, rangeEnd, dateStrings };
}

function inWindow(dt, rangeStart, rangeEnd) {
  if (!dt) return false;
  const t = new Date(dt).getTime();
  return Number.isFinite(t) && t >= rangeStart.getTime() && t <= rangeEnd.getTime();
}

function pushEvent(eventMap, evt) {
  if (!evt || !evt.eventId || !evt.timestamp) return;
  if (!eventMap.has(evt.eventId)) {
    eventMap.set(evt.eventId, {
      ...evt,
      timestamp: new Date(evt.timestamp).toISOString()
    });
  }
}

async function buildEmployeeTimeline({
  employeeDoc,
  date = null,
  startDate = null,
  endDate = null,
  tzOffsetMinutes = 0,
  category = 'all',
  search = '',
  page = 1,
  limit = 100
}) {
  const { effectiveStart, effectiveEnd, rangeStart, rangeEnd, dateStrings } = parseDateWindow({
    date,
    startDate,
    endDate,
    tzOffsetMinutes
  });

  const empId = employeeDoc._id;
  const dateFilter = { $gte: rangeStart, $lte: rangeEnd };

  const [
    attendanceDocs,
    auditLogs,
    tasks,
    sessions,
    activityEvents,
    uploadedDocs,
    docRequests,
    leaves,
    permissionRequests
  ] = await Promise.all([
    Attendance.find({ employee: empId, attendanceDate: { $in: dateStrings } }).sort({ attendanceDate: 1 }).lean(),
    AuditLog.find({
      actor: empId,
      timestamp: dateFilter,
      action: {
        $in: [
          'AUTH_LOGIN',
          'AUTH_LOGOUT',
          'DOCUMENT_DOWNLOADED',
          'DOCUMENT_ACCESS_APPROVED',
          'DOCUMENT_ACCESS_REJECTED',
          'DOCUMENT_ACCESS_REVOKED'
        ]
      }
    }).sort({ timestamp: 1 }).limit(100).lean(),
    Task.find({
      assignedTo: empId,
      $or: [
        { createdAt: dateFilter },
        { updatedAt: dateFilter },
        { completedAt: dateFilter },
        { 'assignmentHistory.timestamp': dateFilter },
        { 'workSubmissions.submittedAt': dateFilter },
        { 'workSubmissions.reviewedAt': dateFilter }
      ]
    })
      .select('title description project status priority plannedHours mlPredictedHours createdAt updatedAt completedAt assignmentHistory workSubmissions')
      .limit(100)
      .lean(),
    EmployeeActivitySession.find({
      employee: empId,
      $or: [{ startedAt: dateFilter }, { endedAt: dateFilter }]
    }).sort({ startedAt: 1 }).limit(50).lean(),
    EmployeeActivityEvent.find({
      employee: empId,
      serverTimestamp: dateFilter
    }).sort({ serverTimestamp: 1 }).limit(250).lean(),
    WorkDocument.find({
      uploadedBy: empId,
      $or: [{ createdAt: dateFilter }, { 'versions.uploadedAt': dateFilter }]
    }).select('docId title department fileName mimeType sizeBytes visibility version versions createdAt').limit(50).lean(),
    DocumentAccessRequest.find({
      $and: [
        { $or: [{ requestedBy: empId }, { reviewedBy: empId }] },
        { $or: [{ createdAt: dateFilter }, { reviewedAt: dateFilter }] }
      ]
    })
      .populate('document', 'docId title visibility department')
      .limit(50)
      .lean(),
    Leave.find({
      employee: empId,
      $or: [
        { createdAt: dateFilter },
        { reviewedAt: dateFilter },
        { cancelledAt: dateFilter },
        { 'approvalHistory.timestamp': dateFilter }
      ]
    }).limit(50).lean(),
    PermissionRequest.find({
      employee: empId,
      $or: [
        { date: { $in: dateStrings } },
        { createdAt: dateFilter },
        { reviewedAt: dateFilter }
      ]
    }).limit(50).lean()
  ]);

  const eventMap = new Map();

  // A & B. Attendance & Breaks
  let totalBreakMinutes = 0;
  let breakCount = 0;
  let totalWorkingMinutes = 0;
  let firstCheckIn = null;
  let lastCheckOut = null;
  let latestAttendanceStatus = null;
  let lateArrivalMinutes = 0;

  for (const att of attendanceDocs) {
    latestAttendanceStatus = att.status;
    totalBreakMinutes += att.totalBreakMinutes || 0;
    totalWorkingMinutes += att.totalWorkingMinutes || 0;
    if (att.lateArrivalMinutes) lateArrivalMinutes = Math.max(lateArrivalMinutes, att.lateArrivalMinutes);

    if (att.checkInTime) {
      if (!firstCheckIn || new Date(att.checkInTime) < new Date(firstCheckIn)) firstCheckIn = att.checkInTime;
      pushEvent(eventMap, {
        eventId: `att-in-${att._id}`,
        category: 'attendance',
        eventType: 'attendance_check_in',
        title: att.lateArrivalMinutes > 0 ? 'Attendance Check-in (Late Arrival)' : 'Attendance Check-in',
        timestamp: att.checkInTime,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: att.lateArrivalMinutes > 0
          ? `Checked in (${att.lateArrivalMinutes} min after scheduled start) via ${att.source || 'web'}`
          : `Checked in via ${att.source || 'web'}`,
        status: att.status,
        entityRef: { kind: 'attendance', id: String(att._id), label: att.attendanceDate, route: '/attendance' },
        sourceModel: 'Attendance'
      });
    }

    for (const brk of (att.breaks || [])) {
      breakCount++;
      if (brk.breakStart) {
        pushEvent(eventMap, {
          eventId: `brk-start-${brk._id}`,
          category: 'breaks',
          eventType: 'break_started',
          title: 'Break Started',
          timestamp: brk.breakStart,
          durationMinutes: null,
          durationSeconds: null,
          durationSource: null,
          description: brk.reason || 'Standard Break',
          status: brk.breakEnd ? 'completed' : 'active',
          entityRef: { kind: 'attendance', id: String(att._id), label: brk.reason || 'Break', route: '/attendance' },
          sourceModel: 'Attendance'
        });
      }
      if (brk.breakEnd) {
        pushEvent(eventMap, {
          eventId: `brk-end-${brk._id}`,
          category: 'breaks',
          eventType: 'break_ended',
          title: 'Break Ended',
          timestamp: brk.breakEnd,
          durationMinutes: brk.durationMinutes ?? null,
          durationSeconds: null,
          durationSource: brk.durationMinutes != null ? 'calculated' : null,
          description: `Returned from break (${brk.reason || 'Standard Break'})`,
          status: 'completed',
          entityRef: { kind: 'attendance', id: String(att._id), label: `${brk.durationMinutes || 0}m break`, route: '/attendance' },
          sourceModel: 'Attendance'
        });
      }
    }

    if (att.checkOutTime) {
      if (!lastCheckOut || new Date(att.checkOutTime) > new Date(lastCheckOut)) lastCheckOut = att.checkOutTime;
      pushEvent(eventMap, {
        eventId: `att-out-${att._id}`,
        category: 'attendance',
        eventType: 'attendance_check_out',
        title: 'Attendance Check-out',
        timestamp: att.checkOutTime,
        durationMinutes: att.totalWorkingMinutes ?? null,
        durationSeconds: null,
        durationSource: att.totalWorkingMinutes != null ? 'calculated' : null,
        description: `Checked out (recorded work: ${att.totalWorkingMinutes || 0}m, break: ${att.totalBreakMinutes || 0}m)`,
        status: 'checked-out',
        entityRef: { kind: 'attendance', id: String(att._id), label: att.attendanceDate, route: '/attendance' },
        sourceModel: 'Attendance'
      });
    }

    if (att.correctionStatus && att.correctionStatus !== 'none' && att.correctionRequest?.requestedAt && inWindow(att.correctionRequest.requestedAt, rangeStart, rangeEnd)) {
      pushEvent(eventMap, {
        eventId: `att-corr-req-${att._id}`,
        category: 'attendance',
        eventType: 'attendance_correction_requested',
        title: 'Attendance Correction Requested',
        timestamp: att.correctionRequest.requestedAt,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: att.correctionRequest.reason || 'Requested attendance adjustment',
        status: att.correctionStatus,
        entityRef: { kind: 'attendance', id: String(att._id), label: att.attendanceDate, route: '/attendance' },
        sourceModel: 'Attendance'
      });
    }
    if (att.correctionRequest?.reviewedAt && inWindow(att.correctionRequest.reviewedAt, rangeStart, rangeEnd)) {
      pushEvent(eventMap, {
        eventId: `att-corr-rev-${att._id}`,
        category: 'attendance',
        eventType: 'attendance_correction_reviewed',
        title: `Attendance Correction ${att.correctionStatus}`,
        timestamp: att.correctionRequest.reviewedAt,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: att.correctionRequest.comments || `Correction ${att.correctionStatus}`,
        status: att.correctionStatus,
        entityRef: { kind: 'attendance', id: String(att._id), label: att.attendanceDate, route: '/attendance' },
        sourceModel: 'Attendance'
      });
    }
  }

  // Login / Logout & Document Audit Logs
  for (const log of auditLogs) {
    if (log.action === 'AUTH_LOGIN' || log.action === 'AUTH_LOGOUT') {
      pushEvent(eventMap, {
        eventId: `audit-${log._id}`,
        category: 'attendance',
        eventType: log.action === 'AUTH_LOGIN' ? 'login_session' : 'logout_session',
        title: log.action === 'AUTH_LOGIN' ? 'Login Session Started' : 'Session Logged Out',
        timestamp: log.timestamp,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: log.description || 'Authenticated session event',
        status: log.status || 'success',
        entityRef: { kind: 'auth', id: String(log._id), label: log.action, route: '/onboarding' },
        sourceModel: 'AuditLog'
      });
    } else if (log.action.startsWith('DOCUMENT_')) {
      const labelMap = {
        DOCUMENT_DOWNLOADED: 'Document Accessed / Downloaded',
        DOCUMENT_ACCESS_APPROVED: 'Document Access Approved',
        DOCUMENT_ACCESS_REJECTED: 'Document Access Rejected',
        DOCUMENT_ACCESS_REVOKED: 'Document Access Revoked'
      };
      pushEvent(eventMap, {
        eventId: `audit-doc-${log._id}`,
        category: 'documents',
        eventType: log.action.toLowerCase(),
        title: labelMap[log.action] || log.action,
        timestamp: log.timestamp,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: log.description || 'Recorded document governance event',
        status: log.status || 'success',
        entityRef: { kind: 'document', id: String(log.targetId || log._id), label: 'Work Document', route: '/documents' },
        sourceModel: 'AuditLog'
      });
    }
  }

  // C. Tasks
  let tasksCompletedCount = 0;
  let tasksTouchedCount = 0;

  for (const t of tasks) {
    let taskHasEventInWindow = false;

    for (const ah of (t.assignmentHistory || [])) {
      if (inWindow(ah.timestamp, rangeStart, rangeEnd)) {
        taskHasEventInWindow = true;
        pushEvent(eventMap, {
          eventId: `task-assign-${t._id}-${new Date(ah.timestamp).getTime()}`,
          category: 'tasks',
          eventType: 'task_assigned',
          title: `Task Assigned: ${t.title}`,
          timestamp: ah.timestamp,
          durationMinutes: null,
          durationSeconds: null,
          durationSource: null,
          description: `${t.project ? `Project: ${t.project} • ` : ''}Priority: ${t.priority}${ah.assignedByName ? ` • By ${ah.assignedByName}` : ''}`,
          status: t.status,
          entityRef: { kind: 'task', id: String(t._id), label: t.title, route: '/tasks' },
          sourceModel: 'Task'
        });
      }
    }

    if (inWindow(t.createdAt, rangeStart, rangeEnd)) {
      taskHasEventInWindow = true;
      pushEvent(eventMap, {
        eventId: `task-created-${t._id}`,
        category: 'tasks',
        eventType: 'task_started_or_created',
        title: `Task Created: ${t.title}`,
        timestamp: t.createdAt,
        durationMinutes: t.plannedHours != null ? Math.round(t.plannedHours * 60) : null,
        durationSeconds: null,
        durationSource: t.plannedHours != null ? 'recorded' : null,
        description: `${t.project ? `Project: ${t.project} • ` : ''}Planned: ${t.plannedHours != null ? `${t.plannedHours}h` : 'Unscheduled'}${t.mlPredictedHours != null ? ` • ML Est: ${t.mlPredictedHours}h` : ''}`,
        status: t.status,
        entityRef: { kind: 'task', id: String(t._id), label: t.title, route: '/tasks' },
        sourceModel: 'Task'
      });
    }

    for (const sub of (t.workSubmissions || [])) {
      if (inWindow(sub.submittedAt, rangeStart, rangeEnd)) {
        taskHasEventInWindow = true;
        pushEvent(eventMap, {
          eventId: `task-sub-${t._id}-${sub._id || new Date(sub.submittedAt).getTime()}`,
          category: 'tasks',
          eventType: 'task_submitted',
          title: `Task Work Submitted: ${t.title}`,
          timestamp: sub.submittedAt,
          durationMinutes: null,
          durationSeconds: null,
          durationSource: null,
          description: sub.summary || 'Submitted task work for review',
          status: sub.reviewStatus || 'pending_review',
          entityRef: { kind: 'task', id: String(t._id), label: t.title, route: '/tasks' },
          sourceModel: 'Task'
        });
      }
      if (inWindow(sub.reviewedAt, rangeStart, rangeEnd)) {
        taskHasEventInWindow = true;
        pushEvent(eventMap, {
          eventId: `task-rev-${t._id}-${sub._id || new Date(sub.reviewedAt).getTime()}`,
          category: 'tasks',
          eventType: 'task_reviewed',
          title: `Task Review (${sub.reviewStatus}): ${t.title}`,
          timestamp: sub.reviewedAt,
          durationMinutes: null,
          durationSeconds: null,
          durationSource: null,
          description: sub.reviewNotes || `Submission ${sub.reviewStatus}`,
          status: sub.reviewStatus,
          entityRef: { kind: 'task', id: String(t._id), label: t.title, route: '/tasks' },
          sourceModel: 'Task'
        });
      }
    }

    if (t.completedAt && inWindow(t.completedAt, rangeStart, rangeEnd)) {
      taskHasEventInWindow = true;
      tasksCompletedCount++;
      const actualMins = t.createdAt ? Math.max(0, Math.round((new Date(t.completedAt) - new Date(t.createdAt)) / 60000)) : null;
      pushEvent(eventMap, {
        eventId: `task-done-${t._id}`,
        category: 'tasks',
        eventType: 'task_completed',
        title: `Task Completed: ${t.title}`,
        timestamp: t.completedAt,
        durationMinutes: actualMins,
        durationSeconds: null,
        durationSource: actualMins != null ? 'calculated' : null,
        description: `${t.project ? `Project: ${t.project} • ` : ''}${t.plannedHours != null ? `Est: ${t.plannedHours}h` : 'Recorded completion'}`,
        status: 'completed',
        entityRef: { kind: 'task', id: String(t._id), label: t.title, route: '/tasks' },
        sourceModel: 'Task'
      });
    } else if (!taskHasEventInWindow && inWindow(t.updatedAt, rangeStart, rangeEnd)) {
      taskHasEventInWindow = true;
      pushEvent(eventMap, {
        eventId: `task-upd-${t._id}-${new Date(t.updatedAt).getTime()}`,
        category: 'tasks',
        eventType: 'task_status_changed',
        title: `Task Updated (${t.status}): ${t.title}`,
        timestamp: t.updatedAt,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: `${t.project ? `Project: ${t.project} • ` : ''}Priority: ${t.priority}`,
        status: t.status,
        entityRef: { kind: 'task', id: String(t._id), label: t.title, route: '/tasks' },
        sourceModel: 'Task'
      });
    }

    if (taskHasEventInWindow) tasksTouchedCount++;
  }

  // D. Browser Activity & Monitoring Sessions (Explicitly distinguishing visibility from inactivity)
  for (const s of sessions) {
    if (inWindow(s.startedAt, rangeStart, rangeEnd)) {
      pushEvent(eventMap, {
        eventId: `ses-start-${s._id}`,
        category: 'browser_activity',
        eventType: 'session_started',
        title: 'Work Session Tracking Started',
        timestamp: s.startedAt,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: `Browser monitoring session opened (status: ${s.status})`,
        status: s.status,
        entityRef: { kind: 'activity', id: s.sessionId, label: s.sessionId, route: '/my-activity' },
        sourceModel: 'EmployeeActivitySession'
      });
    }
    if (s.endedAt && inWindow(s.endedAt, rangeStart, rangeEnd)) {
      const sesSecs = s.startedAt ? Math.max(0, Math.round((new Date(s.endedAt) - new Date(s.startedAt)) / 1000)) : null;
      pushEvent(eventMap, {
        eventId: `ses-end-${s._id}`,
        category: 'browser_activity',
        eventType: s.status === 'timeout' ? 'session_timeout' : 'session_ended',
        title: s.status === 'timeout' ? 'Monitoring Heartbeat Timeout' : 'Browser Session Closed',
        timestamp: s.endedAt,
        durationMinutes: sesSecs != null ? Math.round(sesSecs / 60) : null,
        durationSeconds: sesSecs,
        durationSource: sesSecs != null ? 'calculated' : null,
        description: s.endReason ? `Reason: ${s.endReason}` : 'Session ended',
        status: s.status,
        entityRef: { kind: 'activity', id: s.sessionId, label: s.sessionId, route: '/my-activity' },
        sourceModel: 'EmployeeActivitySession'
      });
    }
  }

  for (const ev of activityEvents) {
    const labelMap = {
      visibility_hidden: 'Browser Tab Hidden',
      visibility_visible: 'Browser Tab Visible',
      window_blur: 'Browser Window Unfocused',
      window_focus: 'Browser Window Focused',
      session_timeout: 'Heartbeat Timeout Recorded',
      page_exit: 'Browser Page Exit',
      network_offline: 'Network Offline',
      network_online: 'Network Online',
      session_reconciled: 'Session Reconciled'
    };
    if (!labelMap[ev.eventType]) continue; // Skip raw noisy heartbeats in chronological feed

    const descMap = {
      visibility_hidden: 'Browser tab moved to background (visibility event — does not imply inactivity)',
      visibility_visible: ev.awayDurationSeconds > 0
        ? `Returned to SWMI tab after ${ev.awayDurationSeconds}s tab-hidden window`
        : 'Browser tab returned to foreground',
      window_blur: 'Application window lost focus (focus event only)',
      window_focus: 'Application window regained focus',
      session_timeout: 'No monitoring heartbeat received within timeout threshold',
      page_exit: 'Best-effort browser unload recorded'
    };

    pushEvent(eventMap, {
      eventId: `act-evt-${ev._id}`,
      category: 'browser_activity',
      eventType: ev.eventType,
      title: labelMap[ev.eventType],
      timestamp: ev.serverTimestamp,
      durationMinutes: ev.awayDurationSeconds ? Math.round((ev.awayDurationSeconds / 60) * 10) / 10 : null,
      durationSeconds: ev.awayDurationSeconds || null,
      durationSource: ev.awayDurationSeconds > 0 ? 'recorded' : null,
      description: descMap[ev.eventType] || `Browser monitoring event: ${ev.eventType}`,
      status: ev.visibilityState || 'recorded',
      entityRef: { kind: 'activity', id: ev.sessionId, label: ev.eventType, route: '/my-activity' },
      sourceModel: 'EmployeeActivityEvent'
    });
  }

  // E. Documents (Metadata & access governance only; never expose storagePath or file content)
  for (const doc of uploadedDocs) {
    if (inWindow(doc.createdAt, rangeStart, rangeEnd)) {
      pushEvent(eventMap, {
        eventId: `doc-up-${doc._id}`,
        category: 'documents',
        eventType: 'document_uploaded',
        title: `Document Uploaded: ${doc.title}`,
        timestamp: doc.createdAt,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: `${doc.fileName} • Visibility: ${doc.visibility} • v1`,
        status: doc.visibility,
        entityRef: { kind: 'document', id: doc.docId, label: doc.title, route: '/documents' },
        sourceModel: 'WorkDocument'
      });
    }
    for (const v of (doc.versions || [])) {
      if (v.version > 1 && inWindow(v.uploadedAt, rangeStart, rangeEnd)) {
        pushEvent(eventMap, {
          eventId: `doc-ver-${doc._id}-v${v.version}`,
          category: 'documents',
          eventType: 'document_version_uploaded',
          title: `Document Updated (v${v.version}): ${doc.title}`,
          timestamp: v.uploadedAt,
          durationMinutes: null,
          durationSeconds: null,
          durationSource: null,
          description: `Uploaded ${v.fileName}`,
          status: `v${v.version}`,
          entityRef: { kind: 'document', id: doc.docId, label: doc.title, route: '/documents' },
          sourceModel: 'WorkDocument'
        });
      }
    }
  }

  for (const reqDoc of docRequests) {
    const docTitle = reqDoc.document?.title || 'Restricted Document';
    const docId = reqDoc.document?.docId || String(reqDoc._id);
    if (String(reqDoc.requestedBy) === String(empId) && inWindow(reqDoc.createdAt, rangeStart, rangeEnd)) {
      pushEvent(eventMap, {
        eventId: `doc-req-${reqDoc._id}`,
        category: 'documents',
        eventType: 'document_access_requested',
        title: `Document Access Requested: ${docTitle}`,
        timestamp: reqDoc.createdAt,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: reqDoc.reason || 'Requested document access permission',
        status: reqDoc.status,
        entityRef: { kind: 'document', id: docId, label: docTitle, route: '/documents/access-requests' },
        sourceModel: 'DocumentAccessRequest'
      });
    }
    if (reqDoc.reviewedAt && inWindow(reqDoc.reviewedAt, rangeStart, rangeEnd)) {
      pushEvent(eventMap, {
        eventId: `doc-req-rev-${reqDoc._id}`,
        category: 'documents',
        eventType: `document_access_${String(reqDoc.status).toLowerCase()}`,
        title: `Document Access ${reqDoc.status}: ${docTitle}`,
        timestamp: reqDoc.reviewedAt,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: reqDoc.reviewNotes || `Access request ${reqDoc.status}`,
        status: reqDoc.status,
        entityRef: { kind: 'document', id: docId, label: docTitle, route: '/documents' },
        sourceModel: 'DocumentAccessRequest'
      });
    }
  }

  // F. Leave & Permissions
  for (const lv of leaves) {
    if (inWindow(lv.createdAt, rangeStart, rangeEnd)) {
      pushEvent(eventMap, {
        eventId: `leave-req-${lv._id}`,
        category: 'leave',
        eventType: 'leave_submitted',
        title: `Leave Request Submitted: ${lv.leaveType}`,
        timestamp: lv.createdAt,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: 'recorded',
        description: `${lv.days} day(s) • ${lv.reason}`,
        status: lv.status,
        entityRef: { kind: 'leave', id: String(lv._id), label: `${lv.leaveType} (${lv.days}d)`, route: '/leave' },
        sourceModel: 'Leave'
      });
    }
    for (const hist of (lv.approvalHistory || [])) {
      if (inWindow(hist.timestamp, rangeStart, rangeEnd)) {
        pushEvent(eventMap, {
          eventId: `leave-hist-${lv._id}-${hist._id || new Date(hist.timestamp).getTime()}`,
          category: 'leave',
          eventType: `leave_${String(hist.action).toLowerCase()}`,
          title: `Leave ${hist.action}: ${lv.leaveType}`,
          timestamp: hist.timestamp,
          durationMinutes: null,
          durationSeconds: null,
          durationSource: null,
          description: hist.comments || `${hist.level} (${hist.approverName || 'Reviewer'})`,
          status: hist.action,
          entityRef: { kind: 'leave', id: String(lv._id), label: lv.leaveType, route: '/leave' },
          sourceModel: 'Leave'
        });
      }
    }
    if (lv.reviewedAt && !(lv.approvalHistory || []).length && inWindow(lv.reviewedAt, rangeStart, rangeEnd)) {
      pushEvent(eventMap, {
        eventId: `leave-rev-${lv._id}`,
        category: 'leave',
        eventType: `leave_${String(lv.status).toLowerCase()}`,
        title: `Leave ${lv.status}: ${lv.leaveType}`,
        timestamp: lv.reviewedAt,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: lv.comments || (lv.reviewedBy ? `Reviewed by ${lv.reviewedBy}` : 'Leave decision recorded'),
        status: lv.status,
        entityRef: { kind: 'leave', id: String(lv._id), label: lv.leaveType, route: '/leave' },
        sourceModel: 'Leave'
      });
    }
      if (lv.cancelledAt && inWindow(lv.cancelledAt, rangeStart, rangeEnd)) {
      pushEvent(eventMap, {
        eventId: `leave-cancel-${lv._id}`,
        category: 'leave',
        eventType: 'leave_cancelled',
        title: `Leave Request Cancelled: ${lv.leaveType}`,
        timestamp: lv.cancelledAt,
        durationMinutes: null,
        durationSeconds: null,
        durationSource: null,
        description: lv.cancellationReason || 'Cancelled by employee',
        status: 'Cancelled',
        entityRef: { kind: 'leave', id: String(lv._id), label: lv.leaveType, route: '/leave' },
        sourceModel: 'Leave'
      });
    }
  }

  for (const perm of (permissionRequests || [])) {
    if (inWindow(perm.createdAt, rangeStart, rangeEnd)) {
      pushEvent(eventMap, {
        eventId: `perm-req-${perm._id}`,
        category: 'leave',
        eventType: 'permission_submitted',
        title: `Permission Request Submitted (${perm.startTime}–${perm.endTime})`,
        timestamp: perm.createdAt,
        durationMinutes: perm.durationMinutes,
        durationSeconds: null,
        durationSource: 'recorded',
        description: `${String(perm.permissionType || 'personal').replace(/_/g, ' ')} • ${perm.reason}`,
        status: perm.status,
        entityRef: { kind: 'permission', id: String(perm._id), label: `${perm.startTime}-${perm.endTime}`, route: '/leave' },
        sourceModel: 'PermissionRequest'
      });
    }
    if (perm.reviewedAt && inWindow(perm.reviewedAt, rangeStart, rangeEnd)) {
      pushEvent(eventMap, {
        eventId: `perm-rev-${perm._id}`,
        category: 'leave',
        eventType: `permission_${String(perm.status).toLowerCase()}`,
        title: `Permission Request ${perm.status} (${perm.startTime}–${perm.endTime})`,
        timestamp: perm.reviewedAt,
        durationMinutes: perm.durationMinutes,
        durationSeconds: null,
        durationSource: null,
        description: perm.decisionComments || (perm.reviewedByName ? `Reviewed by ${perm.reviewedByName}` : 'Decision recorded'),
        status: perm.status,
        entityRef: { kind: 'permission', id: String(perm._id), label: perm.status, route: '/leave' },
        sourceModel: 'PermissionRequest'
      });
    }
  }

  // Sort strictly chronologically
  const allEvents = Array.from(eventMap.values()).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  const categoryCounts = {
    all: allEvents.length,
    attendance: 0,
    breaks: 0,
    tasks: 0,
    browser_activity: 0,
    documents: 0,
    leave: 0
  };
  for (const e of allEvents) {
    if (Object.prototype.hasOwnProperty.call(categoryCounts, e.category)) {
      categoryCounts[e.category]++;
    }
  }

  // Apply category + search filters
  let filtered = allEvents;
  if (category && category !== 'all') {
    filtered = filtered.filter((e) => e.category === category);
  }
  const q = String(search || '').trim().toLowerCase();
  if (q) {
    filtered = filtered.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        (e.description && e.description.toLowerCase().includes(q)) ||
        (e.entityRef?.label && e.entityRef.label.toLowerCase().includes(q))
    );
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const pageSize = Math.min(200, Math.max(1, parseInt(limit, 10) || 100));
  const totalEvents = filtered.length;
  const paginatedEvents = filtered.slice((pageNum - 1) * pageSize, pageNum * pageSize);

  return {
    employee: {
      id: employeeDoc._id,
      employeeIdCode: employeeDoc.employeeIdCode || null,
      name: employeeDoc.name,
      email: employeeDoc.email,
      role: employeeDoc.role,
      department: employeeDoc.department
    },
    dateRange: {
      startDate: effectiveStart,
      endDate: effectiveEnd,
      rangeStartUtc: rangeStart.toISOString(),
      rangeEndUtc: rangeEnd.toISOString()
    },
    summary: {
      checkInTime: firstCheckIn ? new Date(firstCheckIn).toISOString() : null,
      checkOutTime: lastCheckOut ? new Date(lastCheckOut).toISOString() : null,
      attendanceStatus: latestAttendanceStatus || (attendanceDocs.length === 0 ? 'No attendance record' : 'present'),
      lateArrivalMinutes,
      tasksCompleted: tasksCompletedCount,
      tasksActiveInRange: tasksTouchedCount,
      breakDurationMinutes: totalBreakMinutes,
      breakCount,
      recordedWorkDurationMinutes: totalWorkingMinutes,
      hasActivityData: sessions.length > 0 || activityEvents.length > 0,
      browserSessionCount: sessions.length
    },
    categoryCounts,
    pagination: {
      page: pageNum,
      limit: pageSize,
      totalEvents,
      totalPages: Math.max(1, Math.ceil(totalEvents / pageSize))
    },
    events: paginatedEvents
  };
}

async function getDepartmentOverview({
  department = null,
  isAdmin = false,
  date = null,
  tzOffsetMinutes = 0,
  search = '',
  attendanceStatus = 'all',
  page = 1,
  limit = 25
}) {
  const { effectiveStart, rangeStart, rangeEnd } = parseDateWindow({ date, tzOffsetMinutes });
  const dateFilter = { $gte: rangeStart, $lte: rangeEnd };

  const empFilter = { status: { $nin: ['disabled', 'terminated'] } };
  if (department && department !== 'all') {
    empFilter.department = department;
  } else if (!isAdmin) {
    const err = new Error('Department scope is required for non-admin overview.');
    err.statusCode = 403;
    throw err;
  }

  const q = String(search || '').trim();
  if (q) {
    const safeRe = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    empFilter.$or = [{ name: safeRe }, { email: safeRe }, { employeeIdCode: safeRe }];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));

  // Prioritize named/activated accounts first while preserving pagination across all records
  const [totalEmployees, employees, availableDepartments] = await Promise.all([
    Employee.countDocuments(empFilter),
    Employee.find(empFilter)
      .select('name email role department employeeIdCode status lastSeen')
      .sort({ employeeIdCode: -1, name: 1 })
      .skip((pageNum - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    isAdmin
      ? Promise.resolve(['Engineering', 'Sales', 'Design', 'Management'])
      : Promise.resolve([department])
  ]);

  const empIds = employees.map((e) => e._id);
  if (empIds.length === 0) {
    return {
      date: effectiveStart,
      department: department || 'Organization',
      availableDepartments,
      summary: { totalInScope: 0, checkedInCount: 0, onBreakOrAwayCount: 0, activityAvailableCount: 0 },
      pagination: { page: pageNum, limit: pageSize, totalEmployees: 0, totalPages: 1 },
      employees: []
    };
  }

  const [attendances, taskAgg, sessionAgg] = await Promise.all([
    Attendance.find({ employee: { $in: empIds }, attendanceDate: effectiveStart }).lean(),
    Task.aggregate([
      {
        $match: {
          assignedTo: { $in: empIds },
          $or: [{ createdAt: dateFilter }, { updatedAt: dateFilter }, { completedAt: dateFilter }]
        }
      },
      {
        $group: {
          _id: '$assignedTo',
          tasksTouched: { $sum: 1 },
          tasksCompleted: {
            $sum: {
              $cond: [
                { $and: [{ $ne: ['$completedAt', null] }, { $gte: ['$completedAt', rangeStart] }, { $lte: ['$completedAt', rangeEnd] }] },
                1,
                0
              ]
            }
          }
        }
      }
    ]),
    EmployeeActivitySession.aggregate([
      {
        $match: {
          employee: { $in: empIds },
          $or: [{ startedAt: dateFilter }, { lastHeartbeatAt: dateFilter }]
        }
      },
      {
        $group: {
          _id: '$employee',
          sessionCount: { $sum: 1 },
          tabSwitches: { $sum: '$tabSwitchCount' }
        }
      }
    ])
  ]);

  const attMap = Object.fromEntries(attendances.map((a) => [String(a.employee), a]));
  const taskMap = Object.fromEntries(taskAgg.map((t) => [String(t._id), t]));
  const sesMap = Object.fromEntries(sessionAgg.map((s) => [String(s._id), s]));

  let rows = employees.map((emp) => {
    const idStr = String(emp._id);
    const att = attMap[idStr];
    const tInfo = taskMap[idStr];
    const sInfo = sesMap[idStr];
    return {
      employeeId: emp._id,
      employeeIdCode: emp.employeeIdCode || null,
      name: emp.name,
      email: emp.email,
      role: emp.role,
      department: emp.department,
      attendanceStatus: att?.status || 'no_record',
      checkInTime: att?.checkInTime ? new Date(att.checkInTime).toISOString() : null,
      checkOutTime: att?.checkOutTime ? new Date(att.checkOutTime).toISOString() : null,
      totalWorkingMinutes: att?.totalWorkingMinutes ?? 0,
      totalBreakMinutes: att?.totalBreakMinutes ?? 0,
      tasksTouched: tInfo?.tasksTouched ?? 0,
      tasksCompleted: tInfo?.tasksCompleted ?? 0,
      hasActivityData: Boolean(sInfo && sInfo.sessionCount > 0),
      sessionCount: sInfo?.sessionCount ?? 0
    };
  });

  if (attendanceStatus && attendanceStatus !== 'all') {
    rows = rows.filter((r) => r.attendanceStatus === attendanceStatus);
  }

  return {
    date: effectiveStart,
    department: department || 'Organization',
    availableDepartments,
    summary: {
      totalInScope: totalEmployees,
      checkedInCount: rows.filter((r) => r.checkInTime !== null).length,
      checkedOutCount: rows.filter((r) => r.checkOutTime !== null).length,
      activityAvailableCount: rows.filter((r) => r.hasActivityData).length
    },
    pagination: {
      page: pageNum,
      limit: pageSize,
      totalEmployees,
      totalPages: Math.max(1, Math.ceil(totalEmployees / pageSize))
    },
    employees: rows
  };
}

module.exports = {
  parseDateWindow,
  buildEmployeeTimeline,
  getDepartmentOverview
};
