const nodemailer = require('nodemailer');
const NotificationLog = require('../models/NotificationLog');

// Configure transporter safely: Enterprise SMTP relay with Gmail and Simulated Fallbacks
let transporter = null;
let smtpProviderType = 'simulated';

function initializeTransporter() {
  if (process.env.SMTP_HOST) {
    const port = parseInt(process.env.SMTP_PORT, 10) || 587;
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;
    const auth = process.env.SMTP_USER ? {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS || ''
    } : undefined;

    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure,
      auth,
      tls: {
        rejectUnauthorized: process.env.NODE_ENV === 'production'
      }
    });
    smtpProviderType = `smtp_relay (${process.env.SMTP_HOST}:${port})`;
  } else if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });
    smtpProviderType = 'gmail_service';
  } else {
    transporter = null;
    smtpProviderType = 'simulated';
  }
}
initializeTransporter();

/**
 * Safe error sanitizer (prevents accidental password or credential leaks in logs)
 */
const sanitizeError = (err) => {
  if (!err || !err.message) return 'Unknown error';
  let msg = err.message;
  if (process.env.SMTP_PASS) {
    msg = msg.replace(new RegExp(process.env.SMTP_PASS, 'g'), '[REDACTED_PASSWORD]');
  }
  if (process.env.EMAIL_PASS) {
    msg = msg.replace(new RegExp(process.env.EMAIL_PASS, 'g'), '[REDACTED_PASSWORD]');
  }
  return msg;
};

/**
 * Send email safely with retry, sanitized errors and unverified address protection
 */
