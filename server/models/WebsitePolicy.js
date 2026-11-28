const mongoose = require('mongoose');

const WebsitePolicySchema = new mongoose.Schema({
  domain: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  category: {
    type: String,
    enum: ['PRODUCTIVE', 'NON_PRODUCTIVE', 'NEUTRAL', 'BLOCKED_BY_POLICY'],
    default: 'NEUTRAL',
    required: true
  },
  thresholdSeconds: {
    type: Number,
    default: 300 // default 5 minutes
  },
  alertThresholdMinutes: {
    type: [Number],
    default: [1, 5, 10, 15] // 1m record, 5m first notif, 10m repeated warning, 15m admin alert
  },
  isEnabled: {
    type: Boolean,
    default: true
  },
  notes: {
    type: String,
    trim: true
  },
  createdBy: {
    type: String,
    default: 'System Policy Engine'
  },
  updatedBy: {
    type: String
  }
}, { timestamps: true });

module.exports = mongoose.model('WebsitePolicy', WebsitePolicySchema);

