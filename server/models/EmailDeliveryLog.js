const mongoose = require('mongoose');

const EmailDeliveryLogSchema = new mongoose.Schema({
  deliveryId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  alertRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ManagerActivityAlert',
    default: null,
    index: true
  },
  recipientEmail: {
    type: String,
    required: true,
    lowercase: true,
    trim: true
  },
  recipientRole: {
    type: String,
    enum: ['manager', 'admin'],
    default: 'manager'
  },
  department: {
    type: String,
    index: true
  },
  subject: { type: String, required: true },
  templateName: { type: String, default: 'inactivity_alert' },
  status: {
    type: String,
    enum: ['PENDING', 'DELIVERED', 'FAILED', 'SKIPPED_UNVERIFIED', 'SIMULATED'],
    default: 'PENDING',
    index: true
  },
  attemptCount: { type: Number, default: 0 },
  maxAttempts: { type: Number, default: 2 },
  providerResponse: { type: String, default: null },
  messageId: { type: String, default: null },
  errorMessage: { type: String, default: null },
  lastAttemptAt: { type: Date, default: null },
  deliveredAt: { type: Date, default: null }
}, { timestamps: true });

EmailDeliveryLogSchema.index({ department: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('EmailDeliveryLog', EmailDeliveryLogSchema);
