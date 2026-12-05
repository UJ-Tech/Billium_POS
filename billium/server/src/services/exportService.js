/* Server-side exports for history and sales reports.
   PDF/Excel renderers are not bundled with the web server; CSV/JSON are. */
const fs = require('fs');
const path = require('path');

const { AppError } = require('../utils/errors');
const { fromPaise, localDateString } = require('../utils/money');
const { salesReport } = require('./analyticsService');

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(rows) {
  return rows.map((row) => row.map(csvEscape).join(',')).join('\r\n');
}

function resolveExportDir(config, requested) {
  const candidates = [];
  if (requested && path.isAbsolute(String(requested))) candidates.push(String(requested));
  if (config.exportDir) candidates.push(config.exportDir);
  candidates.push(path.join(config.dataDir, 'exports'));

  for (const candidate of candidates) {
    try {
      fs.mkdirSync(candidate, { recursive: true });
      return candidate;
    } catch (_) {
      /* try the next safe location */
    }
  }
  throw new AppError('EXPORT_DIR_UNAVAILABLE', 'No writable export directory is available.', 500);
}

function timestampSlug() {
  const now = new Date();
  return `${localDateString(now).replace(/-/g, '')}_${String(now.getHours()).padStart(
    2,
    '0'
  )}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
}

function transactionRows(db) {
  return db
    .prepare(
      `SELECT t.receipt_number, t.business_date, t.created_at, t.customer_name,
              t.payment_type, t.subtotal_paise, t.discount_paise, t.total_paise,
              COALESCE(SUM(ti.quantity), 0) AS items
         FROM transactions t
         LEFT JOIN transaction_items ti ON ti.transaction_id = t.id
        GROUP BY t.id
        ORDER BY t.business_date DESC, t.receipt_number DESC`
    )
    .all();
}

function writeFile(dir, filename, contents) {
  const filePath = path.join(dir, filename);
  fs.writeFileSync(filePath, contents, 'utf8');
  return filePath;
}

function exportTransactions(db, options, config) {
  const dir = resolveExportDir(config, options && options.dir);
  const timestamp = timestampSlug();
  const rows = transactionRows(db);
  const format = String((options && options.format) || 'csv').toLowerCase();

  if (format === 'csv') {
    const csv = toCsv([
      ['Receipt No', 'Date', 'Time', 'Customer', 'Payment', 'Items', 'Subtotal INR', 'Discount INR', 'Total INR'],
      ...rows.map((row) => [
        row.receipt_number,
        row.business_date,
        row.created_at,
        row.customer_name,
        row.payment_type,
        row.items,
        fromPaise(row.subtotal_paise).toFixed(2),
        fromPaise(row.discount_paise).toFixed(2),
        fromPaise(row.total_paise).toFixed(2)
      ])
    ]);
    return {
      filePath: writeFile(dir, `transactions_${timestamp}.csv`, csv),
      format,
      rows: rows.length
    };
  }

  if (format === 'json') {
    return {
      filePath: writeFile(
        dir,
        `transactions_${timestamp}.json`,
        JSON.stringify({ exportedAt: new Date().toISOString(), transactions: rows }, null, 2)
      ),
      format,
      rows: rows.length
    };
  }

  throw new AppError(
    'UNSUPPORTED_FORMAT',
    `${format.toUpperCase()} export is not available from the web server. Use CSV.`,
    501
  );
}

function exportSalesReport(db, options, config) {
  const dir = resolveExportDir(config, options && options.dir);
  const report = salesReport(db, options && options.period);
  const format = String((options && options.format) || 'csv').toLowerCase();
  const safePeriod = report.period.replace(/[^0-9A-Za-z-]/g, '_');

  if (format === 'csv') {
    const csv = toCsv([
      ['Period', 'Item', 'Variant', 'Qty Sold', 'Revenue INR'],
      ...report.items.map((item) => [
        report.period,
        item.name,
        item.variantName,
        item.qty,
        item.revenue.toFixed(2)
      ])
    ]);
    return {
      filePath: writeFile(dir, `sales_report_${safePeriod}.csv`, csv),
      format,
      report
    };
  }

  if (format === 'json') {
    return {
      filePath: writeFile(
        dir,
        `sales_report_${safePeriod}.json`,
        JSON.stringify(report, null, 2)
      ),
      format,
      report
    };
  }

  throw new AppError(
    'UNSUPPORTED_FORMAT',
    `${format.toUpperCase()} export is not available from the web server. Use CSV.`,
    501
  );
}

function pickDirectory(config) {
  return { path: resolveExportDir(config), selected: true };
}

function createExportService({ db, config }) {
  return {
    transactions: (options) => exportTransactions(db, options, config),
    salesReport: (options) => exportSalesReport(db, options, config),
    pickDirectory: () => pickDirectory(config)
  };
}

module.exports = { createExportService };
