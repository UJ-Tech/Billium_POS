/* Version information and a plain JSON support bundle for troubleshooting. */
const fs = require('fs');
const path = require('path');

const { localDateString } = require('../utils/money');

const PACKAGE_VERSION = '1.0.0';

function versionInfo(db, config) {
  return {
    app: 'Billium POS & KDS',
    version: PACKAGE_VERSION,
    schemaVersion: 1,
    storage: 'sqlite',
    database: config.dbPath || null,
    environment: config.env,
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    counts: {
      menuItems: db.prepare('SELECT COUNT(*) AS n FROM menu_items').get().n,
      transactions: db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n,
      heldOrders: db.prepare('SELECT COUNT(*) AS n FROM held_orders').get().n,
      openKdsTickets: db
        .prepare("SELECT COUNT(*) AS n FROM kds_tickets WHERE status IN ('new','preparing','ready')")
        .get().n
    }
  };
}

function exportSupportBundle(db, config) {
  const dir = config.exportDir || path.join(config.dataDir, 'exports');
  fs.mkdirSync(dir, { recursive: true });
  const now = new Date();
  const filePath = path.join(
    dir,
    `billium_support_${localDateString(now).replace(/-/g, '')}_${String(now.getHours()).padStart(
      2,
      '0'
    )}${String(now.getMinutes()).padStart(2, '0')}.json`
  );
  const settings = db.prepare('SELECT * FROM app_settings WHERE id = 1').get();
  fs.writeFileSync(
    filePath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        version: versionInfo(db, config),
        settings: {
          shopName: settings.shop_name,
          paperWidth: settings.paper_width,
          printerName: settings.printer_name
        }
      },
      null,
      2
    ),
    'utf8'
  );
  return { filePath, generatedAt: new Date().toISOString() };
}

function createDiagnosticsService({ db, config }) {
  return {
    version: () => versionInfo(db, config),
    exportSupportBundle: () => exportSupportBundle(db, config)
  };
}

module.exports = { createDiagnosticsService };
