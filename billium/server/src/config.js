/* Centralized environment configuration for the Billium auth server. */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PRODUCTION = NODE_ENV === 'production';

function toInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function resolveDataDir() {
  const configured = process.env.DATA_DIR || './data';
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(__dirname, '..', configured);
}

function resolveJwtSecret(dataDir) {
  const configured = process.env.JWT_SECRET;
  if (configured && configured.trim()) return configured.trim();
  if (IS_PRODUCTION) {
    throw new Error(
      'JWT_SECRET is required in production. Generate one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"'
    );
  }
  const targetDir = dataDir || resolveDataDir();
  if (dataDir || process.env.NODE_ENV !== 'test') {
    const secretFile = path.join(targetDir, 'jwt-secret.key');
    try {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    } catch (_) {}
    try {
      fs.mkdirSync(targetDir, { recursive: true });
      const generated = `billium-${crypto.randomBytes(32).toString('hex')}`;
      fs.writeFileSync(secretFile, generated, { encoding: 'utf8', mode: 0o600 });
      return generated;
    } catch (_) {}
  }
  return `dev-only-${crypto.randomBytes(24).toString('hex')}`;
}

const config = {
  env: NODE_ENV,
  isProduction: IS_PRODUCTION,
  port: toInt(process.env.PORT, 4310),
  host: process.env.HOST || '127.0.0.1',
  dataDir: resolveDataDir(),
  mongoUrl: (process.env.MONGO_URL || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/billium').trim(),
  useMongo: toBool(process.env.USE_MONGO, NODE_ENV !== 'test'),
  trialDays: toInt(process.env.TRIAL_DAYS, 5),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  jwt: {
    secret: resolveJwtSecret(),
    issuer: process.env.JWT_ISSUER || 'billium-auth',
    audience: process.env.JWT_AUDIENCE || 'billium-app',
    tokenTtlDays: toInt(process.env.TOKEN_TTL_DAYS, 7)
  },
  reset: {
    tokenTtlDays: toInt(process.env.RESET_TOKEN_TTL_DAYS, 7),
    exposeToken: toBool(process.env.EXPOSE_RESET_TOKEN, !IS_PRODUCTION)
  },
  email: {
    strictProvider: toBool(process.env.STRICT_MAIL_PROVIDER, false)
  },
  razorpay: {
    keyId: (process.env.RAZORPAY_KEY_ID || '').trim(),
    keySecret: (process.env.RAZORPAY_KEY_SECRET || '').trim(),
    currency: (process.env.RAZORPAY_CURRENCY || 'INR').trim().toUpperCase() || 'INR'
  },
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `http://${process.env.HOST || '127.0.0.1'}:${toInt(process.env.PORT, 4310)}`).replace(/\/+$/, ''),
  rateLimit: {
    windowMs: toInt(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    max: toInt(process.env.RATE_LIMIT_MAX, 40)
  }
};

module.exports = config;
module.exports.resolveJwtSecret = resolveJwtSecret;
