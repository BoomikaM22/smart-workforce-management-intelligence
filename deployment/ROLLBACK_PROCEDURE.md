# EMPMONITOR — PRODUCTION ROLLBACK PROCEDURE & RUNBOOK
## Emergency Reversal, Previous Build Restoration & Data Protection

**Project:** Smart Workforce Management System (EmpMonitor)  
**Classification:** Enterprise Disaster Recovery Runbook  
**Date:** November 18, 2026  

---

## 1. ROLLBACK TRIGGERS & ABORT CRITERIA

A rollback must be initiated immediately upon detection of any of the following conditions during or within 24 hours of go-live:

| Severity | Trigger Event | Detection Method | Action |
| :---: | :--- | :--- | :--- |
| **FATAL** | **Production Data Inconsistency / Unexpected Mutation** | Document count audit mismatch against baseline snapshot (5,262,260 docs). | **Immediate Halt & Rollback** |
| **CRITICAL** | **Backend Crash Loop / Health Failure** | `GET /api/health` returns HTTP 5xx or fails to respond for > 30 seconds. | **Immediate Process Rollback** |
| **CRITICAL** | **Elevated API Error Rate** | HTTP 5xx responses exceed 0.5% of total requests over a 5-minute window. | **Immediate Rollback** |
| **HIGH** | **Database Pool Exhaustion / Dropouts** | MongoDB connection pool reporting 0 available sockets or timeout errors. | **Rollback / Process Restart** |
| **HIGH** | **Frontend Routing / White Screen Failure** | Client console errors preventing route rendering (`/dashboard`, `/employees`). | **Frontend Build Rollback** |
| **MEDIUM** | **Socket.io Continuous Disconnect Loop** | Active WebSocket connection count drops to zero or exhibits high churn. | **Investigate / Rollback** |

---

## 2. MULTI-TIER ROLLBACK PROTOCOLS

### Tier 1: Frontend SPA Rollback (Estimated Time: < 1 Minute)
If a bug, styling regression, or bundle error is isolated to the client application:

```bash
# 1. Switch the symlink or restore previous build directory:
sudo rm -rf /var/www/empmonitor/client/build
sudo cp -r /var/www/empmonitor/client/build_previous /var/www/empmonitor/client/build

# 2. Reset permissions:
sudo chown -R www-data:www-data /var/www/empmonitor/client/build

# 3. Reload Nginx cache:
sudo systemctl reload nginx

# 4. Verify client returns HTTP 200:
curl -I https://empmonitor.yourdomain.com/index.html
```

---

### Tier 2: Backend Application Rollback (Estimated Time: < 2 Minutes)
If a regression or unhandled exception occurs in backend API routes:

```bash
# Using PM2:
# 1. Switch to previous code release / rollback directory:
cd /var/www/empmonitor
git checkout <PREVIOUS_RELEASE_TAG_OR_COMMIT>
# Or restore backed-up server directory:
# cp -r server_previous/* server/

# 2. Reload PM2 cluster with zero dropped connections:
pm2 reload empmonitor-backend

# 3. Verify health endpoint:
curl -s http://127.0.0.1:5001/api/health | jq .status
```

```bash
# Using Systemd:
sudo systemctl restart empmonitor-backend
sudo systemctl status empmonitor-backend
```

---

### Tier 3: Environment Configuration Rollback (Estimated Time: < 1 Minute)
If a newly deployed environment variable or secret causes startup failure:

```bash
# 1. Restore previous environment backup:
cp /var/www/empmonitor/server/.env.bak /var/www/empmonitor/server/.env

# 2. Verify permissions:
chmod 600 /var/www/empmonitor/server/.env

# 3. Restart backend service:
pm2 restart empmonitor-backend
```

---

### Tier 4: Database Disaster Recovery (Phase 9 Protocol)

> [!CAUTION]
> **DATABASE SAFETY INVARIANT:**
> Never execute `mongorestore` directly over the live production database `emp-monitor` without separate, formal multi-party operational sign-off.

If data corruption occurred in production:

1. **Verify Integrity of Verified Production Backup Archive:**
   ```bash
   # Verify SHA-256 digest:
   cd database/backups
   sha256sum -c emp_monitor_backup_20261118_200526.gz.sha256
   
   # Verify gzip integrity:
   gzip -t emp_monitor_backup_20261118_200526.gz
   ```

2. **Restore First into Isolated Test Database to Validate Cleanliness:**
   ```bash
   ./scripts/restore_isolated_test.sh database/backups/emp_monitor_backup_20261118_200526.gz
   ```

3. **Production Disaster Recovery Execution (Only with explicit executive authorization):**
   ```bash
   # Halt application traffic:
   pm2 stop empmonitor-backend
   
   # Restore archive:
   mongorestore --gzip --archive=database/backups/emp_monitor_backup_20261118_200526.gz --nsInclude="emp-monitor.*" --drop
   
   # Restart application:
   pm2 start empmonitor-backend
   ```

---

## 3. POST-ROLLBACK VERIFICATION CHECKLIST

Immediately following any rollback event, complete the following verification steps:

- [ ] `GET /api/health` returns `{"status": "OK"}` with database state `connected`.
- [ ] Admin login succeeds and returns valid JWT token.
- [ ] Employee directory loads active records.
- [ ] Verified Work Declarations stream loads declarations.
- [ ] Socket.io real-time connection status displays green in navigation.
- [ ] MongoDB document counts match baseline snapshot exactly.
- [ ] Incident post-mortem log initialized with timestamps and root cause analysis.
