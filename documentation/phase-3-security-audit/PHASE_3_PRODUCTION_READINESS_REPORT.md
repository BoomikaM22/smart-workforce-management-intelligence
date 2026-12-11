# SWMI Phase 3 — Production Readiness Report (Redis, MongoDB & Environment)

## 1. Redis Distributed Store (`server/services/redisStore.js`)
- **Implementation:** Zero-dependency RESP2 TCP/TLS client supporting `PING`, `INCR` + `PEXPIRE` sliding/fixed rate-limit windows, and `SET ... PX ... NX` distributed inactivity cooldown locks.
- **Local Verification:** Verified via `server/test_phase8_unified.js` (16/16 passed) including multi-instance `INCR`, `SET NX PX` lock exclusivity, and unreachable-Redis fail-safe handling.
- **Current Runtime State:** `REDIS_URL` is unset in local `server/.env`, so `/api/health` accurately reports `"redis":{"configured":false,"connected":false,"mode":"in-memory-single-instance","target":null}`.
- **Infrastructure Limitation:** Multi-instance horizontal rate limiting and distributed cooldowns require provisioning an external Redis instance (`REDIS_URL=redis://...` or `rediss://...`).

## 2. MongoDB Transactions (`server/utils/dbTransaction.js`)
- **Implementation:** `withTransaction()` starts a Mongoose session transaction and falls back to sequential execution only on standalone replica-set errors unless `REQUIRE_REPLICA_SET_TRANSACTIONS=true`.
- **Local Verification:** Verified in `test_phase8_unified.js` for both standalone fallback and replica-set commit/abort rollback behavior.
- **Infrastructure Limitation:** Local `mongod` (`mongodb-community@8.0`) runs as a standalone instance; strict multi-document ACID rollback in production requires MongoDB Atlas or a configured replica set.

## 3. Environment & Runtime Hardening
- **Production Secrets:** `validateEnv.js` and `jwtConfig.js` enforce `>=32`-char non-default `JWT_SECRET` when `NODE_ENV=production`.
- **Reverse Proxy / Cookies:** Refresh cookies use `httpOnly: true`, `sameSite: 'lax'`, `path: '/api'`, and `secure: process.env.NODE_ENV === 'production'`. Behind a TLS-terminating reverse proxy in production, `app.set('trust proxy', 1)` should be configured if rate-limiting by `req.ip` and issuing secure cookies.
