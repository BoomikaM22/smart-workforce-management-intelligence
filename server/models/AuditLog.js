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

module.exports = mongoose.model('AuditLog', AuditLogSchema);
