const mongoose = require('mongoose');

const ProposedActionSchema = new mongoose.Schema({
  taskId:                { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true },
  taskTitle:             { type: String, required: true },
  taskStatus:            { type: String },
  taskPriority:          { type: String },
  currentAssigneeId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  currentAssigneeName:   { type: String, default: 'Unassigned' },
  proposedAssigneeId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  proposedAssigneeName:  { type: String, required: true },
  suitabilityScore:      { type: Number, min: 0, max: 100 },
  predictedDurationHours:{ type: Number, default: null },
  plannedHours:          { type: Number, default: null },
  reason:                { type: String, required: true },
  expectedImprovement:   { type: String },
  taskUpdatedAtSnapshot: { type: Date },
  taskAssigneeSnapshot:  { type: String, default: null }
}, { _id: false });

const AgentProposalSchema = new mongoose.Schema({
  proposalId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true
  },
  creatorRole: {
    type: String,
    required: true
  },
  department: {
    type: String,
    required: true,
    index: true
  },
  proposalType: {
    type: String,
    enum: ['workload_rebalance', 'task_triage', 'reassignment'],
    required: true
  },
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },
  description: {
    type: String,
    maxlength: 2000
  },
  proposedActions: {
    type: [ProposedActionSchema],
    validate: {
      validator: (arr) => Array.isArray(arr) && arr.length > 0 && arr.length <= 15,
      message: 'Proposal must contain between 1 and 15 proposed actions.'
    }
  },
  recommendationReasons: [{ type: String }],
  modelPredictions: {
    mlAvailable:       { type: Boolean, default: false },
    durationModel:     { type: String, default: null },
    anomalyModel:      { type: String, default: null },
    notes:             { type: String, default: '' }
  },
  riskLevel: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium'
  },
  status: {
    type: String,
    enum: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'EXECUTING', 'EXECUTED', 'FAILED', 'EXPIRED'],
    default: 'PENDING_APPROVAL',
    index: true
  },
  approvedBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  approvedAt:      { type: Date, default: null },
  rejectedBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  rejectedAt:      { type: Date, default: null },
  rejectionReason: { type: String, default: null },
  executedBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  executedAt:      { type: Date, default: null },
  expiresAt: {
    type: Date,
    required: true,
    index: true
  },
  version: {
    type: Number,
    default: 1,
    min: 1
  },
  integrityHash: {
    type: String,
    required: true
  }
}, { timestamps: true });

AgentProposalSchema.index({ department: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('AgentProposal', AgentProposalSchema);
