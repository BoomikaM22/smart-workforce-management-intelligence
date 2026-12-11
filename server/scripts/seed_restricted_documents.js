/**
 * Idempotent seed script: adds 15 restricted (private) manager documents
 * with brief content files in server/private_uploads/.
 * Employees must request access and receive manager approval before reading/downloading.
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const WorkDocument = require('../models/WorkDocument');
const { assertSafeSeedDb } = require('./assertSafeSeedDb');

const PRIVATE_UPLOAD_DIR = path.resolve(__dirname, '../private_uploads');

const ENGINEERING_DOCS = [
  {
    docId: 'DOC-ENG-101',
    title: 'Q4 Engineering Architecture Blueprint',
    description: 'Core system architecture notes for manager-approved engineering access.',
    fileName: 'q4_architecture_blueprint.txt',
    content: 'Q4 Engineering Architecture Blueprint: Service boundaries, API gateway routing, and MongoDB indexing guidelines.'
  },
  {
    docId: 'DOC-ENG-102',
    title: 'Production Deployment Runbook',
    description: 'Step-by-step release checklist and rollback procedures.',
    fileName: 'production_deployment_runbook.txt',
    content: 'Production Deployment Runbook: Pre-flight checks, zero-downtime rollout, and health verification.'
  },
  {
    docId: 'DOC-ENG-103',
    title: 'API Security & Token Policy',
    description: 'JWT rotation, RBAC guard rules, and endpoint rate limits.',
    fileName: 'api_security_policy.txt',
    content: 'API Security Policy: Short-lived access tokens, refresh rotation, and strict role verification.'
  },
  {
    docId: 'DOC-ENG-104',
    title: 'Database Migration Checklist',
    description: 'Schema validation and backup steps prior to production migrations.',
    fileName: 'db_migration_checklist.txt',
    content: 'Database Migration Checklist: Snapshot backup, dry-run validation, and post-migration index check.'
  },
  {
    docId: 'DOC-ENG-105',
    title: 'Incident Escalation Matrix',
    description: 'On-call escalation tiers and incident response SLA notes.',
    fileName: 'incident_escalation_matrix.txt',
    content: 'Incident Escalation Matrix: Sev-1 15m response, Sev-2 1h response, manager notification protocol.'
  },
  {
    docId: 'DOC-ENG-106',
    title: 'ML Anomaly Threshold Specification',
    description: 'Isolation Forest feature weights and drift thresholds.',
    fileName: 'ml_anomaly_spec.txt',
    content: 'ML Anomaly Spec: Feature scaling, contamination ratio 0.05, and alert threshold tuning.'
  },
  {
    docId: 'DOC-ENG-107',
    title: 'Frontend Performance Budget',
    description: 'Bundle size targets and Core Web Vitals baselines.',
    fileName: 'frontend_perf_budget.txt',
    content: 'Frontend Performance Budget: Main chunk under 350KB gzip, LCP under 2.5s.'
  },
  {
    docId: 'DOC-ENG-108',
    title: 'Sprint Retrospective Action Notes',
    description: 'Confidential team velocity review and blocker resolutions.',
    fileName: 'sprint_retro_notes.txt',
    content: 'Sprint Retro Notes: Improve PR turnaround time and automate regression checks.'
  },
  {
    docId: 'DOC-ENG-109',
    title: 'Client Data Handling Guidelines',
    description: 'PII masking, log redaction, and retention policy.',
    fileName: 'client_data_guidelines.txt',
    content: 'Data Handling Guidelines: Mask emails in telemetry logs and enforce 90-day archive retention.'
  },
  {
    docId: 'DOC-ENG-110',
    title: 'Disaster Recovery Drill Report',
    description: 'Recovery time objective (RTO) test findings.',
    fileName: 'dr_drill_report.txt',
    content: 'DR Drill Report: Backup restore verified in 18 minutes with full collection parity.'
  },
  {
    docId: 'DOC-ENG-111',
    title: 'Code Review Standards & Rubrics',
    description: 'Engineering review criteria for backend and React modules.',
    fileName: 'code_review_standards.txt',
    content: 'Code Review Standards: Require unit tests, clean error handling, and RBAC checks.'
  },
  {
    docId: 'DOC-ENG-112',
    title: 'Vendor API Integration Keys Note',
    description: 'Restricted integration reference for authorized engineers.',
    fileName: 'vendor_integration_note.txt',
    content: 'Vendor Integration Note: Configure sandbox keys via environment variables only.'
  }
];

const SALES_DOCS = [
  {
    docId: 'DOC-SLS-201',
    title: 'Enterprise Pricing Playbook',
    description: 'Confidential tier discounts and approval limits.',
    fileName: 'enterprise_pricing_playbook.txt',
    content: 'Enterprise Pricing Playbook: Volume discount tiers require manager sign-off above 15%.'
  },
  {
    docId: 'DOC-SLS-202',
    title: 'Q4 Strategic Account Pipeline',
    description: 'Restricted enterprise renewal and expansion forecast.',
    fileName: 'q4_account_pipeline.txt',
    content: 'Q4 Strategic Pipeline: Top 10 renewal targets and executive sponsor notes.'
  },
  {
    docId: 'DOC-SLS-203',
    title: 'Partner Commission Schedule',
    description: 'Channel partner commission tiers and payout terms.',
    fileName: 'partner_commission_schedule.txt',
    content: 'Partner Commission Schedule: Standard 12% referral rate, 18% certified reseller rate.'
  }
];

async function seedDocumentsForGroup(owner, department, items) {
  let created = 0;
  let skipped = 0;

  for (const item of items) {
    const existing = await WorkDocument.findOne({ docId: item.docId });
    if (existing) {
      skipped += 1;
      continue;
    }

    const storedName = `seed-${item.docId.toLowerCase()}-${Date.now()}.txt`;
    const fullPath = path.join(PRIVATE_UPLOAD_DIR, storedName);
    const buf = Buffer.from(item.content, 'utf8');
    fs.writeFileSync(fullPath, buf, { mode: 0o600 });

    await WorkDocument.create({
      docId: item.docId,
      title: item.title,
      description: item.description,
      department,
      uploadedBy: owner._id,
      fileName: item.fileName,
      mimeType: 'text/plain',
      sizeBytes: buf.length,
      storagePath: storedName,
      visibility: 'private',
      allowedUsers: [owner._id],
      version: 1,
      versions: [{
        version: 1,
        fileName: item.fileName,
        storagePath: storedName,
        sizeBytes: buf.length,
        uploadedBy: owner._id,
        uploadedAt: new Date()
      }]
    });
    created += 1;
  }

  return { created, skipped };
}

(async () => {
  try {
    const safeUri = assertSafeSeedDb(process.env.MONGO_URI);
    await mongoose.connect(safeUri);
    fs.mkdirSync(PRIVATE_UPLOAD_DIR, { recursive: true });

    const engMgr = await Employee.findOne({ email: 'eng.mgr@company.com' });
    const salesMgr = await Employee.findOne({ email: 'sales.mgr@company.com' });

    if (!engMgr) throw new Error('eng.mgr@company.com not found');
    if (!salesMgr) throw new Error('sales.mgr@company.com not found');

    const engRes = await seedDocumentsForGroup(engMgr, 'Engineering', ENGINEERING_DOCS);
    const salesRes = await seedDocumentsForGroup(salesMgr, 'Sales', SALES_DOCS);

    console.log('Engineering restricted docs:', engRes);
    console.log('Sales restricted docs:', salesRes);
    const total = await WorkDocument.countDocuments();
    console.log('Total WorkDocument count:', total);
  } catch (err) {
    console.error('Seed error:', err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
