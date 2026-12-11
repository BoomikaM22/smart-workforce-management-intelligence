const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');

const EmployeeSchema = new mongoose.Schema({
  name:             { type: String, required: true, trim: true },
  email:            { type: String, required: true, unique: true, lowercase: true },
  password:         { type: String, default: 'emp123456' },
  phone:            { type: String },
  role:             { type: String, required: true },
  department:       { type: String, required: true },
  salary:           { type: Number },
  joiningDate:      { type: Date, default: Date.now },

  status: {
    type: String,
    enum: ['active', 'inactive', 'break', 'disabled', 'terminated'],
    default: 'inactive',
  },

  productivityScore: { type: Number, default: 0, min: 0, max: 100 },
  tasksAssigned:     { type: Number, default: 0 },
  tasksDone:         { type: Number, default: 0 },
  loginTime:         { type: String },
  lastSeen:          { type: Date, default: Date.now },
  totalLoginHours:      { type: Number, default: 0 },
  totalLoggedWorkHours: { type: Number, default: 0 },
  declarationsLogged:   { type: Number, default: 0 },

  isAdmin:   { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },

  // External / Dataset tracking
  externalId:          { type: String, sparse: true, index: true },
  employeeIdCode:      { type: String, unique: true, sparse: true, index: true },
  designation:         { type: String, trim: true },
  reportingManager:    { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  reportingManagerName:{ type: String, trim: true },
  isDemoAccount:       { type: Boolean, default: false, index: true },
  teamId:              { type: String },
  sourceDataset:       { type: String },
  isSyntheticProfile:  { type: Boolean, default: false },
  isSyntheticAccount:  { type: Boolean, default: false },
  accountSource:       { type: String, default: 'INTERNAL' }, // 'INTERNAL' or 'GRYZZLY_DEMO'
  mustChangePassword:  { type: Boolean, default: false },
  tempPasswordExpiry:  { type: Date },

  // Monitoring Consent & Verification (Condition 1 & 11)
  monitoringConsent:   { type: Boolean, default: false },
  monitoringConsentAt: { type: Date },
  isEmailVerified:     { type: Boolean, default: false },

  // Stage 3 Onboarding Activation & Password Reset Tokens (SHA-256 hashes only)
  activationTokenHash:      { type: String, default: null },
  activationTokenExpiresAt: { type: Date, default: null },
  activatedAt:              { type: Date, default: null },
  passwordResetTokenHash:   { type: String, default: null },
  passwordResetExpiresAt:   { type: Date, default: null },

  // Phase 3 Dual-Token Session Security
  refreshTokenVersion: { type: Number, default: 0 },
  refreshTokens: [{
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    userAgent: { type: String },
    ipAddress: { type: String },
    createdAt: { type: Date, default: Date.now },
    isConsumed: { type: Boolean, default: false },
    consumedAt: { type: Date },
    replacementToken: { type: String },
    replacementHash: { type: String }
  }],

  // Phase 4 Smart Task Assignment Competencies & Capacity
  skills:              [{ type: String, trim: true }],
  competencyLevel:     { type: String, enum: ['junior', 'mid', 'senior', 'lead'], default: 'mid' },
  maxConcurrentTasks:  { type: Number, default: 5, min: 1 },
}, { timestamps: true });

EmployeeSchema.index({ department: 1, status: 1 });
EmployeeSchema.index({ skills: 1 });

// Hash password before save
EmployeeSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// Compare password (supports bcrypt hash and legacy plaintext during migration)
EmployeeSchema.methods.matchPassword = async function (entered) {
  if (this.password && !this.password.startsWith('$2')) {
    return entered === this.password;
  }
  return bcrypt.compare(entered, this.password);
};

// Calculate productivity score
EmployeeSchema.methods.calcProductivity = function () {
  const taskScore  = this.tasksAssigned ? (this.tasksDone / this.tasksAssigned) * 50 : 0;
  const hoursScore = Math.min(this.totalLoginHours / 8, 1) * 30;
  const statusScore = this.status === 'active' ? 20 : this.status === 'break' ? 10 : 0;
  this.productivityScore = Math.round(taskScore + hoursScore + statusScore);
  return this.productivityScore;
};

module.exports = mongoose.model('Employee', EmployeeSchema);
