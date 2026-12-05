/* Express application factory. Kept separate from index.js so tests can create
   an isolated app (temporary data dir, fake mailer) without opening a port. */
const path = require('path');
const express = require('express');
const cors = require('cors');

const baseConfig = require('./config');
const { UserStore } = require('./store/userStore');
const { MongoUserStore } = require('./store/mongoUserStore');
const { connectMongo, getMongoStatus } = require('./db/mongo');
const { createAuthService } = require('./services/authService');
const { createConsoleMailer } = require('./services/mailService');
const { createRequireAuth } = require('./middleware/requireAuth');
const { createRateLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { createAuthRouter } = require('./routes/authRoutes');
const { createSubscriptionRouter } = require('./routes/subscriptionRoutes');
const { sendOk } = require('./utils/response');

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
  const rateLimit =
    options.rateLimit === false
      ? null
      : createRateLimiter({ ...config.rateLimit, name: 'auth' });

  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', req.path.startsWith('/app') ? 'SAMEORIGIN' : 'DENY');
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
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    const mongo = getMongoStatus();
    sendOk(res, {
      status: 'ok',
      service: 'billium-auth',
      env: config.env,
      storage: store instanceof MongoUserStore ? 'mongodb' : 'json-fallback',
      mongoConnected: mongo.connected,
      tokenTtlDays: config.jwt.tokenTtlDays,
      resetTokenTtlDays: config.reset.tokenTtlDays,
      trialDays: config.trialDays,
      time: new Date().toISOString()
    });
  });

  app.use('/api/auth', createAuthRouter({ auth, requireAuth, rateLimit }));
  app.use('/api/subscription', createSubscriptionRouter({ auth, requireAuth }));

  // Unknown API routes keep the JSON envelope; everything else is static.
  app.use('/api', notFound);

  const billiumAppDir = path.resolve(__dirname, '..', '..', '..', 'billium_app');
  app.use('/app', express.static(billiumAppDir, { extensions: ['html'] }));

  const publicDir = path.join(__dirname, '..', 'public');
  app.use(express.static(publicDir, { extensions: ['html'] }));

  app.use(notFound);
  app.use(errorHandler);

  return { app, auth, store, config };
}

module.exports = { createApp, mergeConfig };
