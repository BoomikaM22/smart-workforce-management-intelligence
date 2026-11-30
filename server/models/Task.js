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
    enum: ['pending', 'in-progress', 'completed', 'overdue'],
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
}, { timestamps: true });

// Auto-mark overdue
TaskSchema.pre('save', function (next) {
  if (this.dueDate && new Date() > this.dueDate && this.status === 'pending') {
    this.status = 'overdue';
  }
  next();
});

module.exports = mongoose.model('Task', TaskSchema);