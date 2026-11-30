/**
 * EmpMonitor Production Environment Variable Validator
 * Validates critical environment variables upon backend initialization.
 * Enforces production security standards (rejects insecure defaults, checks entropy, ensures required keys).
 */

const validateEnv = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const errors = [];
  const warnings = [];

  // 1. Port Validation
  const port = process.env.PORT;
  if (port && (isNaN(Number(port)) || Number(port) < 1 || Number(port) > 65535)) {
    errors.push(`PORT must be a valid port number (1-65535), received: "${port}"`);
  }

  // 2. MongoDB URI Validation
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    errors.push('MONGO_URI is required.');
  } else if (!mongoUri.startsWith('mongodb://') && !mongoUri.startsWith('mongodb+srv://')) {
    errors.push('MONGO_URI must begin with "mongodb://" or "mongodb+srv://".');
  }

  // 3. JWT Secret Validation
  const jwtSecret = process.env.JWT_SECRET;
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

  if (!jwtSecret) {
    errors.push('JWT_SECRET is required.');
  } else if (isProduction) {
    if (insecureDefaults.includes(jwtSecret.toLowerCase())) {
      errors.push(`CRITICAL: Insecure development JWT_SECRET detected in production environment. You must configure a cryptographically random secret with at least 32 characters.`);
    } else if (jwtSecret.length < 32) {
      errors.push(`JWT_SECRET is too short for production (${jwtSecret.length} chars). Minimum recommended length is 32 characters.`);
    }
  } else {
    if (insecureDefaults.includes(jwtSecret.toLowerCase())) {
      warnings.push('JWT_SECRET is using a known development default. Change this prior to production deployment.');
    }
  }

  // 4. Client / Frontend URL
  const clientUrl = process.env.CLIENT_URL || process.env.FRONTEND_URL;
  if (isProduction && !clientUrl) {
    warnings.push('CLIENT_URL / FRONTEND_URL is not set in production. Defaulting to CORS restrictions for http://localhost:3000.');
  }

  // 5. SMTP Configuration Check
  if (isProduction && !process.env.SMTP_HOST && !process.env.SENDGRID_API_KEY) {
    warnings.push('Neither SMTP_HOST nor SENDGRID_API_KEY is configured. System will operate in simulated email mode.');
  }

  // 6. Redis Distributed Store Validation (Optional in dev, recommended in clustered prod)
  const redisUrl = process.env.REDIS_URL;
  if (redisUrl && !redisUrl.startsWith('redis://') && !redisUrl.startsWith('rediss://')) {
    errors.push('REDIS_URL must begin with "redis://" or "rediss://".');
  } else if (isProduction && !redisUrl) {
    warnings.push('REDIS_URL is not configured. Rate limiting and inactivity cooldowns will run in single-instance memory mode.');
  }

  // 7. AI Provider Validation
  const aiProvider = process.env.AI_PROVIDER;
  if (aiProvider && !['anthropic', 'openai', 'deterministic'].includes(aiProvider.toLowerCase())) {
    errors.push(`AI_PROVIDER must be one of "anthropic", "openai", or "deterministic", received: "${aiProvider}".`);
  }

  // Output warnings if any
  if (warnings.length > 0) {
    console.warn('\n⚠️  [ENV CONFIGURATION WARNINGS]:');
    warnings.forEach(w => console.warn(`   - ${w}`));
  }

  // Handle fatal configuration errors
  if (errors.length > 0) {
    console.error('\n❌ [FATAL ENVIRONMENT CONFIGURATION ERRORS]:');
    errors.forEach(e => console.error(`   - ${e}`));
    console.error('\nServer startup aborted due to configuration errors.\n');
    throw new Error(`Environment validation failed with ${errors.length} error(s).`);
  }

  return { valid: true, warnings, isProduction };
};

module.exports = validateEnv;
