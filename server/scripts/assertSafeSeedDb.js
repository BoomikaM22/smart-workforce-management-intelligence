/**
 * Shared fail-safe guard for SWMI demo/test seed scripts.
 * Rejects missing URIs, the frozen 'emp-monitor' database, and any production target.
 */
function assertSafeSeedDb(rawUri) {
  if (!rawUri || typeof rawUri !== 'string' || !rawUri.trim()) {
    throw new Error('CRITICAL SAFETY ABORT: MONGO_URI must be explicitly configured (emp-monitor-demo or emp-monitor-test).');
  }

  const trimmed = rawUri.trim();
  const dbName = trimmed.split('/').pop().split('?')[0].trim().toLowerCase();

  if (dbName === 'emp-monitor' || dbName.includes('prod') || dbName.includes('production')) {
    throw new Error(`CRITICAL SAFETY ABORT: Refusing to run seed script against protected database "${dbName}".`);
  }

  if (!['emp-monitor-demo', 'emp-monitor-test'].includes(dbName)) {
    throw new Error(`CRITICAL SAFETY ABORT: Seed scripts only permit "emp-monitor-demo" or "emp-monitor-test" (received "${dbName || 'empty'}").`);
  }

  return trimmed;
}

module.exports = { assertSafeSeedDb };
