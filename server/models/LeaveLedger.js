const mongoose = require('mongoose');

const LeaveLedgerSchema = new mongoose.Schema({
  employee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true,
    index: true
  },
  leavePolicy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LeavePolicy',
    required: true,
    index: true
  },
  leaveType: {
    type: String,
    required: true,
    trim: true
  },
  year: {
    type: Number,
    required: true,
    index: true
  },
  transactionType: {
    type: String,
    enum: [
      'initial_entitlement',
      'monthly_accrual',
      'annual_accrual',
      'leave_consumption',
      'leave_reversal',
      'carry_forward',
      'manual_adjustment',
      'expiry'
    ],
    required: true,
    index: true
  },
  amount: {
    type: Number, // positive for credit, negative for debit
    required: true
  },
  balanceAfter: {
    type: Number,
    default: 0
  },
  leave: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Leave',
    sparse: true
  },
  reason: {
    type: String,
    required: true,
    trim: true
  },
  dedupKey: {
    type: String,
    sparse: true,
    unique: true
  },
  performedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee'
  },
  performedByName: {
    type: String,
    trim: true
  }
}, { timestamps: true });

LeaveLedgerSchema.index({ employee: 1, leavePolicy: 1, year: 1, createdAt: -1 });

// Enforce ledger immutability (Part A Item 7 & Phase 5 Final Hardening)
LeaveLedgerSchema.pre('updateOne', function (next) {
  next(new Error('LeaveLedger records are immutable. In-place updates are prohibited.'));
});
LeaveLedgerSchema.pre('updateMany', function (next) {
  next(new Error('LeaveLedger records are immutable. In-place updates are prohibited.'));
});
LeaveLedgerSchema.pre('findOneAndUpdate', function (next) {
  next(new Error('LeaveLedger records are immutable. In-place updates are prohibited.'));
});
LeaveLedgerSchema.pre('deleteOne', function (next) {
  next(new Error('LeaveLedger records are immutable. Deletions are prohibited.'));
});
LeaveLedgerSchema.pre('deleteMany', function (next) {
  next(new Error('LeaveLedger records are immutable. Deletions are prohibited.'));
});
LeaveLedgerSchema.pre('findOneAndDelete', function (next) {
  next(new Error('LeaveLedger records are immutable. Deletions are prohibited.'));
});

module.exports = mongoose.model('LeaveLedger', LeaveLedgerSchema);

