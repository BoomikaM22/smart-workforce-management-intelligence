const mongoose = require('mongoose');

const EmployeeActivityEventSchema = new mongoose.Schema({
  eventId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  employee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true,
    index: true
  },
  employeeIdCode: {
    type: String,
    index: true
  },
  department: {
    type: String,
    required: true,
    index: true
  },
  sessionId: {
    type: String,
    required: true,
    index: true
  },
  eventType: {
    type: String,
    enum: [
      'visibility_hidden',
      'visibility_visible',
      'window_blur',
      'window_focus',
      'heartbeat',
      'page_exit',
      'network_offline',
      'network_online',
      'session_timeout',
      'session_reconciled'
    ],
    required: true,
    index: true
  },
  visibilityState: {
    type: String,
    enum: ['visible', 'hidden', 'unknown'],
    default: 'unknown'
  },
  windowFocused: {
    type: Boolean,
    default: true
  },
  awayDurationSeconds: {
    type: Number,
    default: 0,
    min: 0
  },
  clientTimestamp: {
    type: Date,
    default: null
  },
  serverTimestamp: {
    type: Date,
    default: Date.now
  },
  returnTimestamp: {
    type: Date,
    default: null
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  }
}, { timestamps: true });

EmployeeActivityEventSchema.index({ department: 1, serverTimestamp: -1 });
EmployeeActivityEventSchema.index({ employee: 1, serverTimestamp: -1 });
// 90-day retention TTL on authoritative serverTimestamp
EmployeeActivityEventSchema.index({ serverTimestamp: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.model('EmployeeActivityEvent', EmployeeActivityEventSchema);
