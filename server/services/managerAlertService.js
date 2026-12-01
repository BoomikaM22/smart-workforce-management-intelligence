const crypto = require('crypto');
const nodemailer = require('nodemailer');
const Employee = require('../models/Employee');
const MonitoringConfiguration = require('../models/MonitoringConfiguration');
const ManagerActivityAlert = require('../models/ManagerActivityAlert');
const EmailDeliveryLog = require('../models/EmailDeliveryLog');
const NotificationLog = require('../models/NotificationLog');
const redisStore = require('./redisStore');
const { logAuditEvent } = require('../utils/auditLogger');
const { isAdmin, isManager } = require('../middleware/auth');

function sanitizeSmtpError(err) {
  let msg = err?.message || 'SMTP delivery error';
  for (const secret of [process.env.SMTP_PASS, process.env.EMAIL_PASS]) {
    if (secret) msg = msg.replace(new RegExp(secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '[REDACTED]');
  }
  return msg;
}

function createTransporter(customConfig = null) {
  if (customConfig && customConfig.host) {
    return nodemailer.createTransport({
      host: customConfig.host,
      port: Number(customConfig.port) || 587,
      secure: Boolean(customConfig.secure),
      auth: customConfig.user ? { user: customConfig.user, pass: customConfig.pass || '' } : undefined,
      tls: { rejectUnauthorized: false }
    });
  }
  if (process.env.SMTP_HOST) {
    const port = parseInt(process.env.SMTP_PORT, 10) || 587;
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined,
      tls: { rejectUnauthorized: process.env.NODE_ENV === 'production' }
    });
  }
  if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    return nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
    });
  }
  return null;
}

async function getEffectiveConfig(department) {
  const deptCfg = department ? await MonitoringConfiguration.findOne({ department }).lean() : null;
  if (deptCfg) return deptCfg;
  const globalCfg = await MonitoringConfiguration.findOne({ department: 'GLOBAL' }).lean();
  if (globalCfg) return globalCfg;
  return {
    department: department || 'GLOBAL',
    inactivityThresholdSeconds: 300,
    heartbeatIntervalSeconds: 30,
    heartbeatTimeoutSeconds: 90,
    alertCooldownMinutes: 15,
    repeatedEventThreshold: 5,
    adminEscalationAfterMinutes: 30,
    retentionDays: 90,
    emailAlertsEnabled: true,
    adminEscalationEmails: []
  };
}

function buildEmailTemplate({ templateName, employeeName, employeeIdCode, department, alertType, awayDurationSeconds, thresholdSeconds, alertId }) {
  const awayMins = Math.round((awayDurationSeconds || 0) / 60 * 10) / 10;
  const threshMins = Math.round((thresholdSeconds || 300) / 60 * 10) / 10;

  if (templateName === 'admin_escalation') {
    return {
      subject: `[SWMI ESCALATION] Unresolved ${alertType} in ${department} (${employeeName})`,
      text: `Admin Escalation (${alertId}): Employee ${employeeName} (${employeeIdCode || 'N/A'}) in ${department} triggered ${alertType} (away ${awayMins} min vs threshold ${threshMins} min).`,
      html: `<h3>SWMI Admin Escalation Alert</h3><p><strong>Alert ID:</strong> ${alertId}</p><p><strong>Employee:</strong> ${employeeName} (${employeeIdCode || 'N/A'})</p><p><strong>Department:</strong> ${department}</p><p><strong>Type:</strong> ${alertType} (${awayMins} min away vs ${threshMins} min threshold)</p>`
    };
  }

  if (templateName === 'daily_summary') {
    return {
      subject: `[SWMI Daily Summary] Activity & Alert Report — ${department}`,
      text: `SWMI Daily Activity Summary for ${department}: Check the Activity Monitoring Dashboard for full session timelines and alert statuses.`,
      html: `<h3>SWMI Daily Activity Summary — ${department}</h3><p>Please review the Activity Monitoring Dashboard for session counts, away durations, and open alerts.</p>`
    };
  }

  return {
    subject: `[SWMI Alert] ${department}: ${employeeName} (${alertType})`,
    text: `Manager Alert (${alertId}): Employee ${employeeName} (${employeeIdCode || 'N/A'}) in ${department} recorded ${alertType}. Observed away duration: ${awayDurationSeconds}s (threshold ${thresholdSeconds}s).`,
    html: `<h3>SWMI Employee Activity Alert</h3><p><strong>Alert ID:</strong> ${alertId}</p><p><strong>Employee:</strong> ${employeeName} (${employeeIdCode || 'N/A'})</p><p><strong>Department:</strong> ${department}</p><p><strong>Alert Type:</strong> ${alertType}</p><p><strong>Away Duration:</strong> ${awayDurationSeconds}s (Threshold: ${thresholdSeconds}s)</p>`
  };
}

