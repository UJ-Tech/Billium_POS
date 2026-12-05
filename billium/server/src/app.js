/* Express application factory. Kept separate from index.js so tests can create
   an isolated app (temporary data dir, fake mailer) without opening a port.

   Serves:
   - /api/auth          JWT authentication (MongoDB when available, users.json fallback)
   - /api/subscription  Subscription plans, status, and upgrades
   - /api               POS, menu, orders, reports, settings, KDS (SQLite)
   - /app               billium_app desktop screens */
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');

const baseConfig = require('./config');
const { UserStore } = require('./store/userStore');
const { MongoUserStore } = require('./store/mongoUserStore');
const { connectMongo, getMongoStatus } = require('./db/mongo');
const { createAuthService } = require('./services/authService');
const { createConsoleMailer } = require('./services/mailService');
const {
  createRequireAuth,
  createOptionalAuth,
  requireActiveLicense
} = require('./middleware/requireAuth');
const { createRateLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { createAuthRouter } = require('./routes/authRoutes');
const { createSubscriptionRouter } = require('./routes/subscriptionRoutes');
const { createPosRouter } = require('./routes/posRoutes');
const { openDatabase } = require('./db/database');
const { hashPassword } = require('./utils/password');
const { sendOk } = require('./utils/response');

const DEMO_EMAIL = 'cashier@sunrisecafe.in';
const DEMO_PASSWORD = '1234';

function mergeConfig(overrides = {}) {
  const dataDir = overrides.dataDir || baseConfig.dataDir;
  const customJwt = overrides.jwt || {};
  const resolvedSecret =
    customJwt.secret ||
    (overrides.dataDir && typeof baseConfig.resolveJwtSecret === 'function'
      ? baseConfig.resolveJwtSecret(dataDir)
      : baseConfig.jwt.secret);

  return {
    ...baseConfig,
    ...overrides,
    dataDir,
    jwt: { ...baseConfig.jwt, ...customJwt, secret: resolvedSecret },
    reset: { ...baseConfig.reset, ...(overrides.reset || {}) },
    email: { ...baseConfig.email, ...(overrides.email || {}) },
    rateLimit: { ...baseConfig.rateLimit, ...(overrides.rateLimit || {}) }
  };
}

/* Development convenience: the auth screen pre-fills these demo credentials. */
async function seedDemoUser(store, config) {
  if (config.env !== 'development') return;
  if (await store.findByEmail(DEMO_EMAIL)) return;

  const now = new Date().toISOString();
  const trialExpiresAt = new Date(Date.now() + Number(config.trialDays || 5) * 86400000).toISOString();
  await store.create({
    id: crypto.randomUUID(),
    name: 'Sunrise Cashier',
    email: DEMO_EMAIL,
    emailProvider: {
      id: 'other',
      label: 'Custom',
      domain: 'sunrisecafe.in',
      known: false
    },
    role: 'cashier',
    passwordHash: await hashPassword(DEMO_PASSWORD),
    tokenVersion: 0,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
    passwordChangedAt: null,
    reset: null,
    trialStartAt: now,
    trialExpiresAt,
    subscriptionStatus: 'trial',
    subscriptionPlan: 'trial-5-day',
    subscribedAt: null,
    subscriptionExpiresAt: null
  });
}

async function createApp(options = {}) {
  const config = mergeConfig(options.config);
  let store = options.store || null;
  if (!store) {
    if (config.useMongo) {
      const mongo = await connectMongo(config.mongoUrl);
      if (mongo.connected) {
        store = await new MongoUserStore().init();
      }
    }
    if (!store) {
      store = await new UserStore(config.dataDir).init();
    }
  }
  const mailer = options.mailer || createConsoleMailer({ dataDir: config.dataDir });
  const auth = createAuthService({ store, config, mailer });
  const requireAuth = createRequireAuth({ store, jwtConfig: config.jwt });
  const optionalAuth = createOptionalAuth({ store, jwtConfig: config.jwt });
  const rateLimit =
    options.rateLimit === false
      ? null
      : createRateLimiter({ ...config.rateLimit, name: 'auth' });

  const dbPath =
    options.dbPath ||
    (config.env === 'test' ? ':memory:' : path.join(config.dataDir, 'billium.db'));
  const db = options.db || openDatabase({ filePath: dbPath, seed: options.seed !== false });

  const runtimeConfig = {
    ...config,
    dbPath,
    exportDir: options.exportDir || path.join(config.dataDir, 'exports'),
    backupDir: options.backupDir || path.join(config.dataDir, 'backups'),
    appDir: options.appDir || path.join(__dirname, '..', '..', '..', 'billium_app')
  };

  await seedDemoUser(store, config);

  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // The prototype rail embeds same-origin screens in iframes.
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(
    cors({
      origin:
        config.corsOrigin === '*'
          ? true
          : config.corsOrigin.split(',').map((value) => value.trim())
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    const mongo = getMongoStatus();
    sendOk(res, {
      status: 'ok',
      service: 'billium-pos',
      env: config.env,
      storage: store instanceof MongoUserStore ? 'mongodb+sqlite' : 'json-fallback+sqlite',
      mongoConnected: mongo.connected,
      tokenTtlDays: config.jwt.tokenTtlDays,
      resetTokenTtlDays: config.reset.tokenTtlDays,
      trialDays: config.trialDays,
      time: new Date().toISOString()
    });
  });

  app.use('/api/auth', createAuthRouter({ auth, requireAuth, rateLimit }));
  app.use('/api/subscription', createSubscriptionRouter({ auth, requireAuth }));
  app.use(
    '/api',
    createPosRouter({
      db,
      config: runtimeConfig,
      store,
      requireAuth,
      optionalAuth,
      requireActiveLicense
    })
  );

  // Unknown API routes keep the JSON envelope; everything else is static.
  app.use('/api', notFound);

  const publicDir = path.join(__dirname, '..', 'public');
  app.use(express.static(publicDir, { extensions: ['html'] }));

  app.use(
    '/app',
    express.static(runtimeConfig.appDir, {
      extensions: ['html'],
      index: 'index.html'
    })
  );

  app.use(notFound);
  app.use(errorHandler);

  return { app, auth, store, config: runtimeConfig, db };
}

module.exports = { createApp, mergeConfig };
