const crypto = require('crypto');
const Employee = require('../models/Employee');
const EmployeeActivityEvent = require('../models/EmployeeActivityEvent');
const EmployeeActivitySession = require('../models/EmployeeActivitySession');
const activityMonitoringService = require('../services/activityMonitoringService');
const managerAlertService = require('../services/managerAlertService');
const { logAuditEvent } = require('../utils/auditLogger');
const { generateSecureTempPassword } = require('../scripts/seedDemoEmployees50');

function sendError(res, err) {
  return res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || 'Internal monitoring service error.'
  });
}

function hasUnsafeKeys(obj) {
  if (!obj || typeof obj !== 'object') return false;
  for (const k of Object.keys(obj)) {
    if (k.startsWith('$') || k.includes('.')) return true;
    if (hasUnsafeKeys(obj[k])) return true;
  }
  return false;
}

exports.ingestEvent = async (req, res) => {
  try {
    if (hasUnsafeKeys(req.body)) {
      return res.status(400).json({ success: false, message: 'Unsafe operator rejected.' });
    }
    const { sessionId, eventType } = req.body || {};
    if (!sessionId || typeof sessionId !== 'string' || !eventType) {
      return res.status(400).json({ success: false, message: 'sessionId and eventType are required.' });
    }
    const result = await activityMonitoringService.recordActivityEvent({
      req,
      user: req.user,
      payload: req.body
    });
    res.json({ success: true, ...result });
  } catch (err) {
    sendError(res, err);
  }
};

exports.getSelfActivity = async (req, res) => {
  try {
    const data = await activityMonitoringService.getEmployeeSelfActivity({ user: req.user });
    res.json({ success: true, ...data });
  } catch (err) {
    sendError(res, err);
  }
};

exports.getDashboard = async (req, res) => {
  try {
    const data = await activityMonitoringService.getMonitoringDashboard({
      user: req.user,
      department: req.query.department || null
    });
    res.json({ success: true, ...data });
  } catch (err) {
    sendError(res, err);
  }
};

exports.checkTimeouts = async (req, res) => {
  try {
    const deptScope = activityMonitoringService.resolveMonitoringDepartmentScope(req.user, req.body?.department || null);
    const data = await activityMonitoringService.checkHeartbeatTimeouts({
      req,
      department: deptScope
    });
    res.json({ success: true, ...data });
  } catch (err) {
    sendError(res, err);
  }
};

exports.acknowledgeAlert = async (req, res) => {
  try {
    const alert = await managerAlertService.acknowledgeAlert({
      req,
      user: req.user,
      alertId: req.params.id
    });
    res.json({ success: true, alert });
  } catch (err) {
    sendError(res, err);
  }
};

exports.resolveAlert = async (req, res) => {
  try {
    const alert = await managerAlertService.resolveAlert({
      req,
      user: req.user,
      alertId: req.params.id,
      notes: req.body?.notes
    });
    res.json({ success: true, alert });
  } catch (err) {
    sendError(res, err);
  }
};

exports.updateConfig = async (req, res) => {
  try {
    if (hasUnsafeKeys(req.body)) {
      return res.status(400).json({ success: false, message: 'Unsafe operator rejected.' });
    }
    const config = await managerAlertService.upsertMonitoringConfig({
      req,
      user: req.user,
      body: req.body || {}
    });
    res.json({ success: true, config });
  } catch (err) {
    sendError(res, err);
  }
};

exports.sendDailySummary = async (req, res) => {
  try {
    const deptScope = activityMonitoringService.resolveMonitoringDepartmentScope(req.user, req.body?.department || null) || 'Organization';
    const recipient = req.user.email;
    const tpl = managerAlertService.buildEmailTemplate({
      templateName: 'daily_summary',
      department: deptScope
    });
    const log = await managerAlertService.sendAndLogEmail({
      recipientEmail: recipient,
      recipientRole: req.user.isAdmin ? 'admin' : 'manager',
      department: deptScope,
      templateName: 'daily_summary',
      ...tpl
    });
    res.json({ success: true, deliveryLog: log });
  } catch (err) {
    sendError(res, err);
  }
};

exports.exportActivityCSV = async (req, res) => {
  try {
    const csv = await activityMonitoringService.exportActivityCSV({
      user: req.user,
      department: req.query.department || null
    });
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="swmi-activity-report.csv"');
    res.send(csv);
  } catch (err) {
    sendError(res, err);
  }
};

