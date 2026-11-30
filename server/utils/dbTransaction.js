const mongoose = require('mongoose');

/**
 * MongoDB Transaction Runner with graceful standalone fallback.
 *
 * ARCHITECTURAL ACID NOTE:
 * Multi-document transactions require a MongoDB replica set or sharded cluster.
 * On standalone MongoDB instances without replica sets, session.startTransaction()
 * throws "Transaction numbers are only allowed on a replica set member or mongos".
 * When that specific error occurs, this helper falls back to sequential execution
 * unless REQUIRE_REPLICA_SET_TRANSACTIONS === 'true'.
 */
const withTransaction = async (workFn, options = {}) => {
  const mongooseInstance = options.mongooseInstance || mongoose;
  const session = await mongooseInstance.startSession();
  try {
    session.startTransaction();
    const result = await workFn(session);
    await session.commitTransaction();
    return { result, transactional: true };
  } catch (err) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    const isStandaloneErr =
      err.message &&
      (err.message.includes('replica set') || err.message.includes('Transaction numbers'));

    if (isStandaloneErr && process.env.REQUIRE_REPLICA_SET_TRANSACTIONS !== 'true') {
      console.warn('⚠️  [MongoDB Standalone Fallback] Executing multi-document operations sequentially without atomic rollback.');
      const result = await workFn(null);
      return { result, transactional: false };
    }
    throw err;
  } finally {
    session.endSession();
  }
};

module.exports = { withTransaction };
