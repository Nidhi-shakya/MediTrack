const dns = require('dns');
const mongoose = require('mongoose');

let isConnected = false;
let fallbackMode = false;

const connectDB = async () => {
  const uri = process.env.MONGODB_URI;
  const isProd = process.env.NODE_ENV === 'production';

  if (uri && uri.startsWith('mongodb+srv://')) {
    try {
      dns.setServers(['8.8.8.8', '8.8.4.4']);
    } catch (e) {}
  }

  if (!uri || uri.includes('cluster0.abcde.mongodb.net') || uri.includes('<db_password>')) {
    if (isProd) {
      console.error('❌ [Production Security Error] MONGODB_URI is missing or uses a placeholder. In-memory fallback is disabled in production.');
      throw new Error('MONGODB_URI is required in production.');
    }

    console.log('ℹ️ [Development/Test Mode] MONGODB_URI not configured. Using in-memory store.');
    fallbackMode = true;
    return false;
  }

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      family: 4,
    });

    isConnected = true;
    fallbackMode = false;
    console.log(`✅ [MongoDB Atlas Connected] Host: ${conn.connection.host}`);
    return true;
  } catch (error) {
    isConnected = false;
    if (isProd) {
      console.error(`❌ [Production DB Error] ${error.message}. Refusing in-memory fallback in production.`);
      throw error;
    }

    fallbackMode = true;
    console.warn(`⚠️ [MongoDB Connection Warning] ${error.message}`);
    console.log('ℹ️ Activating in-memory database store for non-production environment.');
    return false;
  }
};

mongoose.connection.on('disconnected', () => {
  isConnected = false;
  console.warn('⚠️ MongoDB connection lost.');
});

mongoose.connection.on('reconnected', () => {
  isConnected = true;
  fallbackMode = false;
  console.log('🔄 MongoDB reconnected successfully.');
});

mongoose.connection.on('error', (err) => {
  console.error(`❌ MongoDB connection error: ${err.message}`);
});

const getDatabaseStatus = () => {
  return {
    isConnected,
    fallbackMode,
    mode: isConnected
      ? 'MongoDB Atlas (Cloud Cluster)'
      : process.env.NODE_ENV === 'production'
      ? 'Database Unavailable'
      : 'In-Memory Development Store',
    readyState: mongoose.connection.readyState,
  };
};

module.exports = {
  connectDB,
  getDatabaseStatus,
};