// ── Admin-Only 50 Demo Employee Directory ────────────────────────────────────
exports.listDemoEmployees = async (req, res) => {
  try {
    const { search = '', department = '' } = req.query;
    const query = { isDemoAccount: true };
    if (department && department !== 'All') {
      query.department = String(department).trim();
    }
    if (search && String(search).trim()) {
      const safeRegex = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ name: safeRegex }, { employeeIdCode: safeRegex }, { email: safeRegex }];
    }

    const employees = await Employee.find(query)
      .select('-password -refreshTokens')
      .sort({ employeeIdCode: 1 })
      .lean();

    res.json({ success: true, total: employees.length, employees });
  } catch (err) {
    sendError(res, err);
  }
};

exports.getDemoEmployeeActivity = async (req, res) => {
  try {
    const emp = await Employee.findById(req.params.id).select('-password -refreshTokens').lean();
    if (!emp) return res.status(404).json({ success: false, message: 'Employee not found.' });

    const [sessions, events] = await Promise.all([
      EmployeeActivitySession.find({ employee: emp._id }).sort({ updatedAt: -1 }).limit(10).lean(),
      EmployeeActivityEvent.find({ employee: emp._id }).sort({ serverTimestamp: -1 }).limit(25).lean()
    ]);
    res.json({ success: true, employee: emp, sessions, events });
  } catch (err) {
    sendError(res, err);
  }
};

exports.resetDemoEmployeeCredentials = async (req, res) => {
  try {
    const emp = await Employee.findById(req.params.id);
    if (!emp || !emp.isDemoAccount) {
      return res.status(404).json({ success: false, message: 'Demo employee account not found.' });
    }
    const newTempPassword = generateSecureTempPassword();
    emp.password = newTempPassword;
    emp.mustChangePassword = true;
    emp.tempPasswordExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    emp.refreshTokenVersion = (emp.refreshTokenVersion || 0) + 1;
    await emp.save();

    await logAuditEvent(req, {
      actor: req.user,
      action: 'DEMO_CREDENTIAL_RESET',
      targetModel: 'Employee',
      targetId: emp._id,
      description: `Temporary credentials reset for ${emp.employeeIdCode} (${emp.email}) by Admin ${req.user.name}`
    });

    res.json({
      success: true,
      employeeIdCode: emp.employeeIdCode,
      email: emp.email,
      oneTimeTemporaryPassword: newTempPassword,
      expiresAt: emp.tempPasswordExpiry
    });
  } catch (err) {
    sendError(res, err);
  }
};

exports.exportDemoCredentialsOnce = async (req, res) => {
  try {
    const demoEmps = await Employee.find({ isDemoAccount: true }).sort({ employeeIdCode: 1 });
    const exported = [];
    for (const emp of demoEmps) {
      const tempPass = generateSecureTempPassword();
      emp.password = tempPass;
      emp.mustChangePassword = true;
      emp.tempPasswordExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await emp.save();
      exported.push({
        employeeIdCode: emp.employeeIdCode,
        name: emp.name,
        email: emp.email,
        department: emp.department,
        designation: emp.designation,
        oneTimeTemporaryPassword: tempPass
      });
    }

    await logAuditEvent(req, {
      actor: req.user,
      action: 'DEMO_CREDENTIALS_EXPORTED',
      targetModel: 'Employee',
      targetId: crypto.randomBytes(6).toString('hex'),
      description: `One-time temporary credentials exported for ${exported.length} demo accounts by Admin ${req.user.name}`
    });

    res.json({ success: true, count: exported.length, credentials: exported });
  } catch (err) {
    sendError(res, err);
  }
};

exports.exportDemoDirectoryCSV = async (req, res) => {
  try {
    const demoEmps = await Employee.find({ isDemoAccount: true })
      .select('employeeIdCode name email department designation reportingManagerName status')
      .sort({ employeeIdCode: 1 })
      .lean();

    const header = 'EmployeeID,Name,Email,Department,Designation,ReportingManager,Status\n';
    const esc = (v) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const rows = demoEmps.map((e) =>
      [e.employeeIdCode, e.name, e.email, e.department, e.designation, e.reportingManagerName, e.status].map(esc).join(',')
    );
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="swmi-demo-employees-directory.csv"');
    res.send(header + rows.join('\n'));
  } catch (err) {
    sendError(res, err);
  }
};
