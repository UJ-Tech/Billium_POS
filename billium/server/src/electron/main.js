/* Electron Main Process Entrypoint inside billium/server
   Boots the Express + MongoDB backend on an ephemeral local port and opens the Windows desktop window. */
const path = require('path');
const fs = require('fs');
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

function getSessionFilePath() {
  return path.join(app.getPath('userData'), 'billium-data', 'session.json');
}

function readPersistedSession() {
  const file = getSessionFilePath();
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.token) return null;
    if (parsed.expiresAt && Date.now() >= Date.parse(parsed.expiresAt)) {
      fs.rmSync(file, { force: true });
      return null;
    }
    return parsed;
  } catch (_) {
    return null;
  }
}

function writePersistedSession(sessionObj) {
  const file = getSessionFilePath();
  if (!sessionObj || !sessionObj.token) {
    try { fs.rmSync(file, { force: true }); } catch (_) {}
    return { ok: true, cleared: true };
  }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(sessionObj, null, 2), { encoding: 'utf8', mode: 0o600 });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function clearPersistedSession() {
  try {
    fs.rmSync(getSessionFilePath(), { force: true });
  } catch (_) {}
  return { ok: true };
}

function listenOnPreferredPort(expressApp, preferredPort, host) {
  return new Promise((resolve, reject) => {
    const tryListen = (portToTry, allowFallback) => {
      const server = expressApp.listen(portToTry, host);
      const onError = (err) => {
        if (allowFallback && err && err.code === 'EADDRINUSE') {
          tryListen(0, false);
          return;
        }
        reject(err);
      };
      server.once('error', onError);
      server.once('listening', () => {
        server.removeListener('error', onError);
        resolve(server);
      });
    };
    tryListen(preferredPort, preferredPort !== 0);
  });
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
  ipcMain.handle('desktop:session-get', () => readPersistedSession());
  ipcMain.handle('desktop:session-save', (_event, sessionObj) => writePersistedSession(sessionObj));
  ipcMain.handle('desktop:session-clear', () => clearPersistedSession());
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
  const preferredPort = Number.parseInt(process.env.PORT, 10) || 4310;
  const { app: expressApp, config } = await createApp({
    config: {
      dataDir: userDataDir,
      host: '127.0.0.1',
      port: preferredPort
    }
  });

  httpServer = await listenOnPreferredPort(expressApp, preferredPort, '127.0.0.1');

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