async function resolveManagerAndAdminRecipients(employeeDoc, department, config) {
  const managerRecipients = [];
  if (employeeDoc?.reportingManager) {
    const repMgr = await Employee.findById(employeeDoc.reportingManager).select('email name role department').lean();
    if (repMgr?.email) managerRecipients.push(repMgr.email);
  }
  if (managerRecipients.length === 0 && department) {
    const deptMgrs = await Employee.find({
      department,
      role: { $in: ['manager', 'Manager', 'Department Manager'] },
      status: { $nin: ['disabled', 'terminated'] }
    }).select('email').lean();
    for (const m of deptMgrs) {
      if (m.email) managerRecipients.push(m.email);
    }
  }

  let adminEmails = Array.isArray(config?.adminEscalationEmails) ? [...config.adminEscalationEmails] : [];
  if (adminEmails.length === 0) {
    const admins = await Employee.find({
      $or: [{ isAdmin: true }, { role: { $in: ['admin', 'Admin', 'System Administrator'] } }],
      status: { $nin: ['disabled', 'terminated'] }
    }).select('email').limit(3).lean();
    adminEmails = admins.map((a) => a.email).filter(Boolean);
  }

  return {
    managerRecipients: Array.from(new Set(managerRecipients)),
    adminRecipients: Array.from(new Set(adminEmails))
  };
}

