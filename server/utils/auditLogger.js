const AuditLog = require('../models/AuditLog');

/**
 * Centrally records an immutable audit event in MongoDB.
 * Never throws or disrupts the primary business logic if audit writing encounters an issue.
 */
exports.logAuditEvent = async (req, { action, targetModel, targetId, description, details, status = 'success', actor = null }) => {
  try {
    const user = actor || req?.user || {};
    const ipAddress = req?.headers?.['x-forwarded-for'] || req?.socket?.remoteAddress || '127.0.0.1';
    const userAgent = req?.headers?.['user-agent'] || 'internal';

    await AuditLog.create({
      actor: user._id || user.id || null,
      actorName: user.name || 'System / Anonymous',
      actorRole: user.role || (user.isAdmin ? 'admin' : 'unknown'),
      actorEmail: user.email || 'unknown',
      department: user.department || null,
      action,
      targetModel,
      targetId: targetId ? String(targetId) : undefined,
      description: description || `${action} executed on ${targetModel}`,
      details: details || {},
      ipAddress: String(ipAddress).split(',')[0].trim(),
      userAgent: String(userAgent).substring(0, 200),
      status,
      timestamp: new Date()
    });
  } catch (err) {
    console.error('AuditLog warning (non-fatal):', err.message);
  }
};
