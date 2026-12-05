const { contextBridge, ipcRenderer } = require('electron');
const { INVOKE_CHANNELS, EVENT_CHANNELS } = require('../shared/channels');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
const subscribe = (channel, cb) => {
  const listener = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('billiumAPI', {
  menu: {
    list: () => invoke(INVOKE_CHANNELS.MENU_LIST),
    save: (item) => invoke(INVOKE_CHANNELS.MENU_SAVE, item),
    delete: (id) => invoke(INVOKE_CHANNELS.MENU_DELETE, id),
    normalize: () => invoke(INVOKE_CHANNELS.MENU_NORMALIZE)
  },
  order: {
    checkout: (payload) => invoke(INVOKE_CHANNELS.ORDER_CHECKOUT, payload),
    hold: (payload) => invoke(INVOKE_CHANNELS.ORDER_HOLD, payload),
    listHeld: () => invoke(INVOKE_CHANNELS.ORDER_LIST_HELD),
    recallHeld: (id) => invoke(INVOKE_CHANNELS.ORDER_RECALL_HELD, id),
    deleteHeld: (id) => invoke(INVOKE_CHANNELS.ORDER_DELETE_HELD, id),
    getCurrentShift: () => invoke(INVOKE_CHANNELS.SHIFT_CURRENT),
    openShift: (openingCash) => invoke(INVOKE_CHANNELS.SHIFT_OPEN, openingCash),
    closeShift: (countedCash) => invoke(INVOKE_CHANNELS.SHIFT_CLOSE, countedCash)
  },
  transactions: {
    query: (filters) => invoke(INVOKE_CHANNELS.TX_QUERY, filters),
    getById: (id) => invoke(INVOKE_CHANNELS.TX_GET_BY_ID, id),
    delete: (id) => invoke(INVOKE_CHANNELS.TX_DELETE, id)
  },
  analytics: {
    dashboard: (dateStr) => invoke(INVOKE_CHANNELS.ANALYTICS_DASHBOARD, dateStr),
    salesReport: (period) => invoke(INVOKE_CHANNELS.ANALYTICS_SALES_REPORT, period)
  },
  export: {
    transactions: (opts) => invoke(INVOKE_CHANNELS.EXPORT_TRANSACTIONS, opts),
    salesReport: (opts) => invoke(INVOKE_CHANNELS.EXPORT_SALES_REPORT, opts),
    pickDirectory: () => invoke(INVOKE_CHANNELS.DIALOG_PICK_DIRECTORY)
  },
  printer: {
    list: () => invoke(INVOKE_CHANNELS.PRINTER_LIST),
    printReceipt: (txId) => invoke(INVOKE_CHANNELS.PRINTER_PRINT_RECEIPT, txId),
    testPrint: () => invoke(INVOKE_CHANNELS.PRINTER_TEST_PRINT),
    openCashDrawer: () => invoke(INVOKE_CHANNELS.PRINTER_OPEN_DRAWER)
  },
  backup: {
    create: (format) => invoke(INVOKE_CHANNELS.BACKUP_CREATE, format),
    restore: () => invoke(INVOKE_CHANNELS.BACKUP_RESTORE)
  },
  license: {
    getStatus: () => invoke(INVOKE_CHANNELS.LICENSE_GET_STATUS),
    switchDemo: () => invoke(INVOKE_CHANNELS.LICENSE_SWITCH_DEMO),
    generateDeviceRequest: () => invoke(INVOKE_CHANNELS.LICENSE_GEN_DEVICE_REQ),
    activateFile: () => invoke(INVOKE_CHANNELS.LICENSE_ACTIVATE_FILE),
    subscribe: (opts) => invoke(INVOKE_CHANNELS.LICENSE_SUBSCRIBE, opts),
    onChanged: (cb) => subscribe(EVENT_CHANNELS.LICENSE_CHANGED, cb)
  },
  settings: {
    get: () => invoke(INVOKE_CHANNELS.SETTINGS_GET),
    save: (settings) => invoke(INVOKE_CHANNELS.SETTINGS_SAVE, settings)
  },
  auth: {
    login: (creds) => invoke(INVOKE_CHANNELS.AUTH_LOGIN, creds),
    signup: (creds) => invoke(INVOKE_CHANNELS.AUTH_SIGNUP, creds),
    session: () => invoke(INVOKE_CHANNELS.AUTH_SESSION),
    logout: () => invoke(INVOKE_CHANNELS.AUTH_LOGOUT)
  },
  kds: {
    openWindow: () => invoke(INVOKE_CHANNELS.WINDOW_OPEN_KDS),
    closeWindow: () => invoke(INVOKE_CHANNELS.WINDOW_CLOSE_KDS),
    sendOrder: (orderPayload) => invoke(INVOKE_CHANNELS.KDS_SEND_ORDER, orderPayload),
    listTickets: (stationId) => invoke(INVOKE_CHANNELS.KDS_LIST_TICKETS, stationId),
    updateStatus: (ticketId, status) => invoke(INVOKE_CHANNELS.KDS_UPDATE_STATUS, ticketId, status),
    reprintTicket: (ticketId) => invoke(INVOKE_CHANNELS.KDS_REPRINT_TICKET, ticketId),
    onTicketUpdated: (cb) => subscribe(EVENT_CHANNELS.KDS_TICKET_UPDATED, cb)
  },
  diagnostics: {
    getVersion: () => invoke(INVOKE_CHANNELS.APP_GET_VERSION),
    exportSupportBundle: () => invoke(INVOKE_CHANNELS.DIAGNOSTICS_SUPPORT_BUNDLE)
  }
});