async function sendAndLogEmail({
  alertDoc = null,
  recipientEmail,
  recipientRole = 'manager',
  department,
  templateName,
  subject,
  text,
  html,
  maxAttempts = 2,
  smtpConfig = null,
  allowReservedLocal = false
}) {
  const deliveryId = `EML-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  if (!recipientEmail || (!allowReservedLocal && (recipientEmail.endsWith('.invalid') || recipientEmail.endsWith('.anonymous')))) {
    return EmailDeliveryLog.create({
      deliveryId,
      alertRef: alertDoc ? alertDoc._id : null,
      recipientEmail: recipientEmail || 'missing@invalid',
      recipientRole,
      department,
      subject,
      templateName,
      status: 'SKIPPED_UNVERIFIED',
      attemptCount: 0,
      maxAttempts,
      errorMessage: 'Recipient address unverified or missing.'
    });
  }

  const transport = createTransporter(smtpConfig);
  if (!transport) {
    return EmailDeliveryLog.create({
      deliveryId,
      alertRef: alertDoc ? alertDoc._id : null,
      recipientEmail,
      recipientRole,
      department,
      subject,
      templateName,
      status: 'SIMULATED',
      attemptCount: 1,
      maxAttempts,
      messageId: `sim_${deliveryId}`,
      providerResponse: 'No SMTP_HOST configured; recorded as SIMULATED.',
      lastAttemptAt: new Date()
    });
  }

  const fromAddr = process.env.SMTP_FROM || process.env.SMTP_USER || 'alerts@swmi.local';
  let attempt = 0;
  let lastError = null;

  while (attempt < maxAttempts) {
    attempt++;
    try {
      const info = await transport.sendMail({
        from: fromAddr,
        to: recipientEmail,
        subject,
        text,
        html
      });
      return EmailDeliveryLog.create({
        deliveryId,
        alertRef: alertDoc ? alertDoc._id : null,
        recipientEmail,
        recipientRole,
        department,
        subject,
        templateName,
        status: 'DELIVERED',
        attemptCount: attempt,
        maxAttempts,
        messageId: info.messageId || null,
        providerResponse: info.response || '250 OK',
        lastAttemptAt: new Date(),
        deliveredAt: new Date()
      });
    } catch (err) {
      lastError = sanitizeSmtpError(err);
    }
  }

  return EmailDeliveryLog.create({
    deliveryId,
    alertRef: alertDoc ? alertDoc._id : null,
    recipientEmail,
    recipientRole,
    department,
    subject,
    templateName,
    status: 'FAILED',
    attemptCount: attempt,
    maxAttempts,
    errorMessage: lastError || 'SMTP delivery failed after retries',
    lastAttemptAt: new Date()
  });
}

async function triggerActivityAlert({
  req = null,
  employeeDoc,
  sessionId,
  alertType,
  awayDurationSeconds = 0,
  thresholdSeconds = 300,
  severity = 'medium',
  smtpConfig = null,
  allowReservedLocal = false
}) {
  const department = employeeDoc.department || 'General';
  const config = await getEffectiveConfig(department);
  const cooldownMs = Math.max(1, config.alertCooldownMinutes || 15) * 60 * 1000;
  const cooldownKey = `swmi:alert:${employeeDoc._id}:${alertType}`;

  // Duplicate suppression via distributed Redis / fallback lock + DB check
  let lockAcquired = true;
  try {
    lockAcquired = await redisStore.acquireCooldownLock(cooldownKey, cooldownMs);
  } catch {
    lockAcquired = true; // Graceful fallback to MongoDB cooldown check below
  }
  if (!lockAcquired) {
    return { suppressed: true, reason: 'Cooldown active (distributed lock)' };
  }

  const recentDup = await ManagerActivityAlert.findOne({
    employee: employeeDoc._id,
    alertType,
    createdAt: { $gte: new Date(Date.now() - cooldownMs) }
  }).lean();
  if (recentDup) {
    return { suppressed: true, reason: 'Duplicate alert within cooldown window' };
  }

  const { managerRecipients, adminRecipients } = await resolveManagerAndAdminRecipients(employeeDoc, department, config);
  const primaryManagerEmail = managerRecipients[0] || adminRecipients[0] || null;

  const shouldEscalate =
    severity === 'critical' ||
    awayDurationSeconds >= (config.adminEscalationAfterMinutes || 30) * 60;

  const alertId = `ALT-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const alert = await ManagerActivityAlert.create({
    alertId,
    employee: employeeDoc._id,
    employeeName: employeeDoc.name,
    employeeIdCode: employeeDoc.employeeIdCode || employeeDoc.externalId || null,
    department,
    sessionId,
    alertType,
    severity: shouldEscalate ? 'critical' : severity,
    status: 'PENDING',
    awayDurationSeconds,
    thresholdSeconds,
    managerRecipientEmail: primaryManagerEmail,
    escalatedToAdmin: shouldEscalate,
    cooldownKey
  });

  // Persist into existing NotificationLog for unified in-app notifications
  if (primaryManagerEmail) {
    try {
      await NotificationLog.create({
        employee: employeeDoc._id,
        employeeName: employeeDoc.name,
        employeeEmail: employeeDoc.email,
        department,
        recipient: primaryManagerEmail,
        notificationType: shouldEscalate ? 'admin_alert' : 'threshold_warning',
        threshold: Math.max(1, Math.round(thresholdSeconds / 60)),
        status: 'sent'
      });
    } catch {
      // Non-fatal
    }
  }

  const emailLogs = [];
  if (config.emailAlertsEnabled !== false) {
    if (primaryManagerEmail) {
      const tpl = buildEmailTemplate({
        templateName: 'inactivity_alert',
        employeeName: employeeDoc.name,
        employeeIdCode: employeeDoc.employeeIdCode,
        department,
        alertType,
        awayDurationSeconds,
        thresholdSeconds,
        alertId
      });
      emailLogs.push(await sendAndLogEmail({
        alertDoc: alert,
        recipientEmail: primaryManagerEmail,
        recipientRole: 'manager',
        department,
        templateName: 'inactivity_alert',
        ...tpl,
        smtpConfig,
        allowReservedLocal
      }));
    }

    if (shouldEscalate && adminRecipients.length > 0) {
      const escTpl = buildEmailTemplate({
        templateName: 'admin_escalation',
        employeeName: employeeDoc.name,
        employeeIdCode: employeeDoc.employeeIdCode,
        department,
        alertType,
        awayDurationSeconds,
        thresholdSeconds,
        alertId
      });
      emailLogs.push(await sendAndLogEmail({
        alertDoc: alert,
        recipientEmail: adminRecipients[0],
        recipientRole: 'admin',
        department,
        templateName: 'admin_escalation',
        ...escTpl,
        smtpConfig,
        allowReservedLocal
      }));
    }
  }

  if (req?.io) {
    req.io.to('admin_room').to(`dept_${department}`).emit('activity_alert_created', {
      alertId: alert.alertId,
      employeeName: alert.employeeName,
      department,
      alertType,
      severity: alert.severity
    });
  }

  return { suppressed: false, alert, emailLogs };
}

