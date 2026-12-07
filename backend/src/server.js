import 'dotenv/config';
import app from './app.js';
import { pool, TestDB } from './config/db.js';
import { validateEnv } from './config/env.js';
import { connectMongo, disconnectMongo } from './config/mongo.js';
import { connectRedis, disconnectRedis } from './config/redis.js';
import { verifyCloudinaryConnection } from './utils/cloudinary.js';

const PORT = process.env.PORT || 8000;

validateEnv();
await TestDB();
await Promise.all([connectMongo(), connectRedis(), verifyCloudinaryConnection()]);

const server = app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

const shutdown = (signal) => {
  console.log(`${signal} received. Closing HTTP server and DB connections...`);
  server.close(async () => {
    try {
      await Promise.all([pool.end(), disconnectMongo(), disconnectRedis()]);
      console.log('Shutdown complete.');
      process.exit(0);
    } catch (err) {
      console.error('Error during shutdown:', err.message);
      process.exit(1);
    }
  });

  // Force exit if connections hang beyond 10 seconds
  setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    process.exit(1);
  }, 10_000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => {
  console.error('Unhandled Promise Rejection:', err);
});



