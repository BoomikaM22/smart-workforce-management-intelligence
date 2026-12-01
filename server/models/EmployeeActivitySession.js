const mongoose = require('mongoose');

const EmployeeActivitySessionSchema = new mongoose.Schema({
  sessionId: {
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
  employeeName: {
    type: String
  },
  department: {
    type: String,
    required: true,
    index: true
  },
  status: {
    type: String,
    enum: ['active', 'away', 'blurred', 'timeout', 'closed', 'unknown'],
    default: 'active',
    index: true
  },
  visibilityState: {
    type: String,
    enum: ['visible', 'hidden', 'unknown'],
    default: 'visible'
  },
  windowFocused: {
    type: Boolean,
    default: true
  },
  tabCount: {
    type: Number,
    default: 1,
    min: 1
  },
  lastHeartbeatAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  lastVisibilityChangeAt: {
    type: Date,
    default: Date.now
  },
  awayStartedAt: {
    type: Date,
    default: null
  },
  totalAwaySeconds: {
    type: Number,
    default: 0,
    min: 0
  },
  tabSwitchCount: {
    type: Number,
    default: 0,
    min: 0
  },
  blurCount: {
    type: Number,
    default: 0,
    min: 0
  },
  timeoutCount: {
    type: Number,
    default: 0,
    min: 0
  },
  startedAt: {
    type: Date,
    default: Date.now
  },
  endedAt: {
    type: Date,
    default: null
  },
  endReason: {
    type: String,
    default: null
  }
}, { timestamps: true });

EmployeeActivitySessionSchema.index({ department: 1, status: 1 });

module.exports = mongoose.model('EmployeeActivitySession', EmployeeActivitySessionSchema);
