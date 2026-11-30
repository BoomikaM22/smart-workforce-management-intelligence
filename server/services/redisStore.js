const net = require('net');
const tls = require('tls');

/**
 * Lightweight, zero-dependency Redis RESP2 TCP/TLS client for distributed
 * rate limiting and inactivity cooldown locking across horizontal instances.
 */
class RedisStore {
  constructor() {
    this.url = process.env.REDIS_URL || '';
    this.socket = null;
    this.connected = false;
    this.connectingPromise = null;
    this.buffer = Buffer.alloc(0);
    this.pending = [];
    this.commandTimeoutMs = Number(process.env.REDIS_COMMAND_TIMEOUT_MS) || 1500;
  }

  isConfigured() {
    return Boolean(this.url && this.url.trim());
  }

  getStatus() {
    let urlRedacted = null;
    if (this.isConfigured()) {
      try {
        const u = new URL(this.url);
        urlRedacted = `${u.protocol}//${u.hostname}:${u.port || 6379}`;
      } catch {
        urlRedacted = 'invalid-url';
      }
    }
    return {
      configured: this.isConfigured(),
      connected: this.connected,
      mode: this.isConfigured() ? 'redis-distributed' : 'in-memory-single-instance',
      target: urlRedacted
    };
  }

  _encodeCommand(args) {
    let out = `*${args.length}\r\n`;
    for (const arg of args) {
      const str = String(arg);
      out += `$${Buffer.byteLength(str)}\r\n${str}\r\n`;
    }
    return out;
  }

  _parseResponses() {
    while (this.pending.length > 0 && this.buffer.length > 0) {
      const parsed = this._tryReadValue(0);
      if (!parsed) break;
      this.buffer = this.buffer.subarray(parsed.nextOffset);
      const item = this.pending.shift();
      clearTimeout(item.timer);
      if (parsed.error) {
        item.reject(new Error(parsed.value));
      } else {
        item.resolve(parsed.value);
      }
    }
  }

  _tryReadValue(offset) {
    if (offset >= this.buffer.length) return null;
    const prefix = String.fromCharCode(this.buffer[offset]);
    const crlf = this.buffer.indexOf('\r\n', offset);
    if (crlf === -1) return null;

    const line = this.buffer.subarray(offset + 1, crlf).toString('utf8');
    if (prefix === '+' || prefix === '-') {
      return { value: line, error: prefix === '-', nextOffset: crlf + 2 };
    }
    if (prefix === ':') {
      return { value: parseInt(line, 10), error: false, nextOffset: crlf + 2 };
    }
    if (prefix === '$') {
      const len = parseInt(line, 10);
      if (len === -1) {
        return { value: null, error: false, nextOffset: crlf + 2 };
      }
      const start = crlf + 2;
      const end = start + len;
      if (this.buffer.length < end + 2) return null;
      return { value: this.buffer.subarray(start, end).toString('utf8'), error: false, nextOffset: end + 2 };
    }
    return null;
  }

  async connect(overrideUrl = null) {
    if (overrideUrl) this.url = overrideUrl;
    if (!this.isConfigured()) return false;
    if (this.connected && this.socket && !this.socket.destroyed) return true;
    if (this.connectingPromise) return this.connectingPromise;

    this.connectingPromise = new Promise((resolve, reject) => {
      let parsedUrl;
      try {
        parsedUrl = new URL(this.url);
      } catch (err) {
        this.connectingPromise = null;
        return reject(new Error('Invalid REDIS_URL format.'));
      }

      const isTls = parsedUrl.protocol === 'rediss:';
      const port = Number(parsedUrl.port) || 6379;
      const host = parsedUrl.hostname || '127.0.0.1';
      const password = parsedUrl.password ? decodeURIComponent(parsedUrl.password) : null;
      const dbIndex = parsedUrl.pathname && parsedUrl.pathname.length > 1
        ? parseInt(parsedUrl.pathname.slice(1), 10)
        : 0;

      const connector = isTls ? tls : net;
      const sock = connector.createConnection({ host, port });
      sock.setTimeout(this.commandTimeoutMs);

      const failAll = (err) => {
        this.connected = false;
        this.connectingPromise = null;
        while (this.pending.length > 0) {
          const item = this.pending.shift();
          clearTimeout(item.timer);
          item.reject(err);
        }
      };

      sock.on('data', (chunk) => {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        this._parseResponses();
      });

      sock.on('error', (err) => {
        failAll(err);
        reject(err);
      });

      sock.on('close', () => {
        failAll(new Error('Redis connection closed.'));
      });

      sock.on('connect', async () => {
        this.socket = sock;
        this.connected = true;
        this.connectingPromise = null;
        try {
          if (password) await this.sendCommand(['AUTH', password]);
          if (dbIndex > 0 && !isNaN(dbIndex)) await this.sendCommand(['SELECT', dbIndex]);
          resolve(true);
        } catch (authErr) {
          this.disconnect().catch(() => {});
          reject(authErr);
        }
      });
    });

    return this.connectingPromise;
  }

  sendCommand(args) {
    return new Promise((resolve, reject) => {
      if (!this.connected || !this.socket || this.socket.destroyed) {
        return reject(new Error('Redis socket is not connected.'));
      }
      const timer = setTimeout(() => {
        const idx = this.pending.findIndex(p => p.reject === reject);
        if (idx !== -1) this.pending.splice(idx, 1);
        reject(new Error('Redis command timed out.'));
      }, this.commandTimeoutMs);

      this.pending.push({ resolve, reject, timer });
      this.socket.write(this._encodeCommand(args));
    });
  }

  async ping() {
    await this.connect();
    return this.sendCommand(['PING']);
  }

  /**
   * Atomic sliding/fixed window counter via INCR + PEXPIRE.
   */
  async incrementWithWindow(key, windowMs) {
    await this.connect();
    const count = await this.sendCommand(['INCR', key]);
    if (count === 1) {
      await this.sendCommand(['PEXPIRE', key, Math.max(1000, Math.round(windowMs))]);
    }
    return count;
  }

  /**
   * Atomic distributed cooldown lock via SET key 1 PX ttlMs NX.
   * Returns true if lock acquired, false if already locked.
   */
  async acquireCooldownLock(key, ttlMs) {
    await this.connect();
    const res = await this.sendCommand(['SET', key, String(Date.now()), 'PX', Math.max(1000, Math.round(ttlMs)), 'NX']);
    return res === 'OK';
  }

  async disconnect() {
    if (this.socket && !this.socket.destroyed) {
      try {
        if (this.connected) {
          await Promise.race([
            this.sendCommand(['QUIT']).catch(() => {}),
            new Promise(r => setTimeout(r, 300))
          ]);
        }
      } finally {
        this.socket.destroy();
      }
    }
    this.connected = false;
    this.socket = null;
    this.buffer = Buffer.alloc(0);
  }
}

module.exports = new RedisStore();
module.exports.RedisStore = RedisStore;
