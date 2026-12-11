# Smart Workforce Management & Intelligence Platform (SWMI)

Enterprise workforce analytics, real-time monitoring, attendance & leave governance, restricted document workflows, agentic operational planning, and machine-learning duration/workload intelligence built with **React 18**, **Node.js / Express**, **Socket.IO**, **MongoDB**, and **Python FastAPI**.

---

## Table of Contents

1. [Architecture & Tech Stack](#1-architecture--tech-stack)
2. [Repository Structure](#2-repository-structure)
3. [Role-Based Access & Core Features](#3-role-based-access--core-features)
4. [Local Setup & Running All Services](#4-local-setup--running-all-services)
5. [Environment Variables Reference](#5-environment-variables-reference)
6. [Security & Data Protection Architecture](#6-security--data-protection-architecture)
7. [Machine Learning Microservice (`ml_service`)](#7-machine-learning-microservice-ml_service)
8. [Browser Telemetry Extension (`extension`)](#8-browser-telemetry-extension-extension)
9. [Database Seeding, Backups & Recovery](#9-database-seeding-backups--recovery)
10. [Testing & Verification](#10-testing--verification)
11. [Production Deployment (Vercel, Render & Linux VPS)](#11-production-deployment-vercel-render--linux-vps)

---

## 1. Architecture & Tech Stack

| Layer | Technology | Default Port | Purpose |
| :--- | :--- | :---: | :--- |
| **Frontend SPA** | React 18 (`react-scripts` 5), Recharts, Axios, Socket.IO Client | `3000` / `3001` | Role-scoped dashboards, attendance/leave UI, document portal, AI assistant, timeline views |
| **Backend API** | Node.js 20, Express 4, Mongoose 8, Socket.IO 4, Nodemailer | `5001` (prod `10000`) | REST API (`/api/*`), JWT + refresh rotation, RBAC middleware, WebSockets, email alerts |
| **ML Service** | Python 3.9+, FastAPI, Uvicorn, scikit-learn, joblib | `8000` | Task duration prediction (`HistGradientBoostingRegressor`) & workload anomaly detection (`IsolationForest`) |
| **Database** | MongoDB 8+ | `27017` | Operational users, tasks, projects, attendance, leaves, documents, immutable audit logs, telemetry |
| **Cache / Locks** | Redis *(optional; in-memory single-instance fallback)* | `6379` | Distributed API rate limiting & inactivity cooldown locks |
| **Extension** | Chrome Manifest V3 (`extension/`) | — | Employee-consented domain focus / tab-switch telemetry |

### Service Communication Flow

1. **Client -> Backend:** HTTP REST requests (`/api/*`) attach `Authorization: Bearer <accessToken>` and `withCredentials: true` (7-day `httpOnly` refresh cookie). `client/src/services/socket.js` connects Socket.IO using `REACT_APP_SOCKET_URL` (or derives the base origin automatically from `REACT_APP_API_URL`) via `auth: { token }`.
2. **Backend -> MongoDB:** `server/config/db.js` connects via `MONGO_URI` with configurable connection pooling (`MONGO_MIN_POOL_SIZE`, `MONGO_MAX_POOL_SIZE`) and automatic reconnect monitoring.
3. **Backend -> ML Service:** `server/services/mlService.js` calls `ML_SERVICE_URL` (`/health`, `/metrics`, `/predict/task-duration`, `/detect/workload-anomaly`) with timeouts and graceful fallback handling.

---

## 2. Repository Structure

```text
.
├── client/                  # React 18 frontend (CRA) + Vercel & Capacitor Android config
│   ├── public/
│   ├── src/
│   │   ├── components/      # Sidebar, Navbar, TimelineFeedView, ui/, agent/
│   │   ├── pages/           # Role dashboards, Login, Documents, Leave, Attendance, WorkdayTimeline, AI/Agent
│   │   ├── services/        # api.js (Axios + refresh interceptor), socket.js, activityTracker.js
│   │   └── utils/           # authRole.js, theme.js
│   ├── .env.production.example
│   ├── vercel.json          # Vercel SPA rewrite configuration
│   └── package.json
├── server/                  # Express + Socket.IO backend
│   ├── config/              # db.js, jwtConfig.js, validateEnv.js
│   ├── controllers/         # 18 REST controllers (auth, manager, documents, leaves, timeline, ML, etc.)
│   ├── jobs/                # leaveAccrualJob.js (manual/scheduled CLI runner with prod DB guard)
│   ├── middleware/          # auth.js (protect, adminOnly, managerOnly, managerOrAdmin)
│   ├── models/              # 23 Mongoose schemas (including immutable AuditLog)
│   ├── routes/              # 17 Express routers mounted under /api/*
│   ├── scripts/             # Seeding & verification scripts protected by assertSafeSeedDb.js
│   ├── services/            # aiAssistantService.js, workdayTimelineService.js, redisStore.js, agent/
│   ├── utils/               # auditLogger.js, dbTransaction.js, emailService.js
│   ├── validators/          # agentValidators.js
│   ├── .env.example
│   ├── .env.production.example
│   └── server.js
├── ml_service/              # FastAPI Python ML microservice
│   ├── models/              # Trained .joblib artifacts & statistical baseline JSONs
│   ├── main.py              # FastAPI endpoints (/health, /metrics, /predict/*, /detect/*)
│   ├── priors.py            # Temporal leakage-safe historical feature computation
│   ├── train_models.py      # Model training pipeline
│   ├── test_temporal_leakage.py
│   └── requirements.txt
├── extension/               # Chrome Manifest V3 consented telemetry extension
├── deployment/              # Nginx, PM2, systemd configs & TLS/rollback/ops guides
├── database/                # Gryzzly dataset importer & backup/recovery guide
├── scripts/                 # backup_production.sh, restore_isolated_test.sh, seed_demo_database.js
├── .env.production.example  # Root production template
└── render.yaml              # Render blueprint for backend API, ML service & web static site
```

---

## 3. Role-Based Access & Core Features

| Capability | Employee | Department Manager | System Administrator |
| :--- | :---: | :---: | :---: |
| Sign in via Email or Employee ID (`POST /api/auth/login`) | Yes | Yes | Yes |
| Personal Dashboard, Attendance Check-in/Breaks, Leave & Permission Requests | Own data only | Own dept + self | Organization-wide |
| Workday Timeline (`/workday-timeline`, `/department-timeline`) | Self only | Own department | Organization-wide |
| Tasks, Projects & Work Submissions (`/tasks`, `/projects`) | Own tasks | Dept create/assign/review | Full access |
| Restricted Document Vault (`/documents`) | View metadata & request access | Approve/reject/revoke within own dept | Full access |
| Workforce AI Assistant (`/ai-assistant`) & Ops Agent (`/workforce-agent`) | Self-scoped AI Q&A | Dept analytics, rebalance & HITL approval | Org-wide analytics & approval |
| Activity Monitoring & Alert Ack (`/manager/activity-monitoring`) | Own self-activity & consent toggle | Own department alerts | Org monitoring & website policies |
| Onboarding & Account Controls (`/onboarding`) | Activate & self password change | View & invite own department | Full directory, email update, disable/reactivate |
| Immutable Audit Trail (`/api/employees/audit-logs`) | Denied (`403`) | Scoped to own department | Full audit history |

---

## 4. Local Setup & Running All Services

### Prerequisites

- **Node.js `>= 18`** (verified with `v20.20.1`) and **npm**
- **Python `>= 3.9`**
- **MongoDB** running locally (`mongodb://localhost:27017`) or MongoDB Atlas URI
- *(Optional)* **Redis** for multi-instance rate limiting/cooldown locks

### Step 1: Configure Environment Files

```bash
cp server/.env.example server/.env
```

Edit `server/.env` with your local `MONGO_URI` (for example `mongodb://localhost:27017/emp-monitor-demo`) and a `JWT_SECRET`. Never commit `.env` files.

### Step 2: Start MongoDB & Backend API (`:5001`)

```bash
cd server
npm install
npm start
# Development auto-reload:
# npm run dev
```

Verify backend health:

```bash
curl http://localhost:5001/api/health
```

### Step 3: Start the Python ML Microservice (`:8000`)

```bash
cd ml_service
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

Verify ML health:

```bash
curl http://localhost:8000/health
```

### Step 4: Start the React Frontend (`:3000` or `:3001`)

```bash
cd client
npm install
npm start
# Or custom port:
# PORT=3001 npm start
```

> **Note:** `client/` uses Create React App (`react-scripts`), not Vite.

---

## 5. Environment Variables Reference

Reference templates are committed as `.env.production.example`, `client/.env.production.example`, `server/.env.example`, and `server/.env.production.example`.

### Backend (`server/.env`)

| Variable | Required | Default / Example | Description |
| :--- | :---: | :--- | :--- |
| `NODE_ENV` | Yes | `development` / `production` | Enables strict production secret & TLS checks |
| `PORT` | Yes | `5001` | HTTP & Socket.IO listening port |
| `MONGO_URI` | Yes | `mongodb://localhost:27017/emp-monitor-demo` | MongoDB connection string |
| `JWT_SECRET` | Yes | `>= 32 chars` | HS256 signing key; known insecure defaults are rejected in production |
| `CLIENT_URL` | Yes | `http://localhost:3000` | Comma-separated allowed CORS & CSRF origins |
| `FRONTEND_URL` | No | — | Fallback origin when `CLIENT_URL` is unset |
| `ML_SERVICE_URL` | Recommended | `http://localhost:8000` | Base URL of FastAPI ML microservice |
| `MONGO_MIN_POOL_SIZE` / `MONGO_MAX_POOL_SIZE` | No | `10` / `50` | Mongoose connection pool sizing (`10` max recommended on Atlas M0) |
| `REQUIRE_REPLICA_SET_TRANSACTIONS` | No | `false` (`true` in prod) | Enforce strict multi-document ACID transactions |
| `REDIS_URL` | No | `redis://localhost:6379` | Distributed store for rate limits & cooldown locks |
| `RATE_LIMIT_FAIL_CLOSED` | No | `false` (`true` in prod) | Reject requests with `503` if Redis fails in production |
| `INACTIVITY_FAIL_SAFE` | No | `fallback` (`skip` in prod) | Behavior when Redis cooldown lock is unreachable |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | No | — | SMTP relay settings (falls back to safe simulated mode if unset) |
| `SENDGRID_API_KEY` | No | — | Optional email fallback configuration |
| `AI_PROVIDER`, `AI_TIMEOUT_MS`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | No | `deterministic` / `10000` | AI assistant provider & timeout |

### Frontend (`client/.env.production`)

| Variable | Description |
| :--- | :--- |
| `REACT_APP_API_URL` | Backend API base URL ending in `/api` (e.g. `https://empmonitor-api.onrender.com/api`, or `/api` behind same-origin Nginx) |
| `REACT_APP_SOCKET_URL` | Optional WebSocket origin override; automatically derived from `REACT_APP_API_URL` if omitted |

---

## 6. Security & Data Protection Architecture

- **JWT & Session Hardening (`server/config/jwtConfig.js`, `validateEnv.js`, `employeeController.js`):**
  - Enforces `>= 32`-character non-default `JWT_SECRET` at startup when `NODE_ENV=production`.
  - Short-lived HS256 access tokens (`15m`) paired with 7-day `httpOnly` (`sameSite: 'lax'`) refresh cookies stored as SHA-256 hashes with atomic single-use rotation, 30-second multi-tab grace window, replay-breach revocation (`refreshTokenVersion++`), and CSRF `Origin` validation.
  - Ordinary `POST /api/auth/change-password` requires and verifies `currentPassword` plus a minimum `8`-character password.
- **Account Onboarding & Password Reset (`onboardingController.js`):**
  - Activation and reset tokens are stored strictly as SHA-256 digests with expiry windows.
  - Unauthenticated `POST /api/auth/forgot-password` / `/api/onboarding/forgot-password` delivers reset tokens via email only, never returns raw `resetToken` in HTTP responses, and returns identical generic responses to prevent account enumeration.
- **Role-Based Access Control & Department Isolation (`middleware/auth.js`, controllers):**
  - Enforced server-side on all routes: Employees access self records only; Managers are restricted to their assigned `department`; Admins retain cross-organization governance.
  - Sensitive projections exclude `password`, `refreshTokens`, `activationTokenHash`, and `passwordResetTokenHash`.
  - `POST /api/website-activity/events` enforces authenticated session identity for non-admins (blocks cross-user spoofing with `403`).
- **Socket.IO Security (`server/server.js`):**
  - Rejects query-string tokens (`?token=...`); authenticates strictly via `handshake.auth.token` or `Authorization: Bearer ...` and verifies active employee status.
  - `join_room` restricts clients to allowlisted rooms (`user_<self>`, `dept_<ownDept>`, and `admin_room` for admins only). Real-time events strip client-supplied identity fields (`sanitizeSocketPayload`) and populate actor metadata from verified `socket.user`.
- **API Hardening & Immutable Audit Trail:**
  - Recursive NoSQL operator/dot-key sanitization (`sanitizeNoSql`), security response headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, HSTS, CSP), explicit CORS origin allowlist, `app.set('trust proxy', 1)`, and tiered rate limiters.
  - `AuditLog` (`server/models/AuditLog.js`) enforces Mongoose `pre` hooks blocking all query/document updates and deletions.
- **Private Document Vault (`documentController.js`):**
  - Files stored under `server/private_uploads/` *(git-ignored)* with extension allowlist/blocklist, `5 MB` max upload limit, `path.basename` traversal guard, `0o600` file mode, and expiry-checked `DocumentAccessRequest` authorization.

---

## 7. Machine Learning Microservice (`ml_service`)

- **Serialized Models Preserved in `ml_service/models/`:**
  - `task_duration_best_model.joblib` (`HistGradientBoostingRegressor`), `task_duration_scaler.joblib`, `task_duration_evaluation_report.json`
  - `workload_isolation_forest.joblib` (`IsolationForest(n_estimators=100, contamination=0.08)`), `workload_scaler.joblib`, `workload_anomaly_metadata.json`
  - `project_baseline_stats.json`, `department_baseline_stats.json`
- **Endpoints (`ml_service/main.py`):**
  - `GET /health` — Model readiness & loaded artifact summary
  - `GET /metrics` — Offline training/evaluation metrics & score calibration metadata
  - `POST /predict/task-duration` — Predicts completion hours + confidence interval with project cold-start priors
  - `POST /detect/workload-anomaly` — Scores normalized workload anomaly index `[0–100]` and contributing indicators (statistical pattern detection only)

---

## 8. Browser Telemetry Extension (`extension`)

1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** and click **Load unpacked** -> select the `extension/` folder.
3. Review `extension/manifest.json` (Manifest V3; collects domain, timestamps, event type, and category only when employee `monitoringConsent` is enabled—never captures keystrokes or page content).
4. For production API domains outside local development, update `host_permissions` in `extension/manifest.json` and `API_BASE` in `extension/background.js`.

---

## 9. Database Seeding, Backups & Recovery

### Safe Database Scripts (`server/scripts/` & `scripts/`)

- **Seed Safety Guard (`server/scripts/assertSafeSeedDb.js`):** `seed_employee_pending_leaves.js`, `seed_productivity_and_tasks.js`, `seed_restricted_documents.js`, `seed_workforce_history.js`, and `seedDemoActivityLogs.js` enforce strict target validation and abort immediately if pointed at frozen `emp-monitor` or any production URI. Only `emp-monitor-demo` or `emp-monitor-test` targets are permitted.
- **Public Demo Atlas Seeder:**

```bash
CONFIRM_DEMO_SEED=true \
DEMO_ADMIN_PASSWORD="<strong-demo-password>" \
DEMO_MONGO_URI="mongodb+srv://<username>:<password>@<cluster-host>.mongodb.net/emp-monitor-demo" \
node scripts/seed_demo_database.js
```

### Automated Leave Accrual Runner (`server/jobs/leaveAccrualJob.js`)

Supports `--dry-run` (default) and `--execute --authorize`; blocks execution against `emp-monitor` and `emp-monitor-demo` unless `PRODUCTION_ACCRUAL_CONFIRMED=true` is explicitly set.

### Backup & Isolated Test Restoration (`database/BACKUP_AND_DISASTER_RECOVERY.md`)

```bash
# Create gzip-compressed mongodump + .sha256 checksum under database/backups/
./scripts/backup_production.sh

# Verify checksum, gzip integrity, and restore ONLY into isolated 'emp-monitor-audit-test'
./scripts/restore_isolated_test.sh database/backups/<backup_archive>.gz
```

---

## 10. Testing & Verification

> Automated test suites target isolated `emp-monitor-test` or `emp-monitor-audit-test` databases and include explicit production-database abort guards.

```bash
# Backend syntax lint
npm --prefix server run lint

# Security & hardening verification suite (JWT, AuditLog immutability, seed guards, auth/Socket regressions)
cd server && node test_phase3_audit_verification.js

# Core functional, RBAC, integration & operational test suites
node test_final_original_integration.js
node test_manager_complete.js
node test_phase11_agent_unified.js
node test_phase12_monitoring_unified.js
node test_workday_timeline.js
node test_phase1_manager_rbac.js
node test_phase4_unified.js
node test_phase6_unified.js
node test_phase8_unified.js
node test_phase9_operational.js

# Python ML temporal leakage tests
cd ../ml_service && python test_temporal_leakage.py

# Frontend ESLint & production bundle build
cd ../client && npm run lint && npm run build
```

---

## 11. Production Deployment (Vercel, Render & Linux VPS)

### Option A: Vercel (Frontend) + Render (Backend & ML Service)

1. **Frontend on Vercel:**
   - Import the repository in Vercel with **Root Directory** set to `client`.
   - `client/vercel.json` configures framework `create-react-app`, `npm run build` (`build/` output), and SPA fallback rewrites (`/(.*) -> /index.html`).
   - Set `REACT_APP_API_URL` (e.g. `https://empmonitor-api.onrender.com/api`) and optionally `REACT_APP_SOCKET_URL`.
2. **Backend & ML Service on Render (`render.yaml`):**
   - `empmonitor-api`: `rootDir: server`, `npm install`, `npm start`, health check `/api/health`. Configure `NODE_ENV=production`, `MONGO_URI` (MongoDB Atlas), strong `JWT_SECRET`, `CLIENT_URL` (your Vercel/web origin), `ML_SERVICE_URL` (`https://swmi-ml-service.onrender.com`), and optional `REDIS_URL` / `SMTP_*`.
   - `swmi-ml-service`: `rootDir: ml_service`, Python runtime, `pip install -r requirements.txt`, `uvicorn main:app --host 0.0.0.0 --port $PORT`, health check `/health`.

### Option B: Self-Hosted Linux VPS (Nginx + PM2 / Systemd + Certbot TLS)

Operational templates and detailed runbooks live in `deployment/`:
- **Nginx Reverse Proxy & Security Headers:** `deployment/nginx/empmonitor.conf` (HTTP->HTTPS redirect, SPA static serving, `/api/` & `/socket.io/` WebSocket proxy headers).
- **PM2 Cluster Process Manager:** `pm2 start deployment/ecosystem.config.js --env production` (`deployment/PROCESS_MANAGEMENT.md`).
- **Systemd Service Unit:** `deployment/empmonitor-backend.service`.
- **TLS / Rollback / Env Guides:** `deployment/HTTPS_SETUP.md`, `deployment/PRODUCTION_ENVIRONMENT_GUIDE.md`, `deployment/ROLLBACK_PROCEDURE.md`.
