const crypto = require('crypto');
const Employee = require('../models/Employee');
const { isAdmin, isManager } = require('../middleware/auth');
const { logAuditEvent } = require('../utils/auditLogger');
const { sendEmail, verifySmtpConfiguration } = require('../utils/emailService');

const hashToken = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');

const escapeHtml = (str) => String(str || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

function sendError(res, err) {
  return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Onboarding error.' });
}

exports.inviteEmployee = async (req, res) => {
  try {
    const { employeeId } = req.body || {};
    if (!employeeId) return res.status(400).json({ success: false, message: 'employeeId is required.' });

    const emp = await Employee.findById(employeeId);
    if (!emp) return res.status(404).json({ success: false, message: 'Employee not found.' });

    if (!isAdmin(req.user) && (!isManager(req.user) || req.user.department !== emp.department)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Cannot invite employees outside your department.' });
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    emp.activationTokenHash = hashToken(rawToken);
    emp.activationTokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    emp.mustChangePassword = true;
    await emp.save();

    await logAuditEvent(req, {
      actor: req.user,
      action: 'ONBOARDING_INVITE_CREATED',
      targetModel: 'Employee',
      targetId: emp._id,
      description: `Onboarding activation invite generated for ${emp.email} by ${req.user.name}`
    });

    res.json({
      success: true,
      employeeId: emp._id,
      email: emp.email,
      expiresAt: emp.activationTokenExpiresAt,
      activationToken: rawToken,
      activationUrl: `/activate?token=${rawToken}`
    });
  } catch (err) {
    sendError(res, err);
  }
};

exports.activateAccount = async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    if (typeof token !== 'string' || !token.trim() || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'Valid activation token and password (>= 8 characters) are required.' });
    }

    const emp = await Employee.findOne({
      activationTokenHash: hashToken(token),
      activationTokenExpiresAt: { $gt: new Date() }
    });
    if (!emp) {
      return res.status(400).json({ success: false, message: 'Invalid or expired activation token.' });
    }

    emp.password = newPassword;
    emp.isEmailVerified = true;
    emp.mustChangePassword = false;
    emp.activatedAt = new Date();
    emp.activationTokenHash = null;
    emp.activationTokenExpiresAt = null;
    emp.refreshTokenVersion = (emp.refreshTokenVersion || 0) + 1;
    emp.refreshTokens = [];
    if (emp.status === 'inactive') emp.status = 'active';
    await emp.save();

    await logAuditEvent(req, {
      actor: emp,
      action: 'ONBOARDING_ACCOUNT_ACTIVATED',
      targetModel: 'Employee',
      targetId: emp._id,
      description: `Account activated for ${emp.email}`
    });

    res.json({ success: true, message: 'Account activated successfully. You may now log in.' });
  } catch (err) {
    sendError(res, err);
  }
};

exports.forgotPassword = async (req, res) => {
  try {
    const { identifier } = req.body || {};
    if (!identifier || typeof identifier !== 'string') {
      return res.status(400).json({ success: false, message: 'Email or Employee ID is required.' });
    }
    const clean = identifier.trim();
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const emp = clean.includes('@')
      ? await Employee.findOne({ email: clean.toLowerCase() })
      : await Employee.findOne({
          $or: [
            { employeeIdCode: new RegExp(`^${escaped}$`, 'i') },
            { externalId: new RegExp(`^${escaped}$`, 'i') }
          ]
        });

    if (!emp || emp.status === 'disabled' || emp.status === 'terminated') {
      return res.json({
        success: true,
        message: 'If an eligible account matches, password reset instructions have been processed.'
      });
    }

    const rawReset = crypto.randomBytes(24).toString('hex');
    emp.passwordResetTokenHash = hashToken(rawReset);
    emp.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await emp.save();

    const smtpStatus = await verifySmtpConfiguration();
    if (smtpStatus.configured && emp.email) {
      const clientOrigin = (process.env.CLIENT_URL || 'http://localhost:3000').split(',')[0].trim();
      const resetLink = `${clientOrigin}/login?resetToken=${rawReset}`;
      const safeName = escapeHtml(emp.name);
      await sendEmail(
        emp.email,
        'SWMI Password Reset Request',
        `<p>Hello ${safeName},</p><p>Use the reset token below or visit <a href="${resetLink}">${resetLink}</a> within 1 hour to reset your SWMI password:</p><p><code>${rawReset}</code></p>`,
        `Hello ${emp.name},\n\nUse this token within 1 hour to reset your SWMI password: ${rawReset}\nReset link: ${resetLink}`
      );
    }

    await logAuditEvent(req, {
      actor: emp,
      action: 'AUTH_PASSWORD_RESET_REQUESTED',
      targetModel: 'Employee',
      targetId: emp._id,
      description: `Password reset requested for ${emp.email}`
    });

    res.json({
      success: true,
      message: 'If an eligible account matches, password reset instructions have been processed.'
    });
  } catch (err) {
    sendError(res, err);
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    if (typeof token !== 'string' || !token.trim() || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'Valid reset token and password (>= 8 characters) are required.' });
    }

    const emp = await Employee.findOne({
      passwordResetTokenHash: hashToken(token),
      passwordResetExpiresAt: { $gt: new Date() }
    });
    if (!emp) {
      return res.status(400).json({ success: false, message: 'Invalid or expired password reset token.' });
    }

    emp.password = newPassword;
    emp.mustChangePassword = false;
    emp.passwordResetTokenHash = null;
    emp.passwordResetExpiresAt = null;
    emp.refreshTokenVersion = (emp.refreshTokenVersion || 0) + 1;
    emp.refreshTokens = [];
    await emp.save();

    await logAuditEvent(req, {
      actor: emp,
      action: 'AUTH_PASSWORD_RESET_COMPLETED',
      targetModel: 'Employee',
      targetId: emp._id,
      description: `Password reset completed for ${emp.email}`
    });

    res.json({ success: true, message: 'Password updated and previous sessions invalidated.' });
  } catch (err) {
    sendError(res, err);
  }
};

exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'Current password and new password (>= 8 characters) are required.' });
    }

    const emp = await Employee.findById(req.user._id);
    if (!emp || !(await emp.matchPassword(currentPassword))) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }

    emp.password = newPassword;
    emp.mustChangePassword = false;
    emp.refreshTokenVersion = (emp.refreshTokenVersion || 0) + 1;
    emp.refreshTokens = [];
    await emp.save();

    await logAuditEvent(req, {
      actor: emp,
      action: 'AUTH_PASSWORD_CHANGED',
      targetModel: 'Employee',
      targetId: emp._id,
      description: `Self-service password changed by ${emp.email}`
    });

    res.json({ success: true, message: 'Password changed successfully. Active sessions rotated.' });
  } catch (err) {
    sendError(res, err);
  }
};

exports.listOnboardingEmployees = async (req, res) => {
  try {
    const { page = 1, limit = 25, search = '', department = '', activationStatus = '' } = req.query;
    const query = {};

    if (!isAdmin(req.user)) {
      if (!isManager(req.user)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Admin or Manager access required.' });
      }
      query.department = req.user.department;
    } else if (department && department !== 'All') {
      query.department = String(department).trim();
    }

    if (search && String(search).trim()) {
      const safe = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ name: safe }, { email: safe }, { employeeIdCode: safe }, { externalId: safe }];
    }

    if (activationStatus === 'activated') {
      query.isEmailVerified = true;
    } else if (activationStatus === 'pending_activation') {
      query.isEmailVerified = { $ne: true };
      query.email = { $not: /\.invalid$/i };
    } else if (activationStatus === 'missing_email') {
      query.$or = [{ email: null }, { email: '' }, { email: /\.invalid$/i }, { email: /\.anonymous$/i }];
    }

    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 25));
    const safePage = Math.max(1, Number(page) || 1);
    const skip = (safePage - 1) * safeLimit;

    const [employees, total] = await Promise.all([
      Employee.find(query)
        .select('name email employeeIdCode externalId department designation role status isEmailVerified mustChangePassword activatedAt reportingManagerName')
        .sort({ _id: 1 })
        .skip(skip)
        .limit(safeLimit)
        .lean(),
      Employee.countDocuments(query)
    ]);

    res.json({ success: true, total, page: safePage, limit: safeLimit, employees });
  } catch (err) {
    sendError(res, err);
  }
};

exports.updateOnboardingEmail = async (req, res) => {
  try {
    if (!isAdmin(req.user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Admin only.' });
    }
    const { email } = req.body || {};
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return res.status(400).json({ success: false, message: 'Valid email address is required.' });
    }
    const cleanEmail = email.trim().toLowerCase();
    const dup = await Employee.findOne({ email: cleanEmail, _id: { $ne: req.params.id } }).select('_id').lean();
    if (dup) {
      return res.status(409).json({ success: false, message: 'Email already assigned to another employee.' });
    }

    const emp = await Employee.findByIdAndUpdate(
      req.params.id,
      { $set: { email: cleanEmail, isEmailVerified: false } },
      { new: true }
    ).select('-password -refreshTokens');
    if (!emp) return res.status(404).json({ success: false, message: 'Employee not found.' });

    await logAuditEvent(req, {
      actor: req.user,
      action: 'ONBOARDING_EMAIL_UPDATED',
      targetModel: 'Employee',
      targetId: emp._id,
      description: `Verified email updated for ${emp.name} (${cleanEmail}) by ${req.user.name}`
    });

    res.json({ success: true, employee: emp });
  } catch (err) {
    sendError(res, err);
  }
};

exports.toggleAccountStatus = async (req, res) => {
  try {
    if (!isAdmin(req.user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Admin only.' });
    }
    const { status } = req.body || {};
    if (!['active', 'inactive', 'disabled'].includes(status)) {
      return res.status(400).json({ success: false, message: 'status must be active, inactive, or disabled.' });
    }
    const emp = await Employee.findByIdAndUpdate(
      req.params.id,
      { $set: { status }, ...(status === 'disabled' ? { $inc: { refreshTokenVersion: 1 }, refreshTokens: [] } : {}) },
      { new: true }
    ).select('-password -refreshTokens');
    if (!emp) return res.status(404).json({ success: false, message: 'Employee not found.' });

    await logAuditEvent(req, {
      actor: req.user,
      action: 'ACCOUNT_STATUS_UPDATED',
      targetModel: 'Employee',
      targetId: emp._id,
      description: `Account status set to ${status} for ${emp.email} by ${req.user.name}`
    });

    res.json({ success: true, employee: emp });
  } catch (err) {
    sendError(res, err);
  }
};