async function acknowledgeAlert({ req, user, alertId }) {
  const alert = await ManagerActivityAlert.findOne({ alertId });
  if (!alert) {
    const err = new Error('Alert not found.');
    err.statusCode = 404;
    throw err;
  }
  if (!isAdmin(user) && (!isManager(user) || user.department !== alert.department)) {
    const err = new Error('Forbidden: Cannot acknowledge alerts outside your department.');
    err.statusCode = 403;
    throw err;
  }
  alert.status = 'ACKNOWLEDGED';
  alert.acknowledgedBy = user._id;
  alert.acknowledgedAt = new Date();
  await alert.save();

  await logAuditEvent(req, {
    actor: user,
    action: 'ACTIVITY_ALERT_ACKNOWLEDGED',
    targetModel: 'ManagerActivityAlert',
    targetId: alert._id,
    description: `Alert ${alert.alertId} acknowledged by ${user.name}`
  });

  if (req?.io) {
    req.io.to('admin_room').to(`dept_${alert.department}`).emit('activity_alert_acknowledged', { alertId: alert.alertId });
  }
  return alert;
}

async function resolveAlert({ req, user, alertId, notes = '' }) {
  const alert = await ManagerActivityAlert.findOne({ alertId });
  if (!alert) {
    const err = new Error('Alert not found.');
    err.statusCode = 404;
    throw err;
  }
  if (!isAdmin(user) && (!isManager(user) || user.department !== alert.department)) {
    const err = new Error('Forbidden: Cannot resolve alerts outside your department.');
    err.statusCode = 403;
    throw err;
  }
  alert.status = 'RESOLVED';
  alert.resolvedBy = user._id;
  alert.resolvedAt = new Date();
  alert.resolutionNotes = String(notes || 'Resolved').substring(0, 500);
  await alert.save();

  await logAuditEvent(req, {
    actor: user,
    action: 'ACTIVITY_ALERT_RESOLVED',
    targetModel: 'ManagerActivityAlert',
    targetId: alert._id,
    description: `Alert ${alert.alertId} resolved by ${user.name}`
  });

  if (req?.io) {
    req.io.to('admin_room').to(`dept_${alert.department}`).emit('activity_alert_resolved', { alertId: alert.alertId });
  }
  return alert;
}

async function upsertMonitoringConfig({ req, user, body }) {
  const department = isAdmin(user) ? (body.department || 'GLOBAL') : user.department;
  if (!department) {
    const err = new Error('Department is required.');
    err.statusCode = 400;
    throw err;
  }

  const allowed = {};
  for (const field of [
    'inactivityThresholdSeconds',
    'heartbeatIntervalSeconds',
    'heartbeatTimeoutSeconds',
    'alertCooldownMinutes',
    'repeatedEventThreshold',
    'adminEscalationAfterMinutes',
    'retentionDays',
    'emailAlertsEnabled',
    'adminEscalationEmails'
  ]) {
    if (body[field] !== undefined) allowed[field] = body[field];
  }
  allowed.updatedBy = user._id;

  const cfg = await MonitoringConfiguration.findOneAndUpdate(
    { department },
    { $set: allowed },
    { new: true, upsert: true, runValidators: true }
  );

  await logAuditEvent(req, {
    actor: user,
    action: 'MONITORING_CONFIG_UPDATED',
    targetModel: 'MonitoringConfiguration',
    targetId: cfg._id,
    description: `Monitoring configuration updated for ${department}`
  });
  return cfg;
}

module.exports = {
  getEffectiveConfig,
  buildEmailTemplate,
  sendAndLogEmail,
  triggerActivityAlert,
  acknowledgeAlert,
  resolveAlert,
  upsertMonitoringConfig
};
