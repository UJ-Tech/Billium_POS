/* Main Process Entrypoint — Bootstraps Backend Modules (BE-01 .. BE-10) */
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');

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
const { registerIpcHandlers } = require('./ipc/registerHandlers');

const PRELOAD_PATH = path.join(__dirname, '../preload/preload.js');

function createMainWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1366, width),
    height: Math.min(768, height),
    minWidth: 1024,
    minHeight: 700,
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  return win;
}

app.whenReady().then(() => {
  const db = new DatabaseManager(app.getPath('userData'));
  db.init();

  registerIpcHandlers({
    menu: createMenuService(db),
    order: createOrderService(db),
    analytics: createAnalyticsService(db),
    exporter: createExportService(),
    printer: createPrinterService(),
    backup: createBackupService(db),
    license: createLicenseService(db),
    kds: createKdsHubService(PRELOAD_PATH),
    diagnostics: createDiagnosticsService()
  });

  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
