const mongoose = require('mongoose');

// Configure connection lifecycle monitoring once
let listenersConfigured = false;
const setupConnectionListeners = () => {
  if (listenersConfigured) return;
  listenersConfigured = true;

  mongoose.connection.on('connected', () => {
    console.log(`✅ MongoDB Connection Established [Database: ${mongoose.connection.name}]`);
  });

  mongoose.connection.on('error', (err) => {
    // Safe error logging without exposing credentials
    console.error(`❌ MongoDB Connection Error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('⚠️  MongoDB Connection Lost. Driver handling automatic reconnect...');
  });

  mongoose.connection.on('reconnected', () => {
    console.log('🔄 MongoDB Reconnected Successfully.');
  });
};

const connectDB = async () => {
  setupConnectionListeners();
  try {
    const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/emp-monitor';
    const maxPoolSize = parseInt(process.env.MONGO_MAX_POOL_SIZE, 10) || 50;
    const minPoolSize = parseInt(process.env.MONGO_MIN_POOL_SIZE, 10) || 10;

    const conn = await mongoose.connect(uri, {
      maxPoolSize,
      minPoolSize,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      heartbeatFrequencyMS: 10000
    });

    console.log(`✅ MongoDB Connected: ${conn.connection.host} (Pool: min=${minPoolSize}, max=${maxPoolSize})`);
    return conn;
  } catch (error) {
    console.error('❌ MongoDB initial connection failure:', error.message);
    process.exit(1);
  }
};

const getDbHealth = (conn = mongoose.connection) => {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const readyState = conn ? conn.readyState : 0;
  return {
    status: readyState === 1 ? 'healthy' : 'degraded',
    state: states[readyState] || 'unknown',
    host: conn ? (conn.host || 'unknown') : 'unknown',
    name: conn ? (conn.name || 'unknown') : 'unknown',
    maxPoolSize: parseInt(process.env.MONGO_MAX_POOL_SIZE, 10) || 50,
    minPoolSize: parseInt(process.env.MONGO_MIN_POOL_SIZE, 10) || 10
  };
};

// Allow executing directly to test connection: node server/config/db.js
if (require.main === module) {
  require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
  connectDB();
}

connectDB.getDbHealth = getDbHealth;
module.exports = connectDB;
