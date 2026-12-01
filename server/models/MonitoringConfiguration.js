const mongoose = require('mongoose');

const MonitoringConfigurationSchema = new mongoose.Schema({
  department: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  inactivityThresholdSeconds: {
    type: Number,
    default: 300,
    min: 10
  },
  heartbeatIntervalSeconds: {
    type: Number,
    default: 30,
    min: 5
  },
  heartbeatTimeoutSeconds: {
    type: Number,
    default: 90,
    min: 15
  },
  alertCooldownMinutes: {
    type: Number,
    default: 15,
    min: 1
  },
  repeatedEventThreshold: {
    type: Number,
    default: 5,
    min: 2
  },
  adminEscalationAfterMinutes: {
    type: Number,
    default: 30,
    min: 5
  },
  retentionDays: {
    type: Number,
    default: 90,
    min: 7
  },
  emailAlertsEnabled: {
    type: Boolean,
    default: true
  },
  adminEscalationEmails: [{ type: String, lowercase: true, trim: true }],
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    default: null
  }
}, { timestamps: true });

module.exports = mongoose.model('MonitoringConfiguration', MonitoringConfigurationSchema);
