/* HTTP entry point for the Billium POS server. */
const { createApp } = require('./app');
const { getMongoStatus, disconnectMongo } = require('./db/mongo');

async function main() {
  const { app, config, db } = await createApp();
  const mongo = getMongoStatus();

  const server = app.listen(config.port, config.host, () => {
    const base = `http://${config.host}:${config.port}`;
    console.log('Billium POS server (Express + SQLite)');
    console.log(`  POS App  : ${base}/app/`);
    console.log(`  Health   : ${base}/api/health`);
    console.log(`  Auth API : ${base}/api/auth`);
    console.log(`  Sub API  : ${base}/api/subscription`);
    console.log(`  Demo UI  : ${base}/`);
    console.log(`  Database : ${config.dbPath}`);
    console.log(`  Data dir : ${config.dataDir}`);
    console.log(
      `  Storage  : ${mongo.connected ? `MongoDB (${config.mongoUrl})` : `JSON fallback (${config.dataDir})`}`
    );
    console.log(
      `  Token TTL: ${config.jwt.tokenTtlDays} day(s); reset TTL: ${config.reset.tokenTtlDays} day(s); trial: ${config.trialDays} day(s)`
    );

    if (!process.env.JWT_SECRET) {
      console.warn('  WARNING  : JWT_SECRET is not set; using an ephemeral dev secret.');
    }
    if (config.reset.exposeToken) {
      console.warn('  WARNING  : EXPOSE_RESET_TOKEN is on (dev only). Reset tokens are returned by the API.');
    }
  });

  const shutdown = (signal) => {
    console.log(`\n${signal} received, shutting down...`);
    server.close(() => {
      try {
        db.close();
      } catch (_) {
        /* already closed */
      }
      disconnectMongo()
        .catch(() => {})
        .finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  return server;
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Failed to start Billium POS server:', err);
    process.exit(1);
  });
}

module.exports = { main };
