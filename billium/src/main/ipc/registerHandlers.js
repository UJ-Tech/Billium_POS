const { ipcMain } = require('electron');
const { INVOKE_CHANNELS } = require('../../shared/channels');
const { fail } = require('../../shared/contracts');

function registerIpcHandlers(services) {
  const { menu, order, analytics, exporter, printer, backup, license, kds, diagnostics } = services;

  const guarded = (fn) => async (...args) => {
    if (!license.isAuthenticated()) {
      return fail('AUTH_REQUIRED', 'Please sign in or sign up to continue.');
    }
    if (license.isTrialExpired()) {
      return fail('TRIAL_EXPIRED', 'Your 5-day free trial has ended. Please buy a subscription to continue.');
    }
    return fn(...args);
  };

  ipcMain.handle(INVOKE_CHANNELS.MENU_LIST, () => menu.list());
  ipcMain.handle(INVOKE_CHANNELS.MENU_SAVE, guarded((_e, item) => menu.save(item)));
  ipcMain.handle(INVOKE_CHANNELS.MENU_DELETE, guarded((_e, id) => menu.delete(id)));
  ipcMain.handle(INVOKE_CHANNELS.MENU_NORMALIZE, () => menu.normalize());

  ipcMain.handle(INVOKE_CHANNELS.ORDER_CHECKOUT, guarded((_e, payload) => order.checkout(payload)));
  ipcMain.handle(INVOKE_CHANNELS.ORDER_HOLD, guarded((_e, payload) => order.hold(payload)));
  ipcMain.handle(INVOKE_CHANNELS.ORDER_LIST_HELD, () => order.listHeld());
  ipcMain.handle(INVOKE_CHANNELS.ORDER_RECALL_HELD, guarded((_e, id) => order.recallHeld(id)));
  ipcMain.handle(INVOKE_CHANNELS.ORDER_DELETE_HELD, guarded((_e, id) => order.deleteHeld(id)));
  ipcMain.handle(INVOKE_CHANNELS.SHIFT_CURRENT, () => order.getCurrentShift());
  ipcMain.handle(INVOKE_CHANNELS.SHIFT_OPEN, guarded((_e, cash) => order.openShift(cash)));
  ipcMain.handle(INVOKE_CHANNELS.SHIFT_CLOSE, guarded((_e, cash) => order.closeShift(cash)));

  ipcMain.handle(INVOKE_CHANNELS.TX_QUERY, (_e, filters) => analytics.queryTransactions(filters));
  ipcMain.handle(INVOKE_CHANNELS.TX_GET_BY_ID, (_e, id) => analytics.getTransactionById(id));
  ipcMain.handle(INVOKE_CHANNELS.TX_DELETE, guarded((_e, id) => analytics.deleteTransaction(id)));
  ipcMain.handle(INVOKE_CHANNELS.ANALYTICS_DASHBOARD, (_e, dateStr) => analytics.getDashboard(dateStr));
  ipcMain.handle(INVOKE_CHANNELS.ANALYTICS_SALES_REPORT, (_e, period) => analytics.getSalesReport(period));

  ipcMain.handle(INVOKE_CHANNELS.EXPORT_TRANSACTIONS, guarded((_e, opts) => exporter.exportTransactions(opts)));
  ipcMain.handle(INVOKE_CHANNELS.EXPORT_SALES_REPORT, guarded((_e, opts) => exporter.exportSalesReport(opts)));
  ipcMain.handle(INVOKE_CHANNELS.DIALOG_PICK_DIRECTORY, guarded(() => exporter.pickDirectory()));

  ipcMain.handle(INVOKE_CHANNELS.PRINTER_LIST, (event) => printer.listPrinters(event.sender));
  ipcMain.handle(INVOKE_CHANNELS.PRINTER_PRINT_RECEIPT, guarded((_e, txId) => printer.printReceipt(txId)));
  ipcMain.handle(INVOKE_CHANNELS.PRINTER_TEST_PRINT, guarded(() => printer.testPrint()));
  ipcMain.handle(INVOKE_CHANNELS.PRINTER_OPEN_DRAWER, guarded(() => printer.openCashDrawer()));

  ipcMain.handle(INVOKE_CHANNELS.BACKUP_CREATE, guarded((_e, format) => backup.createBackup(format)));
  ipcMain.handle(INVOKE_CHANNELS.BACKUP_RESTORE, guarded(() => backup.restoreBackup()));

  ipcMain.handle(INVOKE_CHANNELS.LICENSE_GET_STATUS, () => license.getStatus());
  ipcMain.handle(INVOKE_CHANNELS.LICENSE_SWITCH_DEMO, () => license.switchDemo());
  ipcMain.handle(INVOKE_CHANNELS.LICENSE_GEN_DEVICE_REQ, () => license.generateDeviceRequest());
  ipcMain.handle(INVOKE_CHANNELS.LICENSE_ACTIVATE_FILE, () => license.activateFile());
  ipcMain.handle(INVOKE_CHANNELS.LICENSE_SUBSCRIBE, (_e, opts) => license.subscribe(opts));
  ipcMain.handle(INVOKE_CHANNELS.SETTINGS_GET, () => license.getSettings());
  ipcMain.handle(INVOKE_CHANNELS.SETTINGS_SAVE, guarded((_e, next) => license.saveSettings(next)));
  ipcMain.handle(INVOKE_CHANNELS.AUTH_LOGIN, (_e, creds) => license.loginUser(creds));
  ipcMain.handle(INVOKE_CHANNELS.AUTH_SIGNUP, (_e, creds) => license.signupUser(creds));
  ipcMain.handle(INVOKE_CHANNELS.AUTH_SESSION, () => license.getSession());
  ipcMain.handle(INVOKE_CHANNELS.AUTH_LOGOUT, () => license.logoutUser());

  ipcMain.handle(INVOKE_CHANNELS.WINDOW_OPEN_KDS, () => kds.openKdsWindow());
  ipcMain.handle(INVOKE_CHANNELS.WINDOW_CLOSE_KDS, () => kds.closeKdsWindow());
  ipcMain.handle(INVOKE_CHANNELS.KDS_SEND_ORDER, guarded((_e, payload) => kds.sendOrder(payload)));
  ipcMain.handle(INVOKE_CHANNELS.KDS_LIST_TICKETS, (_e, stationId) => kds.listTickets(stationId));
  ipcMain.handle(INVOKE_CHANNELS.KDS_UPDATE_STATUS, guarded((_e, id, status) => kds.updateStatus(id, status)));
  ipcMain.handle(INVOKE_CHANNELS.KDS_REPRINT_TICKET, guarded((_e, id) => kds.reprintTicket(id)));

  ipcMain.handle(INVOKE_CHANNELS.APP_GET_VERSION, () => diagnostics.getVersion());
  ipcMain.handle(INVOKE_CHANNELS.DIAGNOSTICS_SUPPORT_BUNDLE, guarded(() => diagnostics.exportSupportBundle()));
}

module.exports = { registerIpcHandlers };
