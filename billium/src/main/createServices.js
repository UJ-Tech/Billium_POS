/* Shared backend service bootstrap used by both Electron main and billium/server.js */
const { DatabaseManager } = require('./db/database');
const { createMenuService } = require('./services/menuService');
const { createOrderService } = require('./services/orderService');
const { createAnalyticsService } = require('./services/analyticsService');
const { createExportService } = require('./services/exportService');
const { createPrinterService } = require('./services/printerService');
const { createBackupService } = require('./services/backupService');
const { createLicenseService } = require('./services/licenseService');
const { createKdsHubService } = require('./services/kdsHubService');
const { createDiagnosticsService } = require('./services/diagnosticsService');

function createServices({ userDataDir, preloadPath = null }) {
  const db = new DatabaseManager(userDataDir);
  db.init();

  return {
    db,
    services: {
      menu: createMenuService(db),
      order: createOrderService(db),
      analytics: createAnalyticsService(db),
      exporter: createExportService(),
      printer: createPrinterService(),
      backup: createBackupService(db),
      license: createLicenseService(db),
      kds: createKdsHubService(preloadPath, db),
      diagnostics: createDiagnosticsService()
    }
  };
}

module.exports = { createServices };
