/* Billium Web & Backend Bridge Server
   Serves ../billium_app static HTML screens and wires /api/* routes directly to billium/src/main services. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createServices } = require('./src/main/createServices');
const { fail } = require('./src/shared/contracts');

const PORT = Number(process.env.PORT || 4173);
const APP_ROOT = path.resolve(__dirname, '../billium_app');
const DATA_DIR = path.join(__dirname, 'data');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8'
};

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function createBilliumServer() {
  const { db, services } = createServices({ userDataDir: DATA_DIR });

  const API_ROUTES = {
    'GET /api/menu/list': () => services.menu.list(),
    'POST /api/menu/save': (body) => services.menu.save(body),
    'POST /api/menu/delete': (body) => services.menu.delete(body.id),
    'POST /api/menu/normalize': () => services.menu.normalize(),

    'POST /api/order/checkout': (body) => services.order.checkout(body),
    'POST /api/order/hold': (body) => services.order.hold(body),
    'GET /api/order/held': () => services.order.listHeld(),
    'POST /api/order/recall-held': (body) => services.order.recallHeld(body.id),
    'POST /api/order/delete-held': (body) => services.order.deleteHeld(body.id),
    'GET /api/shift/current': () => services.order.getCurrentShift(),
    'POST /api/shift/open': (body) => services.order.openShift(body.openingCash),
    'POST /api/shift/close': (body) => services.order.closeShift(body.countedCash),

    'POST /api/transactions/query': (body) => services.analytics.queryTransactions(body),
    'GET /api/transactions/get': (_body, urlObj) => services.analytics.getTransactionById(urlObj.searchParams.get('id')),
    'POST /api/transactions/delete': (body) => services.analytics.deleteTransaction(body.id),

    'GET /api/analytics/dashboard': (_body, urlObj) => services.analytics.getDashboard(urlObj.searchParams.get('date') || ''),
    'GET /api/analytics/sales-report': (_body, urlObj) => services.analytics.getSalesReport(urlObj.searchParams.get('period') || ''),

    'POST /api/export/transactions': (body) => services.exporter.exportTransactions(body),
    'POST /api/export/sales-report': (body) => services.exporter.exportSalesReport(body),
    'POST /api/export/pick-directory': () => services.exporter.pickDirectory(),

    'GET /api/printer/list': () => services.printer.listPrinters(null),
    'POST /api/printer/print-receipt': (body) => services.printer.printReceipt(body.txId),
    'POST /api/printer/test-print': () => services.printer.testPrint(),
    'POST /api/printer/open-drawer': () => services.printer.openCashDrawer(),

    'POST /api/backup/create': (body) => services.backup.createBackup(body.format),
    'POST /api/backup/restore': () => services.backup.restoreBackup(),

    'GET /api/license/status': () => services.license.getStatus(),
    'POST /api/license/demo': () => services.license.switchDemo(),
    'POST /api/license/device-request': () => services.license.generateDeviceRequest(),
    'POST /api/license/activate': () => services.license.activateFile(),
    'POST /api/license/subscribe': (body) => services.license.subscribe(body),
    'GET /api/settings/get': () => services.license.getSettings(),
    'POST /api/settings/save': (body) => services.license.saveSettings(body),

    'POST /api/auth/login': (body) => services.license.loginUser(body),
    'POST /api/auth/signup': (body) => services.license.signupUser(body),
    'GET /api/auth/session': () => services.license.getSession(),
    'POST /api/auth/logout': () => services.license.logoutUser(),

    'GET /api/kds/tickets': (_body, urlObj) => services.kds.listTickets(urlObj.searchParams.get('stationId') || 'all'),
    'POST /api/kds/send': (body) => services.kds.sendOrder(body),
    'POST /api/kds/status': (body) => services.kds.updateStatus(body.ticketId, body.status),
    'POST /api/kds/reprint': (body) => services.kds.reprintTicket(body.ticketId),

    'GET /api/diagnostics/version': () => services.diagnostics.getVersion(),
    'POST /api/diagnostics/support-bundle': () => services.diagnostics.exportSupportBundle()
  };

  const GATED_ROUTES = new Set([
    'POST /api/menu/save',
    'POST /api/menu/delete',
    'POST /api/order/checkout',
    'POST /api/order/hold',
    'POST /api/order/recall-held',
    'POST /api/export/transactions',
    'POST /api/export/sales-report',
    'POST /api/backup/create',
    'POST /api/backup/restore',
    'POST /api/kds/send'
  ]);

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const routeKey = `${req.method} ${urlObj.pathname}`;

    if (urlObj.pathname.startsWith('/api/')) {
      const handler = API_ROUTES[routeKey];
      if (!handler) {
        return sendJson(res, 404, fail('NOT_FOUND', `Unknown API endpoint: ${routeKey}`));
      }
      if (GATED_ROUTES.has(routeKey) && services.license.isTrialExpired()) {
        return sendJson(
          res,
          402,
          fail('TRIAL_EXPIRED', 'Your 5-day free trial has ended. Please buy a subscription to continue.')
        );
      }
      try {
        const body = req.method === 'POST' ? await readJsonBody(req) : {};
        const result = await handler(body, urlObj);
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, 400, fail('BAD_REQUEST', err.message || 'Invalid request'));
      }
    }

    // Static files from billium_app/
    let reqPath = decodeURIComponent(urlObj.pathname);
    if (reqPath === '/') reqPath = '/index.html';

    const resolved = path.resolve(APP_ROOT, '.' + reqPath);
    if (!resolved.startsWith(APP_ROOT)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Forbidden');
    }

    let filePath = resolved;
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }

    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  return { server, db, services };
}

if (require.main === module) {
  const { server } = createBilliumServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Billium connected server running at http://localhost:${PORT}/`);
    console.log(`Serving UI from ${APP_ROOT} and backend data from ${DATA_DIR}`);
  });
}

module.exports = { createBilliumServer };
