/* MongoDB connection helper using MONGO_URL (local by default, ready for cloud Atlas URL). */
const mongoose = require('mongoose');

let status = {
  connected: false,
  mongoUrl: '',
  error: null
};

async function connectMongo(mongoUrl) {
  const url = String(mongoUrl || '').trim();
  status.mongoUrl = url;

  if (!url) {
    status.connected = false;
    status.error = 'MONGO_URL is not configured.';
    return { ...status };
  }

  if (mongoose.connection.readyState === 1) {
    status.connected = true;
    status.error = null;
    return { ...status };
  }

  try {
    await mongoose.connect(url, { serverSelectionTimeoutMS: 3500 });
    status.connected = true;
    status.error = null;
    return { ...status };
  } catch (err) {
    status.connected = false;
    status.error = err ? err.message : 'MongoDB connection failed.';
    return { ...status };
  }
}

function isMongoConnected() {
  return status.connected && mongoose.connection.readyState === 1;
}

function getMongoStatus() {
  return {
    connected: isMongoConnected(),
    storage: isMongoConnected() ? 'mongodb' : 'json-fallback',
    error: status.error
  };
}

async function disconnectMongo() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  status.connected = false;
}

module.exports = {
  connectMongo,
  isMongoConnected,
  getMongoStatus,
  disconnectMongo
};
