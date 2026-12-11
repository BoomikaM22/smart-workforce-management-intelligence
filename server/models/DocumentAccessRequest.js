const mongoose = require('mongoose');

const DocumentAccessRequestSchema = new mongoose.Schema({
  requestId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  document:    { type: mongoose.Schema.Types.ObjectId, ref: 'WorkDocument', required: true, index: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
  department:  { type: String, required: true, index: true },
  reason:      { type: String, default: '', maxlength: 500 },
  status: {
    type: String,
    enum: ['PENDING', 'APPROVED', 'REJECTED', 'REVOKED'],
    default: 'PENDING',
    index: true
  },
  reviewedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  reviewedAt:  { type: Date, default: null },
  expiresAt:   { type: Date, default: null },
  reviewNotes: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('DocumentAccessRequest', DocumentAccessRequestSchema);
