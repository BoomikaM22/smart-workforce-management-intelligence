const jwt = require('jsonwebtoken');

/**
 * Validates the JWT secret according to production standards.
 * Enforces minimum length and rejects well-known insecure defaults in production.
 */
const getValidatedJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || typeof secret !== 'string' || secret.trim() === '') {
    throw new Error('FATAL: JWT_SECRET environment variable is required and cannot be empty.');
  }

  const isProduction = process.env.NODE_ENV === 'production';
  const insecureDefaults = [
    'emp_monitor_secret_key_2026',
    'empmonitorsecret',
    'secret',
    'jwtsecret',
    'changeme',
    'password',
    '123456',
    'admin'
  ];

  if (isProduction) {
    if (insecureDefaults.includes(secret.toLowerCase())) {
      throw new Error(`CRITICAL: Insecure default JWT_SECRET detected in production environment. Configure a cryptographically random secret with at least 32 characters.`);
    }
    if (secret.length < 32) {
      throw new Error(`CRITICAL: JWT_SECRET is too short for production (${secret.length} chars). Minimum recommended length is 32 characters.`);
    }
  }

  return secret;
};

const JWT_SECRET = getValidatedJwtSecret();
const JWT_ALGORITHM = 'HS256';
const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY = '7d';

/**
 * Signs an access token with standard 15-minute expiration and HS256.
 */
const signAccessToken = (payload) => {
  return jwt.sign(payload, JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: ACCESS_TOKEN_EXPIRY
  });
};

/**
 * Signs a refresh token with 7-day expiration and HS256.
 */
const signRefreshToken = (payload) => {
  return jwt.sign(payload, JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: REFRESH_TOKEN_EXPIRY
  });
};

/**
 * Verifies any token with strict HS256 algorithm enforcement.
 * Rejects tokens signed with different or 'none' algorithms.
 */
const verifyToken = (token) => {
  if (!token || typeof token !== 'string') {
    throw new Error('Token is missing or invalid.');
  }
  return jwt.verify(token, JWT_SECRET, {
    algorithms: [JWT_ALGORITHM]
  });
};

module.exports = {
  JWT_SECRET,
  JWT_ALGORITHM,
  ACCESS_TOKEN_EXPIRY,
  REFRESH_TOKEN_EXPIRY,
  signAccessToken,
  signRefreshToken,
  verifyToken,
  getValidatedJwtSecret
};
