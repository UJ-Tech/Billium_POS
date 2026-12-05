/* Allow-listed IPC channels shared across Main (Backend), Preload, and Renderer (Frontend).
   Freeze this contract first so Backend and Frontend developers can work in parallel. */

const INVOKE_CHANNELS = Object.freeze({
  // BE-02 Menu
  MENU_LIST: 'menu:list',
  MENU_SAVE: 'menu:save',
  MENU_DELETE: 'menu:delete',
  MENU_NORMALIZE: 'menu:normalize-indices',

  // BE-03 Orders, Checkout, Hold/Recall & Shifts
  ORDER_CHECKOUT: 'order:checkout',
  ORDER_HOLD: 'order:hold',
  ORDER_LIST_HELD: 'order:list-held',
  ORDER_RECALL_HELD: 'order:recall-held',
  ORDER_DELETE_HELD: 'order:delete-held',
  SHIFT_CURRENT: 'shift:current',
  SHIFT_OPEN: 'shift:open',
  SHIFT_CLOSE: 'shift:close',

  // BE-04 Transaction History & Analytics
  TX_QUERY: 'transactions:query',
  TX_GET_BY_ID: 'transactions:get-by-id',
  TX_DELETE: 'transactions:delete',
  ANALYTICS_DASHBOARD: 'analytics:dashboard',
  ANALYTICS_SALES_REPORT: 'analytics:sales-report',

  // BE-05 Export & OS Directory Picker
  EXPORT_TRANSACTIONS: 'export:transactions',
  EXPORT_SALES_REPORT: 'export:sales-report',
  DIALOG_PICK_DIRECTORY: 'dialog:pick-directory',

  // BE-06 Thermal Printing & Hardware
  PRINTER_LIST: 'printer:list',
  PRINTER_PRINT_RECEIPT: 'printer:print-receipt',
  PRINTER_TEST_PRINT: 'printer:test-print',
  PRINTER_OPEN_DRAWER: 'printer:open-cash-drawer',

  // BE-07 Backup & Restore
  BACKUP_CREATE: 'backup:create',
  BACKUP_RESTORE: 'backup:restore',

  // BE-08 Licensing & Settings
  LICENSE_GET_STATUS: 'license:get-status',
  LICENSE_SWITCH_DEMO: 'license:switch-demo',
  LICENSE_GEN_DEVICE_REQ: 'license:generate-device-request',
  LICENSE_ACTIVATE_FILE: 'license:activate-file',
  LICENSE_SUBSCRIBE: 'license:subscribe',
  SETTINGS_GET: 'settings:get',
  SETTINGS_SAVE: 'settings:save',
  AUTH_LOGIN: 'auth:login',
  AUTH_SIGNUP: 'auth:signup',
  AUTH_SESSION: 'auth:session',
  AUTH_LOGOUT: 'auth:logout',

  // BE-09 KDS & Multi-Window
  WINDOW_OPEN_KDS: 'window:open-kds',
  WINDOW_CLOSE_KDS: 'window:close-kds',
  KDS_SEND_ORDER: 'kds:send-order',
  KDS_LIST_TICKETS: 'kds:list-tickets',
  KDS_UPDATE_STATUS: 'kds:update-ticket-status',
  KDS_REPRINT_TICKET: 'kds:reprint-ticket',

  // BE-10 Diagnostics & App Meta
  APP_GET_VERSION: 'app:get-version',
  DIAGNOSTICS_SUPPORT_BUNDLE: 'diagnostics:export-support-bundle'
});

const EVENT_CHANNELS = Object.freeze({
  LICENSE_CHANGED: 'license:changed',
  KDS_TICKET_UPDATED: 'kds:ticket-updated',
  CLOCK_ANOMALY: 'clock:anomaly-detected',
  APP_UPDATE_STATUS: 'app:update-status'
});

module.exports = { INVOKE_CHANNELS, EVENT_CHANNELS };
