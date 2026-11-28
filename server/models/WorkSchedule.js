const mongoose = require('mongoose');

const WorkScheduleSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    default: 'Standard Enterprise Schedule'
  },
  employee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    sparse: true
  },
  department: {
    type: String,
    trim: true,
    sparse: true
  },
  isDefault: {
    type: Boolean,
    default: false
  },
  workingDays: {
    type: [Number], // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
    default: [1, 2, 3, 4, 5]
  },
  expectedStartTime: {
    type: String, // HH:mm format, e.g. "09:00"
    required: true,
    default: '09:00'
  },
  expectedEndTime: {
    type: String, // HH:mm format, e.g. "17:00"
    required: true,
    default: '17:00'
  },
  gracePeriodMinutes: {
    type: Number,
    default: 15
  },
  expectedWorkingMinutes: {
    type: Number,
    default: 480 // 8 hours
  },
  expectedBreakMinutes: {
    type: Number,
    default: 60 // 1 hour
  },
  flexibleHours: {
    type: Boolean,
    default: false
  },
  isOvernight: {
    type: Boolean,
    default: false // Set true when shift crosses midnight (Part A Item 5)
  },
  active: {
    type: Boolean,
    default: true
  }
}, { timestamps: true });

// Ensure fast lookup by employee, department, or default
WorkScheduleSchema.index({ employee: 1, active: 1 });
WorkScheduleSchema.index({ department: 1, active: 1 });
WorkScheduleSchema.index({ isDefault: 1, active: 1 });

module.exports = mongoose.model('WorkSchedule', WorkScheduleSchema);

