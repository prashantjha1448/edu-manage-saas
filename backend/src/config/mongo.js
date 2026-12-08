import mongoose from 'mongoose';
import { sanitizeLogMessage } from '../utils/logger.js';

let listenersRegistered = false;

const registerMongoListeners = () => {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('error', (err) => {
    console.error('[MongoDB] connection error:', sanitizeLogMessage(err?.message || 'Unknown error'));
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] disconnected (waiting for automatic reconnect)');
  });

  mongoose.connection.on('reconnected', () => {
    console.log(`[MongoDB (${mongoose.connection.name || 'default'})] reconnected successfully`);
  });
};

const TRANSIENT_MONGO_RE = /ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|Server selection timed out/i;

export const connectMongo = async ({ retries = 3, delayMs = 2000 } = {}) => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn('MONGODB_URI not set — MongoDB notifications & feed features disabled.');
    return false;
  }

  registerMongoListeners();

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        maxPoolSize: 10,
      });
      console.log(`[MongoDB (${mongoose.connection.name})] connected successfully`);
      return true;
    } catch (err) {
      const safeErr = sanitizeLogMessage(err?.message || 'Unknown error');
      const shouldRetry = attempt < retries && TRANSIENT_MONGO_RE.test(safeErr);
      if (!shouldRetry) {
        console.warn(`[MongoDB] connection failed (degraded): ${safeErr}`);
        return false;
      }
      console.warn(`[MongoDB] startup retry ${attempt}/${retries}: ${safeErr}`);
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }

  return false;
};

export const disconnectMongo = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

export const isMongoReady = () => mongoose.connection.readyState === 1;

export const pingMongo = async () => {
  if (!isMongoReady() || !mongoose.connection.db) return false;
  try {
    await mongoose.connection.db.admin().ping();
    return true;
  } catch {
    return false;
  }
};
