# EmpMonitor Database Backup & Disaster Recovery Guide

## 1. Overview & Service Level Objectives

This document establishes the official backup, integrity verification, and disaster recovery procedures for the **Smart Workforce Management System (EmpMonitor)** database (`mongodb://localhost:27017/emp-monitor`).

### Proposed Operational Targets
> [!NOTE]
> The Recovery Point Objective (RPO) and Recovery Time Objective (RTO) below are defined as **proposed architectural targets** for production deployment planning, not verified SLA guarantees:
- **Proposed RPO (Recovery Point Objective):** $\le 1\text{ hour}$ (via automated daily mongodump archives combined with MongoDB replica set oplog retention).
- **Proposed RTO (Recovery Time Objective):** $\le 15\text{ minutes}$ (target duration for full restore from compressed archive into a clean MongoDB instance).

---

## 2. Backup Architecture & Automation

### Backup Command
Automated backups are generated using the project script:
```bash
./scripts/backup_production.sh
```

### Technical Workflow
1. **Archive Generation:** Runs `/opt/homebrew/bin/mongodump --uri="mongodb://localhost:27017/emp-monitor" --archive="..." --gzip`.
2. **Integrity Check:** Executes `gzip -t <archive>` immediately after creation to detect bitrot or write truncation.
3. **Cryptographic Checksum:** Generates a SHA256 checksum file (`<archive>.sha256`) using `shasum -a 256`.
4. **Credential Safety:** The backup script relies on environment variables (`MONGO_URI`) and never prints sensitive credentials to standard output or log streams.

### Backup Retention Schedule (Recommendation)
| Tier | Frequency | Retention Period | Storage Location |
| :--- | :--- | :--- | :--- |
| **Hourly Oplog** | Continuous | 72 hours | Local fast SSD |
| **Daily Full** | 02:00 UTC Daily | 30 days | Encrypted Object Storage (S3/GCS) |
| **Monthly Snapshot**| 1st of every month | 365 days (1 year) | Cold Archival Storage (Glacier) |

---

## 3. Disaster Recovery & Restoration Procedures

### Strict Safety Rule
> [!CAUTION]
> Direct in-place restorations to the production database `emp-monitor` are strictly blocked by recovery harnesses to prevent catastrophic data overwrite. All test restorations must execute against the isolated test database `emp-monitor-audit-test`.

### Isolated Test Restoration Command
```bash
./scripts/restore_isolated_test.sh database/backups/<backup_file_name>.gz
```

### Step-by-Step Restoration Workflow
1. **Checksum Verification:**
   ```bash
   cd database/backups
   shasum -a 256 -c <backup_file_name>.gz.sha256
   ```
2. **Gzip Structural Verification:**
   ```bash
   gzip -t <backup_file_name>.gz
   ```
3. **Namespace Remapping:**
   The restore tool remaps namespaces from `emp-monitor.*` to `emp-monitor-audit-test.*`:
   ```bash
   mongorestore \
     --uri="mongodb://localhost:27017/emp-monitor-audit-test" \
     --archive="<backup_file_name>.gz" \
     --gzip \
     --drop \
     --nsInclude="emp-monitor.*" \
     --nsFrom="emp-monitor.*" \
     --nsTo="emp-monitor-audit-test.*"
   ```
4. **Post-Restoration Audit:**
   Verify document counts in the restored database match the source baseline:
   - Activities: ~4,446,669
   - Employees: ~20,563
   - Tasks: ~717,470
   - Projects: ~71,792

---

## 4. Verification & Validation Checklist

Before declaring a backup operational:
- [x] Checksum matches recorded SHA256.
- [x] Archive passes `gzip -t` verification.
- [x] Isolated test database restores cleanly without errors.
- [x] Zero mutations occur on the live production database (`emp-monitor`).
