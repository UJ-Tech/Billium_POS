/* POS REST API. Paths mirror billium_app/api-bridge.js exactly and every
   response uses the shared { ok, data, error } envelope. */
const express = require('express');

const { ok } = require('../utils/response');
const { createMenuService } = require('../services/menuService');
const { createOrderService } = require('../services/orderService');
const { createTransactionService } = require('../services/transactionService');
const { createAnalyticsService } = require('../services/analyticsService');
const { createSettingsService } = require('../services/settingsService');
const { createKdsService } = require('../services/kdsService');
const { createLicenseService } = require('../services/licenseService');
const { createExportService } = require('../services/exportService');
const { createPrinterService } = require('../services/printerService');
const { createBackupService } = require('../services/backupService');
const { createDiagnosticsService } = require('../services/diagnosticsService');

const asyncRoute = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

const LICENSE_STATUS = {
  AUTH_REQUIRED: 401,
  INVALID_PLAN: 400,
  NOT_IMPLEMENTED: 501
};

function sendLicense(res, result) {
  if (result && result.ok) return res.json(result);
  const code = result && result.error ? result.error.code : 'INTERNAL_ERROR';
  return res.status(LICENSE_STATUS[code] || 400).json(result);
}

function createPosRouter({ db, config, store, requireAuth, optionalAuth, requireActiveLicense }) {
  const router = express.Router();
  const menu = createMenuService(db);
  const order = createOrderService(db);
  const transactions = createTransactionService(db);
  const analytics = createAnalyticsService(db);
  const settings = createSettingsService(db);
  const kds = createKdsService(db);
  const license = createLicenseService({ store });
  const exporter = createExportService({ db, config });
  const printer = createPrinterService(db);
  const backup = createBackupService({ db, config });
  const diagnostics = createDiagnosticsService({ db, config });

  const canRead = optionalAuth ? [optionalAuth] : [];
  const canWrite = [requireAuth, requireActiveLicense];

  // 06. Menu management
  router.get(
    '/menu/list',
    ...canRead,
    asyncRoute(async (_req, res) => res.json(ok(menu.list())))
  );
  router.post(
    '/menu/save',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(menu.save(req.body || {}))))
  );
  router.post(
    '/menu/delete',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(menu.remove((req.body || {}).id))))
  );
  router.post(
    '/menu/normalize',
    ...canWrite,
    asyncRoute(async (_req, res) => res.json(ok(menu.normalize())))
  );

  // 03/04. Orders, held orders, shifts
  router.post(
    '/order/checkout',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(order.checkout(req.body || {}, req.user))))
  );
  router.post(
    '/order/hold',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(order.hold(req.body || {}, req.user))))
  );
  router.get(
    '/order/held',
    ...canRead,
    asyncRoute(async (_req, res) => res.json(ok(order.listHeld())))
  );
  router.post(
    '/order/recall-held',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(order.recallHeld((req.body || {}).id))))
  );
  router.post(
    '/order/delete-held',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(order.deleteHeld((req.body || {}).id))))
  );
  router.get(
    '/shift/current',
    ...canRead,
    asyncRoute(async (_req, res) => res.json(ok(order.currentShift())))
  );
  router.post(
    '/shift/open',
    ...canWrite,
    asyncRoute(async (req, res) =>
      res.json(ok(order.openShift((req.body || {}).openingCash, req.user)))
    )
  );
  router.post(
    '/shift/close',
    ...canWrite,
    asyncRoute(async (req, res) =>
      res.json(ok(order.closeShift((req.body || {}).countedCash)))
    )
  );

  // 05/07. Receipts and history
  router.post(
    '/transactions/query',
    ...canRead,
    asyncRoute(async (req, res) => res.json(ok(transactions.query(req.body || {}))))
  );
  router.get(
    '/transactions/get',
    ...canRead,
    asyncRoute(async (req, res) => res.json(ok(transactions.get(req.query.id))))
  );
  router.post(
    '/transactions/delete',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(transactions.remove((req.body || {}).id))))
  );

  // 02/08. Dashboard and reports
  router.get(
    '/analytics/dashboard',
    ...canRead,
    asyncRoute(async (req, res) => res.json(ok(analytics.dashboard(req.query.date))))
  );
  router.get(
    '/analytics/sales-report',
    ...canRead,
    asyncRoute(async (req, res) => res.json(ok(analytics.salesReport(req.query.period))))
  );

  // Exports
  router.post(
    '/export/transactions',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(exporter.transactions(req.body || {}))))
  );
  router.post(
    '/export/sales-report',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(exporter.salesReport(req.body || {}))))
  );
  router.post(
    '/export/pick-directory',
    ...canWrite,
    asyncRoute(async (_req, res) => res.json(ok(exporter.pickDirectory())))
  );

  // 05. Printer
  router.get(
    '/printer/list',
    ...canRead,
    asyncRoute(async (_req, res) => res.json(ok(printer.list())))
  );
  router.post(
    '/printer/print-receipt',
    ...canWrite,
    asyncRoute(async (req, res) =>
      res.json(ok(printer.printReceipt((req.body || {}).txId)))
    )
  );
  router.post(
    '/printer/test-print',
    ...canWrite,
    asyncRoute(async (_req, res) => res.json(ok(printer.testPrint())))
  );
  router.post(
    '/printer/open-drawer',
    ...canWrite,
    asyncRoute(async (_req, res) => res.json(ok(printer.openCashDrawer())))
  );

  // 09. Backup
  router.post(
    '/backup/create',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(backup.create((req.body || {}).format))))
  );
  router.post(
    '/backup/restore',
    ...canWrite,
    asyncRoute(async (_req, res) => res.json(ok(backup.restore())))
  );

  // 01. License and entitlement
  router.get(
    '/license/status',
    ...canRead,
    asyncRoute(async (req, res) => sendLicense(res, await license.getStatus(req.user)))
  );
  router.post(
    '/license/subscribe',
    requireAuth,
    asyncRoute(async (req, res) =>
      sendLicense(res, await license.subscribe(req.user, req.body || {}))
    )
  );
  router.post(
    '/license/demo',
    requireAuth,
    asyncRoute(async (req, res) => sendLicense(res, await license.switchDemo(req.user)))
  );
  router.post(
    '/license/device-request',
    ...canRead,
    asyncRoute(async (req, res) =>
      sendLicense(res, await license.generateDeviceRequest(req.user))
    )
  );
  router.post(
    '/license/activate',
    requireAuth,
    asyncRoute(async (req, res) => sendLicense(res, await license.activate(req.user, req.body || {})))
  );

  // 09. Settings
  router.get(
    '/settings/get',
    ...canRead,
    asyncRoute(async (_req, res) => res.json(ok(settings.get())))
  );
  router.post(
    '/settings/save',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(settings.save(req.body || {}))))
  );

  // 11. KDS
  router.post(
    '/kds/send',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(kds.send(req.body || {}))))
  );
  router.get(
    '/kds/tickets',
    ...canRead,
    asyncRoute(async (req, res) => res.json(ok(kds.list(req.query.stationId))))
  );
  router.post(
    '/kds/status',
    ...canWrite,
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      return res.json(ok(kds.updateStatus(body.ticketId, body.status)));
    })
  );
  router.post(
    '/kds/reprint',
    ...canWrite,
    asyncRoute(async (req, res) => res.json(ok(kds.reprint((req.body || {}).ticketId))))
  );

  // 10. Diagnostics
  router.get(
    '/diagnostics/version',
    ...canRead,
    asyncRoute(async (_req, res) => res.json(ok(diagnostics.version())))
  );
  router.post(
    '/diagnostics/support-bundle',
    ...canWrite,
    asyncRoute(async (_req, res) => res.json(ok(diagnostics.exportSupportBundle())))
  );

  return router;
}

module.exports = { createPosRouter };
