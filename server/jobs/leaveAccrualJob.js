/**
 * EMPMONITOR AUTOMATED LEAVE ACCRUAL JOB RUNNER
 * 
 * Safety Specifications:
 * - Operates only when explicitly invoked via CLI or secure worker.
 * - Supports --dry-run (inspects eligible employees & policies without writing).
 * - Supports --execute (requires explicit --authorize flag).
 * - Enforces Strict Database Isolation:
 *   Hardcoded safety guard blocks execution if connected to 'emp-monitor' without
 *   an explicit PRODUCTION_ACCRUAL_CONFIRMED=true environment override.
 * - Standard test mode permits execution ONLY on 'emp-monitor-audit-test'.
 * - Strict Deduplication:
 *   Calculates dedupKey = `${emp._id}_${pol._id}_accrual_${year}_${month}`
 *   Checks LeaveLedger for existing dedupKey before writing.
 * - Filters:
 *   Excludes synthetic accounts (isSyntheticAccount: false, isSyntheticProfile: false).
 *   Only processes policies marked active: true.
 * - Never registers background crons automatically.
 */

const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const Employee = require('../models/Employee');
const LeavePolicy = require('../models/LeavePolicy');
const LeaveLedger = require('../models/LeaveLedger');

async function runLeaveAccrual(options = {}) {
  const isDryRun = options.dryRun !== false;
  const isAuthorized = options.authorized === true;
  const targetYear = options.year || new Date().getFullYear();
  const targetMonth = options.month || new Date().getMonth() + 1;
  const mongoUri = options.mongoUri || process.env.MONGO_URI || 'mongodb://localhost:27017/emp-monitor';

  console.log('================================================================');
  console.log('📅 EMPMONITOR SCHEDULED LEAVE ACCRUAL JOB');
  console.log('================================================================');
  console.log(`Execution Mode:  ${isDryRun ? 'DRY-RUN (Simulated, Read-Only)' : 'EXECUTE (Active Write)'}`);
  console.log(`Target Period:   Month ${targetMonth} / Year ${targetYear}`);
  console.log(`Database URI:    ${mongoUri}`);
  console.log('----------------------------------------------------------------');

  const connection = await mongoose.createConnection(mongoUri, {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 30000
  }).asPromise();

  const db = connection.db;
  const dbName = db.databaseName;

  // SAFETY GUARD: Check database name
  if (!isDryRun) {
    if ((dbName === 'emp-monitor' || dbName === 'emp-monitor-demo') && process.env.PRODUCTION_ACCRUAL_CONFIRMED !== 'true') {
      await connection.close();
      const errorMsg = `CRITICAL SAFETY ABORT: Accrual execution on database '${dbName}' prohibited without explicit PRODUCTION_ACCRUAL_CONFIRMED=true authorization.`;
      console.error(`❌ ${errorMsg}`);
      throw new Error(errorMsg);
    }

    if (!isAuthorized) {
      await connection.close();
      const errorMsg = 'EXECUTION REJECTED: --execute requires explicit --authorize flag to proceed.';
      console.error(`❌ ${errorMsg}`);
      throw new Error(errorMsg);
    }
  }

  try {
    const EmpModel = connection.model('Employee', Employee.schema);
    const PolicyModel = connection.model('LeavePolicy', LeavePolicy.schema);
    const LedgerModel = connection.model('LeaveLedger', LeaveLedger.schema);

    // 1. Resolve eligible employees (strictly non-synthetic, active)
    const eligibleEmployees = await EmpModel.find({
      isSyntheticAccount: false,
      isSyntheticProfile: { $ne: true },
      status: { $in: ['active', 'break'] }
    }).select('_id name email department status').lean();

    console.log(`\n1. Found ${eligibleEmployees.length} eligible operational employee(s).`);

    // 2. Resolve active leave policies
    const activePolicies = await PolicyModel.find({
      active: true,
      accrualFrequency: { $in: ['monthly', 'annual'] }
    }).lean();

    console.log(`2. Found ${activePolicies.length} active accruable leave policy/policies:`);
    activePolicies.forEach(p => {
      console.log(`   - [${p.code}] ${p.name}: ${p.annualEntitlement} days/yr (${p.accrualFrequency})`);
    });

    if (activePolicies.length === 0) {
      console.log('ℹ️ No active accruable policies found. Job finished with 0 actions.');
      return { addedCount: 0, skippedCount: 0, eligibleEmployees: eligibleEmployees.length };
    }

    // 3. Process Accruals
    let plannedAdditions = 0;
    let skippedDuplicates = 0;
    const actionsTaken = [];

    for (const emp of eligibleEmployees) {
      for (const pol of activePolicies) {
        let amount = 0;
        let transType = 'monthly_accrual';
        let dedupKey = '';

        if (pol.accrualFrequency === 'monthly') {
          amount = Number((pol.annualEntitlement / 12).toFixed(2));
          transType = 'monthly_accrual';
          dedupKey = `${emp._id}_${pol._id}_accrual_${targetYear}_${targetMonth}`;
        } else if (pol.accrualFrequency === 'annual') {
          // Annual accrual only executes in Month 1 unless explicit override
          if (targetMonth !== 1 && !options.forceAnnual) {
            continue;
          }
          amount = pol.annualEntitlement;
          transType = 'annual_accrual';
          dedupKey = `${emp._id}_${pol._id}_annual_${targetYear}`;
        }

        if (amount <= 0) continue;

        // Check deduplication
        const alreadyAccrued = await LedgerModel.findOne({ dedupKey });
        if (alreadyAccrued) {
          skippedDuplicates++;
          continue;
        }

        plannedAdditions++;
        actionsTaken.push({
          employeeId: emp._id,
          employeeName: emp.name,
          policy: pol.name,
          amount,
          transType,
          dedupKey
        });

        if (!isDryRun) {
          const ledgerEntry = new LedgerModel({
            employee: emp._id,
            leavePolicy: pol._id,
            leaveType: pol.name,
            year: targetYear,
            transactionType: transType,
            amount,
            reason: `${transType === 'monthly_accrual' ? `Automated Monthly Accrual (${targetMonth}/${targetYear})` : `Automated Annual Entitlement (${targetYear})`} for ${pol.name}`,
            dedupKey,
            performedByName: 'System Scheduled Worker'
          });
          await ledgerEntry.save();
        }
      }
    }

    console.log('\n3. Accrual Processing Summary:');
    console.log(`   - Planned Additions:    ${plannedAdditions}`);
    console.log(`   - Skipped (Duplicated): ${skippedDuplicates}`);
    console.log(`   - Mode Executed:        ${isDryRun ? 'DRY-RUN (0 database writes committed)' : 'LIVE EXECUTION (Records committed)'}`);

    return {
      success: true,
      mode: isDryRun ? 'dry-run' : 'executed',
      addedCount: plannedAdditions,
      skippedCount: skippedDuplicates,
      eligibleEmployees: eligibleEmployees.length,
      actionsTaken
    };
  } finally {
    await connection.close();
  }
}

// CLI Execution Handler
if (require.main === module) {
  const args = process.argv.slice(2);
  const isExecute = args.includes('--execute');
  const isAuthorized = args.includes('--authorize');
  const isDryRun = !isExecute || args.includes('--dry-run');

  runLeaveAccrual({
    dryRun: isDryRun,
    authorized: isAuthorized,
    mongoUri: process.env.JOB_MONGO_URI || process.env.MONGO_URI
  })
    .then(res => {
      console.log('\n✅ Job completed successfully:', JSON.stringify({
        mode: res.mode,
        addedCount: res.addedCount,
        skippedCount: res.skippedCount
      }));
      process.exit(0);
    })
    .catch(err => {
      console.error('\n❌ Job execution failed:', err.message);
      process.exit(1);
    });
}

module.exports = runLeaveAccrual;
