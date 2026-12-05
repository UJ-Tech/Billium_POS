/* Local backups of the POS database. JSON snapshots and raw SQLite copies are
   supported; restore is intentionally not wired into the web server yet. */
const fs = require('fs');
const path = require('path');

const { AppError } = require('../utils/errors');
const { localDateString } = require('../utils/money');

const TABLES = [
  'app_settings',
  'menu_categories',
  'menu_items',
  'menu_item_variants',
  'shifts',
  'held_orders',
  'held_order_items',
  'transactions',
  'transaction_items',
  'receipt_counters',
  'kds_tickets',
  'kds_ticket_items'
];

function backupDir(config) {
  const dir = config.backupDir || path.join(config.dataDir, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function stamp() {
  const now = new Date();
  return `${localDateString(now).replace(/-/g, '')}_${String(now.getHours()).padStart(
    2,
    '0'
  )}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
}

function createBackup(db, config, format = 'json') {
  const dir = backupDir(config);
  const normalized = String(format || 'json').toLowerCase();
  const timestamp = stamp();

  if (normalized === 'json') {
    const tables = {};
    TABLES.forEach((table) => {
      tables[table] = db.prepare(`SELECT * FROM ${table}`).all();
    });
    const filePath = path.join(dir, `billium_backup_${timestamp}.json`);
    fs.writeFileSync(
      filePath,
      JSON.stringify(
        { app: 'Billium', version: 1, createdAt: new Date().toISOString(), tables },
        null,
        2
      ),
      'utf8'
    );
    return { filePath, format: 'json', tables: TABLES.length };
  }

  if (normalized === 'db' || normalized === 'sqlite') {
    db.pragma('wal_checkpoint(TRUNCATE)');
    const filePath = path.join(dir, `billium_backup_${timestamp}.db`);
    if (!config.dbPath) {
      throw new AppError('BACKUP_UNAVAILABLE', 'Database path is not available.', 500);
    }
    fs.copyFileSync(config.dbPath, filePath);
    return { filePath, format: 'db' };
  }

  throw new AppError('UNSUPPORTED_FORMAT', 'Backup format must be json or db.', 400);
}

function restoreBackup() {
  throw new AppError(
    'NOT_IMPLEMENTED',
    'Restore from the web server is not enabled yet. Keep the exported backup files and restore them with the desktop app.',
    501
  );
}

function createBackupService({ db, config }) {
  return {
    create: (format) => createBackup(db, config, format),
    restore: () => restoreBackup()
  };
}

module.exports = { createBackupService };
