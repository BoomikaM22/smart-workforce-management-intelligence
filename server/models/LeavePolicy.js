const mongoose = require('mongoose');

const LeavePolicySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  code: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    trim: true
  },
  description: {
    type: String,
    trim: true
  },
  annualEntitlement: {
    type: Number,
    required: true,
    min: 0,
    default: 0
  },
  accrualFrequency: {
    type: String,
    enum: ['annual', 'monthly', 'quarterly', 'none'],
    default: 'annual'
  },
  carryForwardLimit: {
    type: Number,
    min: 0,
    default: 0
  },
  maxConsecutiveDays: {
    type: Number,
    min: 1,
    default: 14
  },
  eligibility: {
    type: String,
    enum: ['all', 'confirmed_only', 'department_specific'],
    default: 'all'
  },
  allowedDepartments: [{
    type: String,
    trim: true
  }],
  probationRestricted: {
    type: Boolean,
    default: false
  },
  isPaid: {
    type: Boolean,
    default: true
  },
  requiresAttachment: {
    type: Boolean,
    default: false
  },
  attachmentMinDays: {
    type: Number,
    default: 2
  },
  leaveYearStart: {
    type: String,
    default: '01-01' // MM-DD
  },
  leaveYearEnd: {
    type: String,
    default: '12-31' // MM-DD
  },
  approvalLevels: [{
    type: String,
    enum: ['Reporting Manager', 'Department Manager', 'HR', 'Administrator']
  }],
  allowCancellation: {
    type: Boolean,
    default: true
  },
  allowPastCancellation: {
    type: Boolean,
    default: false
  },
  cancellationNoticeDays: {
    type: Number,
    default: 0
  },
  allowHalfDay: {
    type: Boolean,
    default: true
  },
  allowNegativeBalance: {
    type: Boolean,
    default: false
  },
  maxNegativeBalance: {
    type: Number,
    min: 0,
    default: 0
  },
  active: {
    type: Boolean,
    default: false // Inactive until administrator explicitly reviews and activates (Part A Item 1)
  },
  configuredBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee'
  }
}, { timestamps: true });

module.exports = mongoose.model('LeavePolicy', LeavePolicySchema);

