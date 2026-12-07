import mongoose from 'mongoose';

export const connectMongo = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn('MONGODB_URI not set — MongoDB notifications & feed features disabled.');
    return false;
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
    });
    console.log(`[MongoDB (${mongoose.connection.name})] connected successfully`);
    return true;
  } catch (err) {
    console.warn(`[MongoDB] connection failed (degraded): ${err.message}`);
    return false;
  }
};

export const disconnectMongo = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

export const isMongoReady = () => mongoose.connection.readyState === 1;
