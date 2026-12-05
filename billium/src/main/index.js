/* Electron Main Process Entrypoint — Windows Desktop Shell + Embedded Express Backend */
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');

const { startExpressServer } = require('../../server');
const { registerIpcHandlers } = require('./ipc/registerHandlers');

const PRELOAD_PATH = path.join(__dirname, '../preload/preload.js');
const ICON_PATH = path.resolve(__dirname, '../../../billium_app/icon.ico');

let expressServer = null;
let serverBaseUrl = null;

function createMainWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1366, width),
    height: Math.min(768, height),
    minWidth: 1024,
    minHeight: 700,
    icon: ICON_PATH,
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadURL(`${serverBaseUrl}/01_welcome_activation/code.html`);
  return win;
}

app.whenReady().then(async () => {
  const started = await startExpressServer({
    port: 0,
    host: '127.0.0.1',
    userDataDir: app.getPath('userData'),
    preloadPath: PRELOAD_PATH
  });

  expressServer = started.server;
  serverBaseUrl = started.baseUrl;

  if (started.services.kds && typeof started.services.kds.setBaseUrl === 'function') {
    started.services.kds.setBaseUrl(serverBaseUrl);
  }

  registerIpcHandlers(started.services);
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('before-quit', () => {
  if (expressServer) {
    try {
      expressServer.close();
    } catch (_) {}
    expressServer = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
