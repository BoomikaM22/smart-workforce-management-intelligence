const mongoose = require('mongoose');

const TaskSchema = new mongoose.Schema({
  title:       { type: String, required: true, trim: true },
  description: { type: String },

  assignedTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true,
  },

  assignedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
  },

  priority: {
    type: String,
    enum: ['low', 'medium', 'high'],
    default: 'medium',
  },

  status: {
    type: String,
    enum: ['pending', 'in-progress', 'submitted', 'accepted', 'on-hold', 'reopened', 'completed', 'overdue'],
    default: 'pending',
  },

  dueDate:       { type: Date },
  completedAt:   { type: Date },
  department:    { type: String },
  externalId:    { type: String, unique: true, sparse: true },

  // Phase 3 Machine Learning Inference Overlay
  plannedHours:       { type: Number, min: 0 },
  project:            { type: String, trim: true },
  isContainer:        { type: Boolean, default: false },
  mlPredictedHours:   { type: Number },
  mlPlanningWindow:   [{ type: Number }],
  mlPredictionModel:  { type: String },

  // Phase 4 Smart Task Assignment & Audit History
  requiredSkills:     [{ type: String, trim: true }],
  assignmentHistory:  [{
    employeeId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
    employeeName:   { type: String },
    assignedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
    assignedByName: { type: String },
    mode:           { type: String, enum: ['smart_recommended', 'manager_override', 'manual', 'approved'], default: 'manual' },
    score:          { type: Number },
    reason:         { type: String },
    timestamp:      { type: Date, default: Date.now },
  }],
  workSubmissions: [{
    submittedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
    summary:       { type: String, required: true, trim: true },
    artifactUrl:   { type: String, trim: true },
    submittedAt:   { type: Date, default: Date.now },
    reviewStatus:  { type: String, enum: ['pending_review', 'accepted', 'reopened'], default: 'pending_review' },
    reviewedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    reviewNotes:   { type: String, default: '' },
    reviewedAt:    { type: Date, default: null }
  }],
}, { timestamps: true });

TaskSchema.index({ assignedTo: 1, status: 1 });
TaskSchema.index({ department: 1, status: 1 });
TaskSchema.index({ project: 1 });

// Auto-mark overdue
TaskSchema.pre('save', function (next) {
  if (this.dueDate && new Date() > this.dueDate && this.status === 'pending') {
    this.status = 'overdue';
  }
  next();
});

module.exports = mongoose.model('Task', TaskSchema);