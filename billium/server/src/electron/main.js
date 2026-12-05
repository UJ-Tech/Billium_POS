/* Electron Main Process Entrypoint inside billium/server
   Boots the Express + MongoDB backend on an ephemeral local port and opens the Windows desktop window. */
const path = require('path');
const { app, BrowserWindow, ipcMain, screen } = require('electron');

const { createApp } = require('../app');
const { disconnectMongo, getMongoStatus } = require('../db/mongo');

const PRELOAD_PATH = path.join(__dirname, 'preload.js');
const ICON_PATH = path.resolve(__dirname, '../../../../billium_app/icon.ico');

let httpServer = null;
let baseUrl = null;
let mainWindow = null;
let kdsWindow = null;

function createWindowBounds(workArea, targetW, targetH) {
  return {
    width: Math.min(targetW, workArea.width),
    height: Math.min(targetH, workArea.height),
    minWidth: 1024,
    minHeight: 700
  };
}

function createMainWindow() {
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const bounds = createWindowBounds(workArea, 1366, 768);

  mainWindow = new BrowserWindow({
    ...bounds,
    title: 'Billium POS & KDS',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    backgroundColor: '#faf8f5',
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadURL(`${baseUrl}/app/01_welcome_activation/code.html`);
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (kdsWindow && !kdsWindow.isDestroyed()) {
      kdsWindow.close();
    }
  });

  return mainWindow;
}

function openKdsWindow() {
  if (kdsWindow && !kdsWindow.isDestroyed()) {
    kdsWindow.focus();
    return { ok: true, focused: true };
  }

  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const bounds = createWindowBounds(workArea, 1366, 768);

  kdsWindow = new BrowserWindow({
    ...bounds,
    title: 'Billium KDS — Kitchen Display',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    backgroundColor: '#0b1120',
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  kdsWindow.loadURL(`${baseUrl}/app/11_kds_kitchen_display/code.html`);
  kdsWindow.on('closed', () => {
    kdsWindow = null;
  });

  return { ok: true, opened: true };
}

function registerDesktopIpc() {
  ipcMain.handle('desktop:open-kds', () => openKdsWindow());
  ipcMain.handle('desktop:close-kds', () => {
    if (kdsWindow && !kdsWindow.isDestroyed()) kdsWindow.close();
    return { ok: true, closed: true };
  });
  ipcMain.handle('desktop:print-window', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) win.webContents.print({ silent: false, printBackground: true });
    return { ok: true };
  });
  ipcMain.handle('desktop:get-app-info', () => ({
    ok: true,
    data: {
      version: app.getVersion(),
      electron: process.versions.electron,
      platform: process.platform,
      baseUrl,
      mongo: getMongoStatus()
    }
  }));
}

async function startDesktopApp() {
  const userDataDir = path.join(app.getPath('userData'), 'billium-data');
  const { app: expressApp, config } = await createApp({
    config: {
      dataDir: userDataDir,
      host: '127.0.0.1',
      port: 0
    }
  });

  httpServer = expressApp.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    httpServer.once('listening', resolve);
    httpServer.once('error', reject);
  });

  const addr = httpServer.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`Billium Desktop Express server listening at ${baseUrl}`);
  console.log(`Storage: ${getMongoStatus().storage} (${config.dataDir})`);

  registerDesktopIpc();
  createMainWindow();
}

app.whenReady().then(() => {
  startDesktopApp().catch((err) => {
    console.error('Failed to start Billium Electron desktop app:', err);
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && baseUrl) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  if (httpServer) {
    try {
      httpServer.close();
    } catch (_) {}
    httpServer = null;
  }
  disconnectMongo().catch(() => {});
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
