const mongoose = require('mongoose');

const ApprovalHistorySchema = new mongoose.Schema({
  level: {
    type: String,
    enum: ['Reporting Manager', 'Department Manager', 'HR', 'Administrator'],
    required: true
  },
  approver: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee'
  },
  approverName: {
    type: String,
    trim: true
  },
  approverRole: {
    type: String,
    trim: true
  },
  action: {
    type: String,
    enum: ['Approved', 'Rejected', 'Info_Requested'],
    required: true
  },
  comments: {
    type: String,
    trim: true
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
}, { _id: true });

const LeaveSchema = new mongoose.Schema({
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
    default: 'General',
    index: true
  },
  leavePolicy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LeavePolicy'
  },
  leaveType: {
    type: String,
    required: true,
    trim: true,
    index: true
  },
  startDate: {
    type: Date,
    required: true,
    index: true
  },
  endDate: {
    type: Date,
    required: true,
    index: true
  },
  days: {
    type: Number,
    required: true,
    min: 0.5,
    default: 1
  },
  isHalfDay: {
    type: Boolean,
    default: false
  },
  halfDayType: {
    type: String,
    enum: ['first_half', 'second_half', null],
    default: null
  },
  crossYearSplit: [{
    year: { type: Number, required: true },
    days: { type: Number, required: true }
  }],
  cancellationReason: {
    type: String,
    trim: true
  },
  cancelledAt: {
    type: Date
  },
  reason: {
    type: String,
    required: true,
    trim: true
  },
  status: {
    type: String,
    enum: ['Pending', 'Approved', 'Rejected', 'Cancelled', 'Info_Requested'],
    default: 'Pending',
    index: true
  },
  attachmentUrl: {
    type: String,
    trim: true
  },
  attachmentName: {
    type: String,
    trim: true
  },
  approvalWorkflow: {
    requiredLevels: [{
      type: String,
      enum: ['Reporting Manager', 'Department Manager', 'HR', 'Administrator']
    }],
    currentLevelIndex: {
      type: Number,
      default: 0
    }
  },
  approvalHistory: [ApprovalHistorySchema],
  consumptionTransaction: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LeaveLedger'
  },
  reversalTransaction: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LeaveLedger'
  },
  reviewedBy: {
    type: String,
    trim: true
  },
  reviewedAt: {
    type: Date
  },
  comments: {
    type: String,
    trim: true
  }
}, { timestamps: true });

LeaveSchema.index({ employee: 1, startDate: 1, endDate: 1 });
LeaveSchema.index({ status: 1, department: 1 });

module.exports = mongoose.model('Leave', LeaveSchema);