const sendEmail = async (to, subject, html, text, maxRetries = 1) => {
  // Never send emails to reserved test/demo domains
  if (!to || to.endsWith('.invalid') || to.endsWith('.anonymous') || to.includes('@testdomain.internal')) {
    return {
      deliveryStatus: 'skipped_unverified',
      recipient: to,
      message: 'Unverified, test, or synthetic demonstration email address. Delivery skipped per safety policy.'
    };
  }

  // If no SMTP configured, log simulated delivery
  if (!transporter) {
    console.log(`[SIMULATED EMAIL] To: ${to} | Subject: ${subject}`);
    return {
      deliveryStatus: 'simulated_test',
      recipient: to,
      messageId: `sim_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      note: 'SMTP credentials not configured in .env. Logged in simulated delivery mode.'
    };
  }

  const fromAddress = process.env.SMTP_FROM || (process.env.EMAIL_USER
    ? `"EmpMonitor Alerts" <${process.env.EMAIL_USER}>`
    : '"EmpMonitor Alerts" <noreply@empmonitor.internal>');

  const mailOptions = {
    from: fromAddress,
    to,
    subject,
    text,
    html,
  };

  let attempt = 0;
  while (attempt <= maxRetries) {
    attempt++;
    try {
      const info = await transporter.sendMail(mailOptions);
      console.log('📧 Email sent successfully to:', to, 'ID:', info.messageId);
      return {
        deliveryStatus: 'sent',
        recipient: to,
        messageId: info.messageId
      };
    } catch (err) {
      const cleanError = sanitizeError(err);
      if (attempt <= maxRetries) {
        console.warn(`⚠️  Email send attempt ${attempt} failed to ${to}: ${cleanError}. Retrying...`);
        await new Promise(r => setTimeout(r, 1000));
      } else {
        console.error('❌ Email send error to', to, ':', cleanError);
        return {
          deliveryStatus: 'failed',
          recipient: to,
          error: cleanError
        };
      }
    }
  }
};

/**
 * Verify SMTP Transporter configuration without dispatching emails
 */
const verifySmtpConfiguration = async () => {
  if (!transporter) {
    return { configured: false, type: 'simulated', message: 'SMTP not configured; running in safe simulated mode' };
  }
  try {
    await transporter.verify();
    return { configured: true, type: smtpProviderType, message: 'SMTP connection verified successfully' };
  } catch (err) {
    return { configured: false, type: smtpProviderType, error: sanitizeError(err) };
  }
};

/**
 * Section 5: Specific Website Activity Notification Template
 */
const sendWebsiteActivityAlert = async ({
  employeeId,
  employeeName,
  employeeEmail,
  domain,
  category,
  durationMinutes,
  thresholdMinutes,
  timestamp,
  activityId
}) => {
  const dateStr = timestamp ? new Date(timestamp).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : new Date().toLocaleString();
  const durStr = `${durationMinutes} ${durationMinutes === 1 ? 'minute' : 'minutes'}`;

  // Deduplication check: One notification per threshold event per day
  const todayStr = new Date().toISOString().split('T')[0];
  const dedupKey = `${employeeId || employeeEmail}_${domain}_${thresholdMinutes}m_${todayStr}`;

  try {
    const existing = await NotificationLog.findOne({ dedupKey });
    if (existing) {
      console.log(`ℹ️ Duplicate notification suppressed for ${employeeName} on ${domain} at ${thresholdMinutes}m`);
      return { suppressed: true, reason: 'Duplicate notification cooldown active' };
    }
  } catch (err) {
    // Non-blocking log check
  }

  const subject = 'EmpMonitor – Website Activity Notification';

  const plainText = `Hello ${employeeName},

EmpMonitor detected time spent on a website categorized as non-work during your monitored work session.

Website category: ${category}
Website domain: ${domain}
Duration: ${durStr}
Date and time: ${dateStr}

Please review your company's acceptable-use policy.
If this activity was work-related, you may provide an explanation through EmpMonitor.

This is an automated notification.`;

  const html = `
    <div style="font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width:580px; margin:0 auto; padding:24px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; color:#0f172a;">
      <div style="display:flex; align-items:center; gap:10px; margin-bottom:20px; border-bottom:1px solid #e2e8f0; padding-bottom:14px;">
        <div style="width:36px; height:36px; border-radius:8px; background:#2563eb; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; font-weight:800; font-size:18px;">
          📡
        </div>
        <div>
          <div style="font-size:16px; font-weight:800; color:#0f172a;">EmpMonitor Workforce Telemetry</div>
          <div style="font-size:11px; color:#64748b;">Acceptable-Use Monitoring Notice</div>
        </div>
      </div>

      <p style="font-size:14px; margin-bottom:16px;">Hello <strong>${employeeName}</strong>,</p>

      <p style="font-size:13px; color:#334155; line-height:1.6; margin-bottom:18px;">
        EmpMonitor detected time spent on a website categorized as <strong>non-work</strong> during your monitored work session.
      </p>

      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:16px; margin-bottom:20px;">
        <table style="width:100%; border-collapse:collapse; font-size:13px;">
          <tr>
            <td style="padding:6px 0; color:#64748b; width:130px;">Website category:</td>
            <td style="padding:6px 0; font-weight:700; color:#dc2626;">${category}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#64748b;">Website domain:</td>
            <td style="padding:6px 0; font-weight:600; font-family:monospace; color:#2563eb;">${domain}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#64748b;">Duration:</td>
            <td style="padding:6px 0; font-weight:700; color:#0f172a;">${durStr} (Threshold: ${thresholdMinutes}m)</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#64748b;">Date and time:</td>
            <td style="padding:6px 0; color:#334155;">${dateStr}</td>
          </tr>
        </table>
      </div>

      <p style="font-size:12.5px; color:#475569; line-height:1.5; margin-bottom:12px;">
        Please review your company's acceptable-use policy. If this activity was work-related, you may provide an explanation through the EmpMonitor employee portal.
      </p>

      <div style="margin:20px 0; text-align:center;">
        <a href="${process.env.CLIENT_URL || 'http://localhost:3000'}/website-activity" style="background:#2563eb; color:#ffffff; padding:10px 20px; border-radius:6px; text-decoration:none; font-weight:600; font-size:13px; display:inline-block;">
          Open Employee Portal
        </a>
      </div>

      <hr style="border:none; border-top:1px solid #e2e8f0; margin:20px 0;" />
      <small style="color:#94a3b8; font-size:11px; display:block; text-align:center;">
        This is an automated notification. EmpMonitor Enterprise · Privacy-Preserving Workforce System
      </small>
    </div>
  `;

  const result = await sendEmail(employeeEmail, subject, html, plainText);

  // Record audit log in NotificationLog collection
  try {
    await NotificationLog.create({
      employee: employeeId,
      employeeName,
      employeeEmail,
      recipient: employeeEmail || 'unspecified',
      notificationType: 'threshold_warning',
      threshold: thresholdMinutes,
      activityReference: activityId,
      domain,
      category,
      durationSeconds: durationMinutes * 60,
      deliveryStatus: result.deliveryStatus,
      dedupKey,
      sentAt: new Date(),
      errorDetails: result.error || null,
      emailSubject: subject,
      emailBodyPreview: plainText.slice(0, 200)
    });
  } catch (logErr) {
    console.error('Failed to write NotificationLog document:', logErr.message);
  }

  return result;
};

/**
 * Admin Notification for repeated threshold violations (Section 4 & 5)
 */
const sendAdminViolationAlert = async ({
  adminEmail,
  employeeName,
  employeeEmail,
  domain,
  category,
  durationMinutes,
  totalViolations
}) => {
  const subject = `⚠ Repeated Non-Work Browsing Threshold Alert — ${employeeName}`;
  const plainText = `Admin Alert: Employee ${employeeName} (${employeeEmail}) exceeded non-work threshold on ${domain} (${durationMinutes}m). Total threshold alerts today: ${totalViolations}.`;

  const html = `
    <div style="font-family:sans-serif; padding:20px; background:#ffffff; border:1px solid #e2e8f0; border-radius:8px;">
      <h3 style="color:#dc2626; margin-top:0;">⚠ Repeated Non-Work Activity Warning</h3>
      <p>Employee <strong>${employeeName}</strong> (${employeeEmail}) has spent <strong>${durationMinutes} minutes</strong> on non-work domain <code>${domain}</code> (Category: ${category}).</p>
      <p>Total recorded alerts for this employee today: <strong>${totalViolations}</strong>.</p>
      <a href="${process.env.CLIENT_URL || 'http://localhost:3000'}/website-activity" style="display:inline-block; margin-top:10px; background:#0f172a; color:#fff; padding:8px 16px; border-radius:6px; text-decoration:none; font-size:12px;">Review in Dashboard</a>
    </div>
  `;

  return sendEmail(adminEmail, subject, html, plainText);
};

/**
 * Attendance Correction Notification (Approved / Rejected)
 */
const sendAttendanceCorrectionNotification = async ({
  employeeName,
  employeeEmail,
  attendanceDate,
  status,
  comments,
  reviewerName
}) => {
  const isApproved = status === 'approved';
  const subject = `EmpMonitor – Attendance Correction Request ${isApproved ? 'Approved' : 'Rejected'} (${attendanceDate})`;
  const plainText = `Hello ${employeeName},

Your attendance correction request for ${attendanceDate} has been ${status.toUpperCase()} by ${reviewerName || 'Administration'}.
${comments ? `Comments: ${comments}\n` : ''}
Please check your EmpMonitor attendance dashboard for updated details.`;

  const html = `
    <div style="font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width:580px; margin:0 auto; padding:24px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; color:#0f172a;">
      <div style="display:flex; align-items:center; gap:10px; margin-bottom:20px; border-bottom:1px solid #e2e8f0; padding-bottom:14px;">
        <div style="width:36px; height:36px; border-radius:8px; background:${isApproved ? '#10b981' : '#ef4444'}; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; font-weight:800; font-size:18px;">
          ${isApproved ? '✓' : '✕'}
        </div>
        <div>
          <div style="font-size:16px; font-weight:800; color:#0f172a;">EmpMonitor Attendance System</div>
          <div style="font-size:11px; color:#64748b;">Correction Request Status Notice</div>
        </div>
      </div>

      <p style="font-size:14px; margin-bottom:16px;">Hello <strong>${employeeName}</strong>,</p>

      <p style="font-size:13px; color:#334155; line-height:1.6; margin-bottom:18px;">
        Your attendance correction request for <strong>${attendanceDate}</strong> has been 
        <strong style="color:${isApproved ? '#059669' : '#dc2626'}; text-transform:uppercase;">${status}</strong> by ${reviewerName || 'Administration'}.
      </p>

      ${comments ? `
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:14px; margin-bottom:20px; font-size:13px;">
        <div style="font-weight:600; color:#475569; margin-bottom:4px;">Reviewer Comments:</div>
        <div style="color:#0f172a;">${comments}</div>
      </div>
      ` : ''}

      <p style="font-size:12px; color:#64748b; margin-top:24px; border-top:1px solid #f1f5f9; padding-top:12px;">
        This is an automated attendance notice from EmpMonitor.
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html, plainText);
};

/**
 * Leave Application Submission Alert (to Approver / Manager)
 * Phase 5 Hardening: Deduplicated and tracked in NotificationLog (No sensitive medical documents)
 */
const sendLeaveApplicationAlert = async ({
  managerEmail,
  managerName,
  employeeName,
  leaveType,
  startDate,
  endDate,
  days,
  reason,
  leaveId
}) => {
  const dedupKey = `leave_app_${leaveId}_${startDate}_${endDate}`;
  try {
    const existing = await NotificationLog.findOne({ dedupKey });
    if (existing) {
      console.log(`ℹ️ Duplicate leave application notification suppressed for ${leaveId}`);
      return { suppressed: true, reason: 'Duplicate notification suppressed' };
    }
  } catch (err) {
    // Non-blocking log check
  }

  const subject = `EmpMonitor – New Leave Application: ${employeeName} (${leaveType}, ${days} days)`;
  const plainText = `Hello ${managerName || 'Manager'},

${employeeName} has submitted a new leave application:
- Leave Type: ${leaveType}
- Duration: ${days} day(s) (${startDate} to ${endDate})
- Reason: ${reason}

Please log in to the EmpMonitor Leave Management dashboard to review and take action on this request.`;

  const html = `
    <div style="font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width:580px; margin:0 auto; padding:24px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; color:#0f172a;">
      <div style="display:flex; align-items:center; gap:10px; margin-bottom:20px; border-bottom:1px solid #e2e8f0; padding-bottom:14px;">
        <div style="width:36px; height:36px; border-radius:8px; background:#2563eb; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; font-weight:800; font-size:18px;">
          📅
        </div>
        <div>
          <div style="font-size:16px; font-weight:800; color:#0f172a;">EmpMonitor Leave Management</div>
          <div style="font-size:11px; color:#64748b;">New Leave Request Pending Approval</div>
        </div>
      </div>

      <p style="font-size:14px; margin-bottom:16px;">Hello <strong>${managerName || 'Manager'}</strong>,</p>

      <p style="font-size:13px; color:#334155; line-height:1.6; margin-bottom:18px;">
        <strong>${employeeName}</strong> has submitted a leave application requiring review:
      </p>

      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:16px; margin-bottom:20px;">
        <table style="width:100%; border-collapse:collapse; font-size:13px;">
          <tr>
            <td style="padding:6px 0; color:#64748b; width:130px;">Leave Type:</td>
            <td style="padding:6px 0; font-weight:700; color:#0f172a;">${leaveType}</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#64748b;">Duration:</td>
            <td style="padding:6px 0; font-weight:600; color:#2563eb;">${days} day(s) (${startDate} to ${endDate})</td>
          </tr>
          <tr>
            <td style="padding:6px 0; color:#64748b;">Reason:</td>
            <td style="padding:6px 0; color:#334155;">${reason}</td>
          </tr>
        </table>
      </div>

      <p style="font-size:12px; color:#64748b; margin-top:24px; border-top:1px solid #f1f5f9; padding-top:12px;">
        This is an automated workflow notification from EmpMonitor. Medical documents or sensitive records are never transmitted via email per privacy policies.
      </p>
    </div>
  `;

  const sendResult = await sendEmail(managerEmail, subject, html, plainText);

  try {
    const log = new NotificationLog({
      employeeName,
      recipient: managerEmail,
      notificationType: 'leave_application',
      deliveryStatus: sendResult.deliveryStatus || 'sent',
      dedupKey,
      emailSubject: subject,
      sentAt: new Date(),
      retryCount: 0
    });
    await log.save();
  } catch (logErr) {
    // Non-blocking log persistence
  }

  return sendResult;
};

/**
 * Leave Status Notification (Approved / Rejected / Cancelled / Info Requested)
 * Phase 5 Hardening: Deduplicated and tracked in NotificationLog (No sensitive medical documents)
 */
const sendLeaveStatusNotification = async ({
  employeeEmail,
  employeeName,
  leaveType,
  startDate,
  endDate,
  days,
  status,
  comments,
  reviewerName,
  leaveId
}) => {
  const isApproved = status === 'Approved';
  const isRejected = status === 'Rejected';
  const isCancelled = status === 'Cancelled';
  const statusColor = isApproved ? '#059669' : isRejected ? '#dc2626' : isCancelled ? '#64748b' : '#d97706';

  const dedupKey = `leave_status_${leaveId || employeeEmail}_${status}_${new Date().toISOString().split('T')[0]}`;
  try {
    const existing = await NotificationLog.findOne({ dedupKey });
    if (existing) {
      console.log(`ℹ️ Duplicate leave status notification suppressed for ${employeeEmail} (${status})`);
      return { suppressed: true, reason: 'Duplicate notification suppressed' };
    }
  } catch (err) {
    // Non-blocking log check
  }

  const subject = `EmpMonitor – Leave Application ${status}: ${leaveType} (${startDate} to ${endDate})`;
  const plainText = `Hello ${employeeName},

Your leave application for ${leaveType} (${days} days: ${startDate} to ${endDate}) has been ${status.toUpperCase()} by ${reviewerName || 'Management'}.
${comments ? `Reviewer Comments: ${comments}\n` : ''}
Please view your updated leave balance in EmpMonitor.`;

  const html = `
    <div style="font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width:580px; margin:0 auto; padding:24px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; color:#0f172a;">
      <div style="display:flex; align-items:center; gap:10px; margin-bottom:20px; border-bottom:1px solid #e2e8f0; padding-bottom:14px;">
        <div style="width:36px; height:36px; border-radius:8px; background:${statusColor}; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; font-weight:800; font-size:18px;">
          ${isApproved ? '✓' : isRejected ? '✕' : isCancelled ? '⊘' : 'ℹ'}
        </div>
        <div>
          <div style="font-size:16px; font-weight:800; color:#0f172a;">EmpMonitor Leave Management</div>
          <div style="font-size:11px; color:#64748b;">Leave Application Status Update</div>
        </div>
      </div>

      <p style="font-size:14px; margin-bottom:16px;">Hello <strong>${employeeName}</strong>,</p>

      <p style="font-size:13px; color:#334155; line-height:1.6; margin-bottom:18px;">
        Your leave application for <strong>${leaveType}</strong> (${days} day(s), from ${startDate} to ${endDate}) has been
        <strong style="color:${statusColor}; text-transform:uppercase;">${status}</strong> by ${reviewerName || 'Management'}.
      </p>

      ${comments ? `
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:14px; margin-bottom:20px; font-size:13px;">
        <div style="font-weight:600; color:#475569; margin-bottom:4px;">Supervisor Comments:</div>
        <div style="color:#0f172a;">${comments}</div>
      </div>
      ` : ''}

      <p style="font-size:12px; color:#64748b; margin-top:24px; border-top:1px solid #f1f5f9; padding-top:12px;">
        Your leave balance has been adjusted in the persistent balance ledger.
      </p>
    </div>
  `;

  const sendResult = await sendEmail(employeeEmail, subject, html, plainText);

  try {
    const log = new NotificationLog({
      employeeName,
      recipient: employeeEmail,
      notificationType: isCancelled ? 'leave_cancellation' : 'leave_status_update',
      deliveryStatus: sendResult.deliveryStatus || 'sent',
      dedupKey,
      emailSubject: subject,
      sentAt: new Date(),
      retryCount: 0
    });
    await log.save();
  } catch (logErr) {
    // Non-blocking log persistence
  }

  return sendResult;
};

module.exports = {
  sendEmail,
  verifySmtpConfiguration,
  sendWebsiteActivityAlert,
  sendAdminViolationAlert,
  sendAttendanceCorrectionNotification,
  sendLeaveApplicationAlert,
  sendLeaveStatusNotification
};
