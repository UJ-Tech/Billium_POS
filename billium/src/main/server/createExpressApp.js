/* Express Application Factory for Billium Desktop (Electron) & Standalone Web Server */
const express = require('express');
const path = require('path');
const { createServices } = require('../createServices');
const { fail } = require('../../shared/contracts');
const { createApiRouter } = require('./apiRouter');

const DEFAULT_APP_ROOT = path.resolve(__dirname, '../../../../billium_app');
const DEFAULT_DATA_DIR = path.resolve(__dirname, '../../../data');

function createExpressApp({ userDataDir = DEFAULT_DATA_DIR, preloadPath = null, appRoot = DEFAULT_APP_ROOT } = {}) {
  const { db, services } = createServices({ userDataDir, preloadPath });
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Ensure API responses are never cached
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use('/api', createApiRouter(services));

  // Serve billium_app static HTML, JS, CSS, and icon.ico
  app.use(
    express.static(appRoot, {
      index: 'index.html',
      setHeaders: (res, filePath) => {
        if (path.extname(filePath).toLowerCase() === '.ico') {
          res.setHeader('Content-Type', 'image/x-icon');
        }
      }
    })
  );

  // Express error middleware
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    res.status(status).json(fail('BAD_REQUEST', err.message || 'Internal server error'));
  });

  return { app, db, services, appRoot, userDataDir };
}

module.exports = { createExpressApp };
