const mongoose = require('mongoose');

const WorkDocumentSchema = new mongoose.Schema({
  docId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  title:       { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, default: '', maxlength: 1000 },
  department:  { type: String, required: true, index: true },
  project:     { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
  uploadedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  fileName:    { type: String, required: true, trim: true },
  mimeType:    { type: String, default: 'application/octet-stream' },
  sizeBytes:   { type: Number, default: 0, min: 0 },
  storagePath: { type: String, default: null },
  visibility: {
    type: String,
    enum: ['private', 'department', 'organization'],
    default: 'department',
    index: true
  },
  allowedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Employee' }],
  version:      { type: Number, default: 1, min: 1 },
  versions: [{
    version:     { type: Number, required: true },
    fileName:    { type: String, required: true },
    storagePath: { type: String },
    sizeBytes:   { type: Number, default: 0 },
    uploadedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
    uploadedAt:  { type: Date, default: Date.now }
  }]
}, { timestamps: true });

module.exports = mongoose.model('WorkDocument', WorkDocumentSchema);
