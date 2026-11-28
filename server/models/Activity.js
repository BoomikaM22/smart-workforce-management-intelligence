const mongoose = require('mongoose');

const ActivitySchema = new mongoose.Schema({
  employee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true,
  },
  employeeName: { type: String },

  type: {
    type: String,
    enum: ['login','logout','task','complete','upload','break','alert','warn'],
    required: true,
  },

  message:    { type: String, required: true },
  metadata:   { type: mongoose.Schema.Types.Mixed },
  ipAddress:  { type: String },

}, { timestamps: true });

// Index for fast time-based queries
ActivitySchema.index({ createdAt: -1 });
ActivitySchema.index({ employee: 1, createdAt: -1 });

module.exports = mongoose.model('Activity', ActivitySchema);