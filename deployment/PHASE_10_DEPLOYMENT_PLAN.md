# EMPMONITOR — PHASE 10 PRODUCTION DEPLOYMENT PLAN
## Controlled Production Deployment & Go-Live Strategy

**Project:** Smart Workforce Management System (EmpMonitor)  
**Version:** 2.0.0  
**Target Environment:** Production Linux (Ubuntu 22.04 LTS / Debian 12 / RHEL 9)  
**Date:** November 18, 2026  
**Status:** Approved Deployment Plan

---

## 1. ARCHITECTURE OVERVIEW

EmpMonitor operates on a multi-tier, decoupled architecture designed for high throughput, sub-50ms API latency, and zero data loss across millions of activity declarations:

```
                  ┌───────────────────────────────┐
                  │    Internet / Client Traffic   │
                  └───────────────┬───────────────┘
                                  │ HTTPS (443) / WSS
                                  ▼
                  ┌───────────────────────────────┐
                  │      Nginx Reverse Proxy      │
                  │   (TLS Termination, Headers,  │
                  │    Gzip, SPA Static Routing)  │
                  └───────┬───────────────┬───────┘
                          │               │
             Static Assets│               │ Proxy /api & socket.io
             (/var/www)   ▼               ▼ (127.0.0.1:5001)
                  ┌───────────────┐ ┌───────────────────────────┐
                  │ React 18 SPA  │ │     Node.js 20 Backend    │
                  │ (Built Build) │ │   (PM2 Managed Cluster,   │
                  │               │ │    Express + Socket.io)   │
                  └───────────────┘ └─────────────┬─────────────┘
                                                  │
                                                  │ Connection Pool
                                                  │ (min: 10, max: 50)
                                                  ▼
                                    ┌───────────────────────────┐
                                    │      MongoDB 8.0.4        │
                                    │  Database: `emp-monitor`  │
                                    │ (5.26M+ Historical Docs)  │
                                    └───────────────────────────┘
```

---

## 2. DEPLOYMENT SAFETY GATES (A THROUGH F)

To prevent premature deployment or production data corruption, the deployment proceeds strictly through 6 sequential safety gates:

| Gate | Name | Gate Criteria | Verification Method | Status |
| :---: | :--- | :--- | :--- | :---: |
| **A** | **Infrastructure Ready** | Node.js v20+, MongoDB 8.0+, Nginx installed, environment configurations isolated and validated. | System command audit, `validateEnv()` startup check. | ✅ **VERIFIED** |
| **B** | **Security Ready** | Secrets validated (>32 chars, no dev defaults), RBAC matrix enforced, HTTP security headers configured, medical privacy guaranteed. | Automated Phase 7 security audit test suite. | ✅ **VERIFIED** |
| **C** | **Application Ready** | React 18 production build successfully compiled with zero exposed secrets; backend tests pass 100%. | `npm run build`, Phase 8 system validation suite. | ✅ **VERIFIED** |
| **D** | **Data Safety Ready** | Backup archive created, SHA-256 verified, isolated restore tested, zero mutations on `emp-monitor`. | `backup_production.sh`, `restore_isolated_test.sh`, count audit. | ✅ **VERIFIED** |
| **E** | **Operational Ready** | Process management configured (PM2/systemd), graceful shutdown active, health check telemetry operable, rollback runbook ready. | Simulated SIGTERM, `GET /api/health`, verification suite. | ✅ **VERIFIED** |
| **F** | **Go-Live Authorization** | Explicit stakeholder / user approval granted to execute the live deployment switch. | Formal user approval prompt. | ⏸️ **PENDING USER APPROVAL** |

---

## 3. STEP-BY-STEP DEPLOYMENT PHASES

### Phase 1: Pre-Deployment Audit & Baseline Capture
1. Freeze production writes to avoid split-brain states.
2. Execute automated snapshot of all 15 MongoDB collections:
   - `activities` (4,446,669), `employees` (20,563), `tasks` (717,470), `projects` (71,792), `teams` (2,838), `subscriptions` (2,838), `attendances` (0), `leaves` (0), `leaveledgers` (16), `leavepolicies` (4), `workschedules` (1), `holidays` (5), `websiteactivities` (5), `websitepolicies` (16), `notificationlogs` (43). Total: 5,262,260 records.
3. Execute `scripts/backup_production.sh` to generate a fresh, compressed backup archive with cryptographic SHA-256 verification.

### Phase 2: Environment Configuration & Secret Injection
1. Deploy `server/.env.production` with genuine, cryptographically random `JWT_SECRET` (generated via `openssl rand -base64 32`).
2. Set permissions on `.env` files to `chmod 600` (readable only by the service account).
3. Verify that `validateEnv()` cleanly accepts the configuration and rejects insecure defaults.

### Phase 3: Backend Process Deployment
1. Install production dependencies via `npm ci --omit=dev`.
2. Configure PM2 process management (`deployment/PROCESS_MANAGEMENT.md`) or systemd service unit.
3. Verify graceful shutdown hooks and startup logs on `http://127.0.0.1:5001/api/health`.

### Phase 4: Frontend Production Compilation & Static Serving
1. Compile client production bundle: `npm run build` in `client/`.
2. Deploy the generated `build/` directory to `/var/www/empmonitor/client/build/`.
3. Set file ownership to `www-data:www-data` with `chmod -R 755`.

### Phase 5: Nginx Reverse Proxy & TLS Configuration
1. Deploy `deployment/nginx/empmonitor.conf` to `/etc/nginx/sites-available/empmonitor.conf`.
2. Test configuration with `nginx -t`.
3. Obtain/install TLS certificates via Certbot (`certbot --nginx -d empmonitor.yourdomain.com`).
4. Enable the site: `ln -s /etc/nginx/sites-available/empmonitor.conf /etc/nginx/sites-enabled/`.
5. Reload Nginx: `systemctl reload nginx`.

### Phase 6: Post-Deployment Smoke Test & Verification Battery
1. Execute health check: `curl -f https://empmonitor.yourdomain.com/api/health`.
2. Run smoke test on authentication, attendance, leaves, and activity feed.
3. Verify Socket.io WebSocket upgrade over TLS (`wss://`).
4. Re-verify collection counts in MongoDB to confirm zero data alteration.

---

## 4. CONTINGENCY & ROLLBACK TRIGGERS

If any of the following occur during or immediately after deployment, the deployment will halt and rollback immediately:
- Health check `GET /api/health` returns non-200 status code for > 30 seconds.
- MongoDB connection pool fails to initialize or encounters connection dropouts.
- API 5xx error rate exceeds 0.5% during initial traffic ramp.
- Socket.io connection handshake fails or enters continuous reconnect loops.
- Any unauthorized discrepancy is detected in MongoDB document counts.

*The rollback procedure is documented in detail in `deployment/ROLLBACK_PROCEDURE.md`.*
