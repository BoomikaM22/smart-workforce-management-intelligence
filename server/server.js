require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const validateEnv = require('./config/validateEnv');
validateEnv();

const express    = require('express');
const http       = require('http');
const cors       = require('cors');
const morgan     = require('morgan');
const cookieParser = require('cookie-parser');
const { Server } = require('socket.io');
const connectDB  = require('./config/db');

// ── Routes ──────────────────────────────────────────────────────────────────
const employeeRoutes = require('./routes/employeeRoutes');
const taskRoutes     = require('./routes/taskRoutes');
const actRoutes      = require('./routes/activityRoutes');
const teamRoutes     = require('./routes/teamRoutes');
const leaveRoutes    = require('./routes/leaveRoutes');
const websiteActivityRoutes = require('./routes/websiteActivityRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const analyticsRoutes  = require('./routes/analyticsRoutes');
const managerRoutes    = require('./routes/managerRoutes');
const mlRoutes         = require('./routes/mlRoutes');
const aiRoutes         = require('./routes/aiRoutes');
const agentRoutes      = require('./routes/agentRoutes');
const monitoringRoutes = require('./routes/monitoringRoutes');
const onboardingRoutes = require('./routes/onboardingRoutes');
const projectRoutes    = require('./routes/projectRoutes');
const documentRoutes   = require('./routes/documentRoutes');
const workdayTimelineRoutes = require('./routes/workdayTimelineRoutes');

const Employee  = require('./models/Employee');
const { verifyToken } = require('./config/jwtConfig');
const redisStore = require('./services/redisStore');

// ── App Setup & CORS Resolver ─────────────────────────────────────────────────
const app    = express();
app.set('trust proxy', 1);
const server = http.createServer(app);

const getAllowedOrigins = () => {
  const configured = process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:3000';
  return configured.split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
};

const checkOriginAllowed = (origin) => {
  if (!origin) return true; // Allow non-browser requests (health probes, curl)
  const allowed = getAllowedOrigins();
  const normalized = origin.replace(/\/$/, '');
  return allowed.includes(normalized);
};

const corsOptions = {
  origin: (origin, callback) => {
    if (checkOriginAllowed(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`CORS blocked for origin: ${origin}`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
};

const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      if (checkOriginAllowed(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Socket.io CORS blocked for origin: ${origin}`));
    },
    methods: ['GET', 'POST'],
    credentials: true
  }
});

// ── Connect DB ────────────────────────────────────────────────────────────────
connectDB();

// ── Security Headers Middleware (Phase 7 Security Hardening) ──────────────────
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' ws: wss:;");
  next();
});

// ── Global Middleware ─────────────────────────────────────────────────────────
app.use(cors(corsOptions));
app.use((err, req, res, next) => {
  if (err && err.message && err.message.includes('CORS blocked')) {
    return res.status(403).json({ success: false, message: 'Forbidden: CORS origin rejected.' });
  }
  next(err);
});
app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use((req, res, next) => {
  req.io = io;
  next();
});
if (process.env.NODE_ENV === 'production') {
  app.use(morgan(':remote-addr - :remote-user [:date[iso]] ":method :url HTTP/:http-version" :status :res[content-length] - :response-time ms'));
} else {
  app.use(morgan('dev'));
}

// ── NoSQL Query Sanitizer (Phase 7 Protection) ────────────────────────────────
const sanitizeNoSql = (obj) => {
  if (obj && typeof obj === 'object') {
    for (const key of Object.keys(obj)) {
      if (key.startsWith('$') || key.includes('.')) {
        delete obj[key];
      } else {
        sanitizeNoSql(obj[key]);
      }
    }
  }
};
app.use((req, res, next) => {
  if (req.body) sanitizeNoSql(req.body);
  if (req.query) sanitizeNoSql(req.query);
  if (req.params) sanitizeNoSql(req.params);
  next();
});

// ── Distributed Rate Limiter Middleware (Phase 8 Redis + Safe Fallback) ────────
const rateLimitMap = new Map();
const applyInMemoryRateLimit = (key, windowMs, maxRequests, res) => {
  const now = Date.now();
  const record = rateLimitMap.get(key) || { count: 0, resetTime: now + windowMs };
  if (now > record.resetTime) {
    record.count = 1;
    record.resetTime = now + windowMs;
  } else {
    record.count++;
  }
  rateLimitMap.set(key, record);
  res.setHeader('X-RateLimit-Limit', maxRequests);
  res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - record.count));
  res.setHeader('X-RateLimit-Store', 'memory');
  return record.count > maxRequests;
};

const rateLimiter = (windowMs = 60000, maxRequests = 200, store = redisStore) => async (req, res, next) => {
  const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
  const key = `swmi:rl:${ip}_${req.baseUrl || req.path}`;

  if (store && store.isConfigured()) {
    try {
      const count = await store.incrementWithWindow(key, windowMs);
      res.setHeader('X-RateLimit-Limit', maxRequests);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - count));
      res.setHeader('X-RateLimit-Store', 'redis');
      if (count > maxRequests) {
        return res.status(429).json({ message: 'Too many requests, please slow down.' });
      }
      return next();
    } catch (err) {
      console.error('Redis rate-limit error:', err.message);
      if (process.env.NODE_ENV === 'production' && process.env.RATE_LIMIT_FAIL_CLOSED === 'true') {
        return res.status(503).json({ message: 'Rate limiting service temporarily unavailable.' });
      }
      // Emergency in-memory fallback: never allow unrestricted API access
      if (applyInMemoryRateLimit(key, windowMs, maxRequests, res)) {
        return res.status(429).json({ message: 'Too many requests, please slow down.' });
      }
      return next();
    }
  }

  if (applyInMemoryRateLimit(key, windowMs, maxRequests, res)) {
    return res.status(429).json({ message: 'Too many requests, please slow down.' });
  }
  return next();
};
app.use('/api', rateLimiter(60000, 300));

// Periodic cleanup of rateLimitMap
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of rateLimitMap.entries()) {
    if (now > v.resetTime) rateLimitMap.delete(k);
  }
}, 120000);

// ── Mount API Routes ──────────────────────────────────────────────────────────
app.use('/api/employees', employeeRoutes);  // also handles /api/auth/*
app.use('/api/auth',      employeeRoutes);
app.use('/api/tasks',     taskRoutes);
app.use('/api/activities',actRoutes);
app.use('/api/teams',     teamRoutes);
app.use('/api/leaves',    leaveRoutes);
app.use('/api',           websiteActivityRoutes);
app.use('/api/attendance',attendanceRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/manager',   managerRoutes);
app.use('/api/ml',        mlRoutes);
app.use('/api/ai',        rateLimiter(60000, 40), aiRoutes);
app.use('/api/agent',     rateLimiter(60000, 40), agentRoutes);
app.use('/api/monitoring',rateLimiter(60000, 120), monitoringRoutes);
app.use('/api/onboarding',rateLimiter(60000, 30), onboardingRoutes);
app.use('/api/projects',  projectRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/workday-timeline', rateLimiter(60000, 120), workdayTimelineRoutes);

// ── Health & Operational Telemetry Check (Phase 9 Hardening) ────────────────
app.get('/api/health', (req, res) => {
  const mem = process.memoryUsage();
  const dbHealth = typeof connectDB.getDbHealth === 'function'
    ? connectDB.getDbHealth()
    : { status: 'healthy', state: 'connected' };

  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    version: '2.0.0',
    uptimeSeconds: Math.floor(process.uptime()),
    service: 'EmpMonitor Production API',
    database: {
      status: dbHealth.status,
      state: dbHealth.state,
      host: dbHealth.host,
      name: dbHealth.name,
      pool: {
        min: dbHealth.minPoolSize,
        max: dbHealth.maxPoolSize
      }
    },
    memory: {
      rssMB: Math.round(mem.rss / (1024 * 1024) * 10) / 10,
      heapTotalMB: Math.round(mem.heapTotal / (1024 * 1024) * 10) / 10,
      heapUsedMB: Math.round(mem.heapUsed / (1024 * 1024) * 10) / 10
    },
    realtime: {
      socketEngine: 'Socket.io',
      activeConnections: io?.engine?.clientsCount || 0
    },
    redis: redisStore.getStatus()
  });
});

// ── Socket.io — Real-time Authenticated Events (Phase 3 Security) ─────────────
io.use(async (socket, next) => {
  try {
    if (socket.handshake.query?.token) {
      return next(new Error('Authentication error: Query-string tokens are not permitted'));
    }

    const rawToken = socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

    if (!rawToken) {
      return next(new Error('Authentication error: Missing token'));
    }

    const decoded = verifyToken(rawToken);
    const emp = await Employee.findById(decoded.id).select('-password -refreshTokens -activationTokenHash -passwordResetTokenHash');
    if (!emp || emp.status === 'disabled' || emp.status === 'terminated') {
      return next(new Error('Authentication error: Invalid or inactive user'));
    }

    socket.user = emp;
    next();
  } catch (err) {
    next(new Error('Authentication error: ' + err.message));
  }
});

io.on('connection', (socket) => {
  const user = socket.user;
  console.log(`🔌 Authenticated socket connected: ${socket.id} (${user?.email}, ${user?.role})`);

  // User-isolated room
  socket.join(`user_${user._id}`);

  // Department-isolated room
  if (user.department) {
    socket.join(`dept_${user.department}`);
  }

  // Admin global room (Server-verified authorization)
  const isAdm = user.isAdmin || user.role === 'admin' || user.role === 'System Administrator';
  if (isAdm) {
    socket.join('admin_room');
  }

  // Client Room Subscription Guard: strict allowlist + RBAC
  socket.on('join_room', (roomName, callback) => {
    if (typeof roomName !== 'string' || !roomName.trim()) {
      const err = { message: 'Unauthorized: invalid room name.' };
      if (typeof callback === 'function') callback({ error: err.message });
      return socket.emit('error', err);
    }
    const cleanRoom = roomName.trim();
    const isAllowedPrefix = cleanRoom === 'admin_room' || cleanRoom.startsWith('dept_') || cleanRoom.startsWith('user_');
    if (!isAllowedPrefix) {
      const err = { message: `Unauthorized: room (${cleanRoom}) is not in the permitted room allowlist.` };
      if (typeof callback === 'function') callback({ error: err.message });
      return socket.emit('error', err);
    }
    if (cleanRoom === 'admin_room' && !isAdm) {
      const err = { message: 'Unauthorized: admin_room requires administrator privileges.' };
      if (typeof callback === 'function') callback({ error: err.message });
      return socket.emit('error', err);
    }
    if (cleanRoom.startsWith('dept_') && cleanRoom !== `dept_${user.department}` && !isAdm) {
      const err = { message: `Unauthorized: cannot join external department room (${cleanRoom}).` };
      if (typeof callback === 'function') callback({ error: err.message });
      return socket.emit('error', err);
    }
    if (cleanRoom.startsWith('user_') && cleanRoom !== `user_${user._id}` && !isAdm) {
      const err = { message: `Unauthorized: cannot join another user's private room (${cleanRoom}).` };
      if (typeof callback === 'function') callback({ error: err.message });
      return socket.emit('error', err);
    }
    socket.join(cleanRoom);
    if (typeof callback === 'function') callback({ success: true, room: cleanRoom });
  });

  const sanitizeSocketPayload = (data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    const { actor, employeeId, employee, department, isAdmin: _ia, role: _r, ...safeFields } = data;
    return safeFields;
  };

  // Employee status change (department & admin scoped, server-enforced identity)
  socket.on('status_change', (data) => {
    const safe = sanitizeSocketPayload(data);
    io.to('admin_room').to(`dept_${user.department}`).emit('status_updated', {
      ...safe,
      actor: user._id,
      employeeId: user._id,
      employee: user.name,
      department: user.department
    });
  });

  // New activity (department-scoped / admin-scoped, server-enforced identity)
  socket.on('new_activity', (data) => {
    const safe = {
      ...sanitizeSocketPayload(data),
      actor: user._id,
      employeeId: user._id,
      employee: user.name,
      department: user.department
    };
    if (isAdm) {
      io.to('admin_room').emit('activity_feed', safe);
    } else {
      io.to(`dept_${user.department}`).to('admin_room').emit('activity_feed', safe);
    }
  });

  // Inactivity alert (server-enforced identity)
  socket.on('inactivity_alert', (data) => {
    const safe = sanitizeSocketPayload(data);
    io.to('admin_room').emit('admin_alert', {
      ...safe,
      type: 'inactivity',
      actor: user._id,
      employeeId: user._id,
      employee: user.name,
      department: user.department
    });
  });

  socket.on('disconnect', () => {
    console.log('🔌 Client disconnected:', socket.id);
  });
});

// ── Distributed Inactivity Check (Phase 8 Redis Cooldown Lock + Safe Fallback) ─
const inactivityAlertCooldowns = new Map(); // employeeId -> timestamp

const runInactivityCheck = async (ioInstance = io, store = redisStore) => {
  const threshold = new Date(Date.now() - 30 * 60 * 1000); // 30 min inactivity threshold
  const alertCooldown = 60 * 60 * 1000; // 1-hour cooldown per inactive employee
  const now = Date.now();
  let alertsEmitted = 0;

  try {
    const inactive = await Employee.find({
      status: 'active',
      lastSeen: { $lt: threshold },
    }).select('name email lastSeen department');

    for (const emp of inactive) {
      const empId = emp._id.toString();
      let shouldAlert = false;

      if (store && store.isConfigured()) {
        try {
          shouldAlert = await store.acquireCooldownLock(`swmi:inactivity:${empId}`, alertCooldown);
        } catch (redisErr) {
          console.error('Redis inactivity cooldown error:', redisErr.message);
          if (process.env.INACTIVITY_FAIL_SAFE === 'skip') {
            shouldAlert = false;
          } else {
            const lastAlerted = inactivityAlertCooldowns.get(empId) || 0;
            if (now - lastAlerted >= alertCooldown) {
              inactivityAlertCooldowns.set(empId, now);
              shouldAlert = true;
            }
          }
        }
      } else {
        const lastAlerted = inactivityAlertCooldowns.get(empId) || 0;
        if (now - lastAlerted >= alertCooldown) {
          inactivityAlertCooldowns.set(empId, now);
          shouldAlert = true;
        }
      }

      if (shouldAlert) {
        alertsEmitted++;
        ioInstance.to('admin_room').emit('admin_alert', {
          type: 'inactivity',
          employee: emp.name,
          employeeId: emp._id,
          department: emp.department,
          lastSeen: emp.lastSeen,
          message: `${emp.name} inactive for 30+ minutes`,
        });
      }
    }

    // Prune stale local fallback cache entries (> 24 hours)
    if (inactivityAlertCooldowns.size > 5000) {
      for (const [id, ts] of inactivityAlertCooldowns.entries()) {
        if (now - ts > 24 * 60 * 60 * 1000) {
          inactivityAlertCooldowns.delete(id);
        }
      }
    }
  } catch (err) {
    console.error('Inactivity check error:', err.message);
  }
  return alertsEmitted;
};

const inactivityInterval = setInterval(() => runInactivityCheck(io, redisStore), 5 * 60 * 1000);

// ── Start Server ──────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`\n🚀 EmpMonitor Server running on port ${PORT}`);
  console.log(`📡 Socket.io real-time enabled`);
  console.log(`🗄️  MongoDB: ${process.env.MONGO_URI ? 'Connected' : 'Waiting...'}`);
  console.log(`⚡ Rate-Limit/Cooldown Store: ${redisStore.isConfigured() ? 'Redis Distributed' : 'In-Memory Single-Instance'}\n`);
});

// ── Graceful Shutdown (Phase 10 Production Hardening) ─────────────────────────
const gracefulShutdown = (signal) => {
  console.log(`\n🛑 Received ${signal}. Starting graceful shutdown...`);
  clearInterval(inactivityInterval);
  server.close(async () => {
    console.log('HTTP and Socket.io server closed.');
    try {
      await redisStore.disconnect();
      const mongoose = require('mongoose');
      await mongoose.connection.close(false);
      console.log('MongoDB and Redis connections closed cleanly.');
      process.exit(0);
    } catch (err) {
      console.error('Error during connection termination:', err.message);
      process.exit(1);
    }
  });

  setTimeout(() => {
    console.error('Forced shutdown: Timed out waiting for active connections to close.');
    process.exit(1);
  }, 10000).unref();
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = { app, server, io, rateLimiter, runInactivityCheck };
