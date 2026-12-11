const mongoose = require('mongoose');

const NotificationLogSchema = new mongoose.Schema({
  employee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: false,
    index: true
  },
  employeeName: {
    type: String,
    required: true
  },
  employeeEmail: {
    type: String,
    lowercase: true,
    trim: true
  },
  department: {
    type: String,
    index: true,
    trim: true
  },
  read: {
    type: Boolean,
    default: false,
    index: true
  },
  readAt: {
    type: Date
  },
  recipient: {
    type: String,
    required: true,
    lowercase: true,
    trim: true
  },
  notificationType: {
    type: String,
    enum: [
      'threshold_warning',
      'admin_alert',
      'repeated_activity',
      'daily_summary',
      'leave_application',
      'leave_status_update',
      'leave_cancellation',
      'permission_request',
      'permission_status_update',
      'task_assigned',
      'task_submitted',
      'task_review',
      'overdue_task_alert',
      'document_access_request',
      'document_access_update'
    ],
    default: 'threshold_warning',
    required: true
  },
  threshold: {
    type: Number, // In minutes (e.g., 5, 10, 15)
    default: 5
  },
  activityReference: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'WebsiteActivity'
  },
  domain: {
    type: String,
    lowercase: true
  },
  category: {
    type: String
  },
  durationSeconds: {
    type: Number,
    default: 0
  },
  deliveryStatus: {
    type: String,
    enum: ['sent', 'failed', 'simulated_test', 'skipped_unverified'],
    default: 'sent'
  },
  dedupKey: {
    type: String,
    index: true // Key for cooldown and deduplication
  },
  sentAt: {
    type: Date,
    default: Date.now
  },
  retryCount: {
    type: Number,
    default: 0
  },
  errorDetails: {
    type: String
  },
  emailSubject: {
    type: String
  },
  emailBodyPreview: {
    type: String
  }
}, { timestamps: true });

NotificationLogSchema.index({ employee: 1, sentAt: -1 });
NotificationLogSchema.index({ recipient: 1, sentAt: -1 });
NotificationLogSchema.index({ deliveryStatus: 1, sentAt: -1 });

module.exports = mongoose.model('NotificationLog', NotificationLogSchema);

