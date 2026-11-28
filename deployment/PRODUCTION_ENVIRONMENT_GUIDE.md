# EMPMONITOR — PRODUCTION ENVIRONMENT CONFIGURATION GUIDE
## Secure Configuration, Secrets Management & Variable Validation

**Project:** Smart Workforce Management System (EmpMonitor)  
**Classification:** Enterprise Production Operations  
**Date:** November 18, 2026  

---

## 1. PRODUCTION ENVIRONMENT VARIABLES SPECIFICATION

EmpMonitor enforces strict separation between application code and operational configuration. All configuration is delivered via environment variables adhering to Twelve-Factor App methodology.

### Backend Environment Variables (`server/.env`)

| Variable Name | Required | Default | Recommended Production Value | Description / Security Requirement |
| :--- | :---: | :---: | :--- | :--- |
| `NODE_ENV` | **Yes** | `development` | `production` | Enables production optimizations, structured JSON logging, and strict environment validation. |
| `PORT` | **Yes** | `5001` | `5001` | Internal loopback port on which Express listens behind Nginx. |
| `MONGO_URI` | **Yes** | None | `mongodb://user:pass@host:27017/emp-monitor?authSource=admin` | Authenticated MongoDB connection string. Must use dedicated service account. |
| `MONGO_MAX_POOL_SIZE` | No | `50` | `50` | Maximum simultaneous MongoDB connection pool sockets. |
| `MONGO_MIN_POOL_SIZE` | No | `10` | `10` | Minimum persistent idle sockets kept ready. |
| `JWT_SECRET` | **Yes** | None | Cryptographically random base64 string | **Critical Security Requirement:** Minimum 32 characters with high entropy. Development defaults are strictly rejected at startup. |
| `CLIENT_URL` | **Yes** | `http://localhost:3000` | `https://empmonitor.yourdomain.com` | Allowed CORS origin and Socket.io origin. Prevents cross-site hijacking. |
| `FRONTEND_URL` | No | `http://localhost:3000` | `https://empmonitor.yourdomain.com` | Primary URL for email links and redirection. |
| `SMTP_HOST` | No | None | `smtp.mailgun.org` / `smtp.sendgrid.net` | Hostname for enterprise SMTP relay. |
| `SMTP_PORT` | No | `587` | `587` (STARTTLS) or `465` (SSL/TLS) | Port for outbound SMTP relay. |
| `SMTP_SECURE` | No | `false` | `false` (for 587) / `true` (for 465) | Direct TLS toggle. |
| `SMTP_USER` | No | None | `postmaster@empmonitor.yourdomain.com` | SMTP username. |
| `SMTP_PASS` | No | None | Strong SMTP password | Passwords are automatically redacted from error logs. |
| `SMTP_FROM` | No | `no-reply@...` | `"EmpMonitor HR" <no-reply@empmonitor.yourdomain.com>` | Verified sender address. |
| `SENDGRID_API_KEY` | No | None | `SG.xxxxxxxx...` | Alternative API-based transactional mailer. |
| `ANTHROPIC_API_KEY`| No | None | `sk-ant-xxxxxxxx...` | Key for AI workforce productivity analyst. |

---

### Frontend Environment Variables (`client/.env`)

> [!IMPORTANT]
> Create React App compiles `REACT_APP_*` environment variables directly into the client-side JavaScript bundle at build time. **Never place secrets, private keys, or backend database passwords in frontend `.env` files.**

| Variable Name | Required | Default | Recommended Production Value | Description |
| :--- | :---: | :---: | :--- | :--- |
| `REACT_APP_API_URL` | No | `/api` | `/api` | When deployed behind Nginx, relative path `/api` is recommended to avoid CORS and multi-domain latency. |

---

## 2. GENERATING STRONG PRODUCTION SECRETS

In production mode (`NODE_ENV=production`), EmpMonitor's startup validator (`server/config/validateEnv.js`) will **immediately abort startup** if `JWT_SECRET` is set to any development default (such as `'emp_monitor_secret_key_2026'`, `'secret'`, `'changeme'`) or is shorter than 32 characters.

Generate high-entropy secrets using POSIX OpenSSL or cryptographic system utilities:

```bash
# Generate 256-bit (32-byte) base64-encoded secret for JWT:
openssl rand -base64 32

# Alternative using hex encoding (64 hex characters):
openssl rand -hex 32
```

---

## 3. FILE SYSTEM PERMISSIONS & SECRET ISOLATION

Protect the environment configuration file from unauthorized access on the production host:

```bash
# Assign ownership to dedicated service user (e.g., nodejs or www-data)
chown nodejs:nodejs /var/www/empmonitor/server/.env

# Restrict permissions so ONLY the owner can read/write the file
chmod 600 /var/www/empmonitor/server/.env

# Verify permissions (should output: -rw------- 1 nodejs nodejs)
ls -la /var/www/empmonitor/server/.env
```

### Git Repository Protections
The root `.gitignore` and `server/.gitignore` files strictly ignore `.env`, `.env.local`, and `.env.production`.
Always verify before staging changes:
```bash
git status --ignored
```

---

## 4. AUTOMATED STARTUP ENVIRONMENT VALIDATOR

EmpMonitor includes a built-in validator (`server/config/validateEnv.js`) executed at the entry point of `server/server.js`:

```javascript
const validateEnv = require('./config/validateEnv');
validateEnv();
```

### Validation Matrix
1. **Port Checks:** Ensures `PORT` is within `1-65535`.
2. **MongoDB URI Checks:** Verifies schema prefix (`mongodb://` or `mongodb+srv://`).
3. **Secret Entropy Checks:**
   - Detects and rejects known development defaults.
   - Enforces 32-character minimum length in production.
4. **CORS / Socket.io Origins:** Warns if `CLIENT_URL` is omitted in production.
5. **SMTP / Email Fallback:** Notifies operators if email services will run in simulated mode.

---

## 5. DATABASE LEAST-PRIVILEGE ROLE CONFIGURATION

For enterprise database security, create a dedicated application user in MongoDB with restricted permissions:

```javascript
// Connect to MongoDB admin database
use admin;

// Create dedicated application role and user
db.createUser({
  user: "empmonitor_app",
  pwd: "GENERATE_STRONG_DATABASE_PASSWORD_HERE",
  roles: [
    { role: "readWrite", db: "emp-monitor" }
  ]
});
```

*This guarantees the application user cannot drop databases, modify cluster configurations, or read administrative databases.*
