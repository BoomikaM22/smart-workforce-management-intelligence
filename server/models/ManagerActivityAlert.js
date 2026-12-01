const mongoose = require('mongoose');

const ManagerActivityAlertSchema = new mongoose.Schema({
  alertId: {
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
  employeeName: { type: String, required: true },
  employeeIdCode: { type: String },
  department: {
    type: String,
    required: true,
    index: true
  },
  sessionId: { type: String },
  alertType: {
    type: String,
    enum: ['inactivity_threshold', 'connection_timeout', 'repeated_tab_switch', 'admin_escalation'],
    required: true,
    index: true
  },
  severity: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium'
  },
  status: {
    type: String,
    enum: ['PENDING', 'ACKNOWLEDGED', 'RESOLVED'],
    default: 'PENDING',
    index: true
  },
  awayDurationSeconds: { type: Number, default: 0 },
  thresholdSeconds: { type: Number, default: 300 },
  managerRecipientEmail: { type: String, lowercase: true, trim: true },
  escalatedToAdmin: { type: Boolean, default: false },
  cooldownKey: { type: String, index: true },
  acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  acknowledgedAt: { type: Date, default: null },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  resolvedAt: { type: Date, default: null },
  resolutionNotes: { type: String, default: null }
}, { timestamps: true });

ManagerActivityAlertSchema.index({ department: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('ManagerActivityAlert', ManagerActivityAlertSchema);
