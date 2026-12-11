const mongoose = require('mongoose');

const PermissionRequestSchema = new mongoose.Schema({
  employee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true,
    index: true
  },
  employeeName: {
    type: String,
    required: true,
    trim: true
  },
  employeeEmail: {
    type: String,
    lowercase: true,
    trim: true
  },
  department: {
    type: String,
    required: true,
    index: true,
    trim: true
  },
  date: {
    type: String, // YYYY-MM-DD
    required: true,
    index: true
  },
  startTime: {
    type: String, // HH:mm
    required: true
  },
  endTime: {
    type: String, // HH:mm
    required: true
  },
  durationMinutes: {
    type: Number,
    required: true,
    min: 15,
    max: 480
  },
  permissionType: {
    type: String,
    enum: ['early_leave', 'late_arrival', 'mid_day_break', 'official_errand', 'personal'],
    default: 'personal'
  },
  reason: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  attachmentName: {
    type: String,
    trim: true
  },
  status: {
    type: String,
    enum: ['Pending', 'Approved', 'Rejected', 'Cancelled'],
    default: 'Pending',
    index: true
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    default: null
  },
  reviewedByName: {
    type: String,
    trim: true
  },
  reviewedAt: {
    type: Date,
    default: null
  },
  decisionComments: {
    type: String,
    trim: true,
    maxlength: 500
  }
}, { timestamps: true });

PermissionRequestSchema.index({ department: 1, status: 1, date: -1 });
PermissionRequestSchema.index({ employee: 1, date: -1 });

module.exports = mongoose.model('PermissionRequest', PermissionRequestSchema);
