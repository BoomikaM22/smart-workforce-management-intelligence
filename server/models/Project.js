const mongoose = require('mongoose');

const ProjectSchema = new mongoose.Schema({
  externalId:  { type: String, unique: true, sparse: true, index: true },
  name:        { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  department:  { type: String, default: 'Engineering', index: true },
  owner:       { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  status: {
    type: String,
    enum: ['active', 'planning', 'on-hold', 'completed', 'archived'],
    default: 'active',
    index: true
  },
  startDate:     { type: Date, default: null },
  dueDate:       { type: Date, default: null },
  sourceDataset: { type: String, default: 'INTERNAL' }
}, { timestamps: true, collection: 'projects' });

module.exports = mongoose.model('Project', ProjectSchema);
