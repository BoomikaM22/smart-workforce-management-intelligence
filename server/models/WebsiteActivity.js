const mongoose = require('mongoose');

const WebsiteActivitySchema = new mongoose.Schema({
  employee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: false,
    index: true
  },
  employeeName: {
    type: String,
    trim: true
  },
  employeeEmail: {
    type: String,
    lowercase: true,
    trim: true
  },
  employeeExternalId: {
    type: String,
    trim: true,
    index: true
  },
  department: {
    type: String,
    default: 'General'
  },
  domain: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    index: true
  },
  category: {
    type: String,
    enum: ['PRODUCTIVE', 'NON_PRODUCTIVE', 'NEUTRAL', 'BLOCKED_BY_POLICY'],
    default: 'NEUTRAL',
    index: true
  },
  eventType: {
    type: String,
    enum: [
      'tab_switch_away',
      'tab_switch_back',
      'domain_open',
      'domain_active',
      'domain_leave',
      'window_blur',
      'window_focus'
    ],
    default: 'domain_active'
  },
  startedAt: {
    type: Date,
    default: Date.now,
    required: true,
    index: true
  },
  endedAt: {
    type: Date,
    default: Date.now
  },
  durationSeconds: {
    type: Number,
    default: 0,
    min: 0
  },
  monitoringSource: {
    type: String,
    enum: ['browser_extension', 'client_agent', 'workstation_service'],
    default: 'browser_extension'
  },
  monitoringConsent: {
    type: Boolean,
    default: true
  },
  isHistorical: {
    type: Boolean,
    default: false
  },
  // Threshold & Alert tracking
  thresholdExceeded: {
    type: Boolean,
    default: false
  },
  thresholdLevelMinutes: {
    type: Number,
    default: 0
  },
  notificationSent: {
    type: Boolean,
    default: false
  },
  notificationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'NotificationLog'
  },
  // Employee Explanation for activity (Section 5 & 10)
  explanation: {
    type: String,
    trim: true
  },
  explanationStatus: {
    type: String,
    enum: ['none', 'pending', 'approved', 'rejected'],
    default: 'none'
  },
  explanationSubmittedAt: {
    type: Date
  },
  reviewedBy: {
    type: String
  },
  reviewNotes: {
    type: String
  }
}, { timestamps: true });

// Compound Indexes for fast aggregation without write overhead
WebsiteActivitySchema.index({ employee: 1, startedAt: -1 });
WebsiteActivitySchema.index({ category: 1, startedAt: -1 });
WebsiteActivitySchema.index({ domain: 1, startedAt: -1 });
WebsiteActivitySchema.index({ employeeExternalId: 1, startedAt: -1 });

module.exports = mongoose.model('WebsiteActivity', WebsiteActivitySchema);

