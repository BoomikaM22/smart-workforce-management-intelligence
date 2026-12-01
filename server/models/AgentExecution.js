const mongoose = require('mongoose');

const ActionResultSchema = new mongoose.Schema({
  taskId:             { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true },
  taskTitle:          { type: String },
  status:             { type: String, enum: ['success', 'failed', 'skipped'], required: true },
  previousAssigneeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  newAssigneeId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  error:              { type: String, default: null }
}, { _id: false });

const AgentExecutionSchema = new mongoose.Schema({
  executionId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  proposalId: {
    type: String,
    required: true,
    index: true
  },
  proposalRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AgentProposal',
    required: true
  },
  initiatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true
  },
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true
  },
  department: {
    type: String,
    required: true,
    index: true
  },
  executionStatus: {
    type: String,
    enum: ['EXECUTING', 'EXECUTED', 'PARTIAL', 'FAILED'],
    default: 'EXECUTING',
    index: true
  },
  actionResults: [ActionResultSchema],
  failureReason:        { type: String, default: null },
  executionStartedAt:   { type: Date, default: Date.now },
  executionCompletedAt: { type: Date, default: null }
}, { timestamps: true });

AgentExecutionSchema.index({ department: 1, createdAt: -1 });

module.exports = mongoose.model('AgentExecution', AgentExecutionSchema);
