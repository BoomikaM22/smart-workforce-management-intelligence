const mongoose = require('mongoose');

const AuditLogSchema = new mongoose.Schema({
  actor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: false,
    index: true
  },
  actorName: {
    type: String,
    required: true,
    trim: true
  },
  actorRole: {
    type: String,
    required: true
  },
  actorEmail: {
    type: String,
    lowercase: true,
    trim: true
  },
  department: {
    type: String,
    trim: true
  },
  action: {
    type: String,
    required: true,
    index: true // e.g., 'AUTH_LOGIN', 'AUTH_LOGOUT', 'LEAVE_APPLY', 'LEAVE_APPROVE', 'TASK_CREATE'
  },
  targetModel: {
    type: String,
    required: true // e.g., 'Employee', 'Leave', 'Task', 'Attendance'
  },
  targetId: {
    type: String
  },
  description: {
    type: String
  },
  details: {
    type: mongoose.Schema.Types.Mixed
  },
  ipAddress: {
    type: String
  },
  userAgent: {
    type: String
  },
  status: {
    type: String,
    enum: ['success', 'failure', 'warning'],
    default: 'success'
  },
  timestamp: {
    type: Date,
    default: Date.now,
    index: true
  }
}, { timestamps: true });

// Compound indexes for high-speed audit filtering
AuditLogSchema.index({ action: 1, timestamp: -1 });
AuditLogSchema.index({ actor: 1, timestamp: -1 });
AuditLogSchema.index({ department: 1, timestamp: -1 });
AuditLogSchema.index({ targetModel: 1, targetId: 1 });

// P3-04: Enforce strict append-only immutability on AuditLog records
const rejectAuditMutation = function (next) {
  const err = new Error('Security Policy Violation: AuditLog records are immutable and cannot be modified or deleted.');
  err.statusCode = 403;
  next(err);
};

[
  'updateOne',
  'updateMany',
  'deleteOne',
  'deleteMany',
  'findOneAndUpdate',
  'findOneAndDelete',
  'findOneAndReplace',
  'replaceOne'
].forEach((hook) => {
  AuditLogSchema.pre(hook, { document: false, query: true }, rejectAuditMutation);
});

AuditLogSchema.pre('deleteOne', { document: true, query: false }, rejectAuditMutation);
AuditLogSchema.pre('save', function (next) {
  if (!this.isNew) {
    return rejectAuditMutation(next);
  }
  next();
});

module.exports = mongoose.model('AuditLog', AuditLogSchema);
