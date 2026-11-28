# EMPMONITOR — PRODUCTION PROCESS MANAGEMENT GUIDE
## PM2 Cluster & Systemd Process Management, Lifecycle & Monitoring

**Project:** Smart Workforce Management System (EmpMonitor)  
**Classification:** Enterprise Operations Runbook  
**Date:** November 18, 2026  

---

## 1. OVERVIEW & RUNTIME REQUIREMENTS

EmpMonitor requires resilient, zero-downtime process management capable of automatic recovery, horizontal CPU scaling, graceful connection draining, and centralized log rotation.

Two enterprise process management strategies are officially supported:
1. **PM2 Process Manager (Recommended for Node.js clusters)**
2. **Systemd Service Unit (Recommended for native Linux OS integration)**

---

## 2. OPTION A: PM2 CLUSTER MANAGEMENT (RECOMMENDED)

PM2 allows zero-downtime reloads (`pm2 reload`), automatic core scaling, memory caps, and process clustering.

### Step 1: Install PM2 Globally
```bash
npm install -g pm2
pm2 install pm2-logrotate
```

### Step 2: Configure Ecosystem
The repository includes a ready-to-use PM2 configuration file at `deployment/ecosystem.config.js`:
- Cluster mode scaled across available CPU cores (`instances: 'max'` or explicit count).
- Memory threshold restart at 1,500 MB (`max_memory_restart`).
- 10-second kill timeout allowing HTTP connections to drain and MongoDB to close gracefully.
- Merged and timestamped production logs in `/var/log/empmonitor/`.

### Step 3: PM2 Operations Commands
```bash
# Start backend in production mode:
pm2 start deployment/ecosystem.config.js --env production

# Zero-downtime rolling reload (updates code without dropping live user connections):
pm2 reload empmonitor-backend

# Restart all workers:
pm2 restart empmonitor-backend

# Check cluster status and resource usage:
pm2 status
pm2 monit

# Inspect real-time consolidated logs:
pm2 logs empmonitor-backend --lines 100

# Save process list and generate system startup service:
pm2 save
pm2 startup
```

### Step 4: PM2 Log Rotation Configuration
```bash
pm2 set pm2-logrotate:max_size 50M
pm2 set pm2-logrotate:retain 14
pm2 set pm2-logrotate:compress true
```

---

## 3. OPTION B: SYSTEMD SERVICE INTEGRATION

For organizations standardizing on native Linux `systemd`, a production service unit is provided at `deployment/empmonitor-backend.service`.

### Step 1: Install Unit File
```bash
# Copy unit to systemd directory:
sudo cp deployment/empmonitor-backend.service /etc/systemd/system/

# Reload systemd daemon:
sudo systemctl daemon-reload
```

### Step 2: Systemd Operations Commands
```bash
# Enable service on boot:
sudo systemctl enable empmonitor-backend

# Start service:
sudo systemctl start empmonitor-backend

# Check live status:
sudo systemctl status empmonitor-backend

# Restart service:
sudo systemctl restart empmonitor-backend

# View real-time service logs:
sudo journalctl -u empmonitor-backend -f
```

---

## 4. GRACEFUL SHUTDOWN ARCHITECTURE

In high-concurrency workforce systems with 5.2M+ historical activities, abrupt termination (`SIGKILL`) risks corrupting in-flight MongoDB transactions or dropping active Socket.io connections.

EmpMonitor implements a 3-stage graceful shutdown protocol in `server/server.js`:

```
               ┌────────────────────────────┐
               │  Signal: SIGTERM / SIGINT  │
               └─────────────┬──────────────┘
                             │
                             ▼
               ┌────────────────────────────┐
               │ 1. Stop Accepting New HTTP │
               │     & Socket.io Requests   │
               └─────────────┬──────────────┘
                             │
                             ▼
               ┌────────────────────────────┐
               │ 2. Drain Existing Requests │
               │     & Finish In-Flight DB  │
               └─────────────┬──────────────┘
                             │
                             ▼
               ┌────────────────────────────┐
               │ 3. Close MongoDB Pool      │
               │   (mongoose.disconnect())  │
               └─────────────┬──────────────┘
                             │
                             ▼
                     Process Exit (0)
```

1. **Trap Signal:** Catches `SIGTERM` (emitted by PM2/systemd/Kubernetes) and `SIGINT` (Ctrl+C).
2. **Drain Sockets:** `server.close()` stops receiving new connections while allowing in-flight requests to complete.
3. **Close Database:** `mongoose.connection.close(false)` closes the connection pool safely.
4. **Failsafe Timeout:** If active sockets fail to drain within 10 seconds, the process terminates with exit code 1 to prevent hanging zombies.

---

## 5. HEALTH TELEMETRY MONITORING

Process orchestrators should configure an automated HTTP liveness and readiness probe targeting the enhanced health endpoint:

```bash
# Query live health:
curl -s http://127.0.0.1:5001/api/health | jq .
```

Expected JSON response:
```json
{
  "status": "OK",
  "version": "2.0.0",
  "uptimeSeconds": 1420,
  "service": "EmpMonitor Production API",
  "database": {
    "status": "healthy",
    "state": "connected",
    "pool": { "min": 10, "max": 50 }
  },
  "memory": {
    "rssMB": 22.4,
    "heapUsedMB": 21.8
  },
  "realtime": {
    "socketEngine": "Socket.io",
    "activeConnections": 12
  }
}
```
