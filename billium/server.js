/* Billium Express Server Entrypoint
   Used both standalone (`npm run web`) and embedded inside the Electron Desktop Main Process. */
const { createExpressApp } = require('./src/main/server/createExpressApp');

function startExpressServer({
  port = Number(process.env.PORT || 4173),
  host = '127.0.0.1',
  userDataDir,
  preloadPath = null,
  appRoot
} = {}) {
  const { app, db, services } = createExpressApp({ userDataDir, preloadPath, appRoot });

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      const baseUrl = `http://${host}:${actualPort}`;
      resolve({ app, server, port: actualPort, baseUrl, db, services });
    });
    server.on('error', reject);
  });
}

if (require.main === module) {
  startExpressServer()
    .then(({ baseUrl, db }) => {
      console.log(`Billium Express server running at ${baseUrl}/`);
      console.log(`Data store: ${db.storePath}`);
    })
    .catch((err) => {
      console.error('Failed to start Billium Express server:', err);
      process.exit(1);
    });
}

module.exports = { startExpressServer, createExpressApp };
