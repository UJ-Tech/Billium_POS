/* Main Process Entrypoint — Bootstraps Backend Modules (BE-01 .. BE-10) */
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');

const { createServices } = require('./createServices');
const { registerIpcHandlers } = require('./ipc/registerHandlers');

const PRELOAD_PATH = path.join(__dirname, '../preload/preload.js');
const BILLIUM_APP_ENTRY = path.resolve(__dirname, '../../../billium_app/01_welcome_activation/code.html');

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
  win.loadFile(BILLIUM_APP_ENTRY);
  return win;
}

app.whenReady().then(() => {
  const { services } = createServices({
    userDataDir: app.getPath('userData'),
    preloadPath: PRELOAD_PATH
  });

  registerIpcHandlers(services);

  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
