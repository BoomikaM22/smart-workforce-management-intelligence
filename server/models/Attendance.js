const mongoose = require('mongoose');

const BreakSessionSchema = new mongoose.Schema({
  breakStart: {
    type: Date,
    required: true
  },
  breakEnd: {
    type: Date
  },
  durationMinutes: {
    type: Number,
    default: 0
  },
  reason: {
    type: String,
    trim: true,
    default: 'Standard Break'
  }
}, { _id: true });

const CorrectionRequestSchema = new mongoose.Schema({
  requestedCheckIn: {
    type: Date
  },
  requestedCheckOut: {
    type: Date
  },
  reason: {
    type: String,
    required: true,
    trim: true
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending'
  },
  requestedAt: {
    type: Date,
    default: Date.now
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee'
  },
  reviewedAt: {
    type: Date
  },
  comments: {
    type: String,
    trim: true
  },
  originalCheckIn: {
    type: Date
  },
  originalCheckOut: {
    type: Date
  }
}, { _id: false });

const AttendanceAuditSchema = new mongoose.Schema({
  action: {
    type: String,
    required: true
  },
  timestamp: {
    type: Date,
    default: Date.now
  },
  performedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee'
  },
  performedByName: {
    type: String
  },
  previousState: {
    type: mongoose.Schema.Types.Mixed
  },
  newState: {
    type: mongoose.Schema.Types.Mixed
  },
  reason: {
    type: String
  }
}, { _id: true });

const AttendanceSchema = new mongoose.Schema({
  employee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true,
    index: true
  },
  employeeName: {
    type: String,
    trim: true
  },
  department: {
    type: String,
    trim: true
  },
  attendanceDate: {
    type: String, // 'YYYY-MM-DD'
    required: true,
    index: true
  },
  checkInTime: {
    type: Date,
    required: true
  },
  checkOutTime: {
    type: Date
  },
  totalWorkingMinutes: {
    type: Number,
    default: 0
  },
  totalBreakMinutes: {
    type: Number,
    default: 0
  },
  overtimeMinutes: {
    type: Number,
    default: 0
  },
  lateArrivalMinutes: {
    type: Number,
    default: 0
  },
  earlyDepartureMinutes: {
    type: Number,
    default: 0
  },
  status: {
    type: String,
    enum: ['present', 'late', 'half-day', 'on-break', 'checked-out', 'on-leave', 'absent'],
    default: 'present',
    index: true
  },
  source: {
    type: String,
    enum: ['web', 'desktop_agent', 'correction', 'manual'],
    default: 'web'
  },
  notes: {
    type: String,
    trim: true
  },
  breaks: [BreakSessionSchema],
  correctionStatus: {
    type: String,
    enum: ['none', 'pending', 'approved', 'rejected'],
    default: 'none',
    index: true
  },
  correctionRequest: CorrectionRequestSchema,
  auditTrail: [AttendanceAuditSchema],
  workSchedule: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'WorkSchedule'
  }
}, { timestamps: true });

// Prevent duplicate attendance records for the same employee on the same date
AttendanceSchema.index({ employee: 1, attendanceDate: 1 }, { unique: true });
AttendanceSchema.index({ attendanceDate: 1, department: 1, status: 1 });

module.exports = mongoose.model('Attendance', AttendanceSchema);

