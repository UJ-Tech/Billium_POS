/* Context-isolated Preload script for Billium Electron Desktop Windows */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('billiumDesktop', {
  isElectron: true,
  platform: process.platform,
  openKdsWindow: () => ipcRenderer.invoke('desktop:open-kds'),
  closeKdsWindow: () => ipcRenderer.invoke('desktop:close-kds'),
  printCurrentWindow: () => ipcRenderer.invoke('desktop:print-window'),
  getSession: () => ipcRenderer.invoke('desktop:session-get'),
  saveSession: (sessionObj) => ipcRenderer.invoke('desktop:session-save', sessionObj),
  clearSession: () => ipcRenderer.invoke('desktop:session-clear'),
  getAppInfo: () => ipcRenderer.invoke('desktop:get-app-info')
});
