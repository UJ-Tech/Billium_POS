/* Modular Express API Router mapping all /api/* endpoints to BE-02 .. BE-10 services */
const express = require('express');
const { fail } = require('../../shared/contracts');
const { createAuthGuards } = require('./middleware/authGuard');

function createApiRouter(services) {
  const router = express.Router();
  const { protectedAction, asyncHandler } = createAuthGuards(services.license);

  // Auth & 5-day trial session
  const authRouter = express.Router();
  authRouter.post('/login', asyncHandler(async (req, res) => res.json(await services.license.loginUser(req.body))));
  authRouter.post('/signup', asyncHandler(async (req, res) => res.json(await services.license.signupUser(req.body))));
  authRouter.get('/session', asyncHandler(async (_req, res) => res.json(await services.license.getSession())));
  authRouter.post('/logout', asyncHandler(async (_req, res) => res.json(await services.license.logoutUser())));
  router.use('/auth', authRouter);

  // License & subscription
  const licenseRouter = express.Router();
  licenseRouter.get('/status', asyncHandler(async (_req, res) => res.json(await services.license.getStatus())));
  licenseRouter.post('/demo', asyncHandler(async (_req, res) => res.json(await services.license.switchDemo())));
  licenseRouter.post('/device-request', asyncHandler(async (_req, res) => res.json(await services.license.generateDeviceRequest())));
  licenseRouter.post('/activate', asyncHandler(async (_req, res) => res.json(await services.license.activateFile())));
  licenseRouter.post('/subscribe', asyncHandler(async (req, res) => res.json(await services.license.subscribe(req.body))));
  router.use('/license', licenseRouter);

  // Settings
  const settingsRouter = express.Router();
  settingsRouter.get('/get', asyncHandler(async (_req, res) => res.json(await services.license.getSettings())));
  settingsRouter.post('/save', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.license.saveSettings(req.body))));
  router.use('/settings', settingsRouter);

  // Menu (BE-02)
  const menuRouter = express.Router();
  menuRouter.get('/list', asyncHandler(async (_req, res) => res.json(await services.menu.list())));
  menuRouter.post('/save', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.menu.save(req.body))));
  menuRouter.post('/delete', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.menu.delete(req.body.id))));
  menuRouter.post('/normalize', asyncHandler(async (_req, res) => res.json(await services.menu.normalize())));
  router.use('/menu', menuRouter);

  // Orders & held orders (BE-03)
  const orderRouter = express.Router();
  orderRouter.post('/checkout', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.order.checkout(req.body))));
  orderRouter.post('/hold', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.order.hold(req.body))));
  orderRouter.get('/held', asyncHandler(async (_req, res) => res.json(await services.order.listHeld())));
  orderRouter.post('/recall-held', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.order.recallHeld(req.body.id))));
  orderRouter.post('/delete-held', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.order.deleteHeld(req.body.id))));
  router.use('/order', orderRouter);

  // Shifts (BE-03)
  const shiftRouter = express.Router();
  shiftRouter.get('/current', asyncHandler(async (_req, res) => res.json(await services.order.getCurrentShift())));
  shiftRouter.post('/open', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.order.openShift(req.body.openingCash))));
  shiftRouter.post('/close', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.order.closeShift(req.body.countedCash))));
  router.use('/shift', shiftRouter);

  // Transactions & analytics (BE-04)
  const txRouter = express.Router();
  txRouter.post('/query', asyncHandler(async (req, res) => res.json(await services.analytics.queryTransactions(req.body))));
  txRouter.get('/get', asyncHandler(async (req, res) => res.json(await services.analytics.getTransactionById(req.query.id))));
  txRouter.post('/delete', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.analytics.deleteTransaction(req.body.id))));
  router.use('/transactions', txRouter);

  const analyticsRouter = express.Router();
  analyticsRouter.get('/dashboard', asyncHandler(async (req, res) => res.json(await services.analytics.getDashboard(req.query.date || ''))));
  analyticsRouter.get('/sales-report', asyncHandler(async (req, res) => res.json(await services.analytics.getSalesReport(req.query.period || ''))));
  router.use('/analytics', analyticsRouter);

  // Exports (BE-05)
  const exportRouter = express.Router();
  exportRouter.post('/transactions', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.exporter.exportTransactions(req.body))));
  exportRouter.post('/sales-report', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.exporter.exportSalesReport(req.body))));
  exportRouter.post('/pick-directory', ...protectedAction, asyncHandler(async (_req, res) => res.json(await services.exporter.pickDirectory())));
  router.use('/export', exportRouter);

  // Printing (BE-06)
  const printerRouter = express.Router();
  printerRouter.get('/list', asyncHandler(async (_req, res) => res.json(await services.printer.listPrinters(null))));
  printerRouter.post('/print-receipt', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.printer.printReceipt(req.body.txId))));
  printerRouter.post('/test-print', ...protectedAction, asyncHandler(async (_req, res) => res.json(await services.printer.testPrint())));
  printerRouter.post('/open-drawer', ...protectedAction, asyncHandler(async (_req, res) => res.json(await services.printer.openCashDrawer())));
  router.use('/printer', printerRouter);

  // Backups (BE-07)
  const backupRouter = express.Router();
  backupRouter.post('/create', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.backup.createBackup(req.body.format))));
  backupRouter.post('/restore', ...protectedAction, asyncHandler(async (_req, res) => res.json(await services.backup.restoreBackup())));
  router.use('/backup', backupRouter);

  // KDS (BE-09)
  const kdsRouter = express.Router();
  kdsRouter.get('/tickets', asyncHandler(async (req, res) => res.json(await services.kds.listTickets(req.query.stationId || 'all'))));
  kdsRouter.post('/send', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.kds.sendOrder(req.body))));
  kdsRouter.post('/status', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.kds.updateStatus(req.body.ticketId, req.body.status))));
  kdsRouter.post('/reprint', ...protectedAction, asyncHandler(async (req, res) => res.json(await services.kds.reprintTicket(req.body.ticketId))));
  router.use('/kds', kdsRouter);

  // Diagnostics (BE-10)
  const diagRouter = express.Router();
  diagRouter.get('/version', asyncHandler(async (_req, res) => res.json(await services.diagnostics.getVersion())));
  diagRouter.post('/support-bundle', ...protectedAction, asyncHandler(async (_req, res) => res.json(await services.diagnostics.exportSupportBundle())));
  router.use('/diagnostics', diagRouter);

  // Catch-all 404 for unknown API paths
  router.use((req, res) => {
    res.status(404).json(fail('NOT_FOUND', `Unknown API endpoint: ${req.method} ${req.originalUrl}`));
  });

  return router;
}

module.exports = { createApiRouter };
