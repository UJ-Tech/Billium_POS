/* Printer discovery and receipt print bookkeeping. The browser supplies the
   actual print dialog; the server records the print event and printer choice. */
const { AppError } = require('../utils/errors');

function printerSettings(db) {
  return db
    .prepare('SELECT printer_name, paper_width FROM app_settings WHERE id = 1')
    .get();
}

function listPrinters(db) {
  const settings = printerSettings(db);
  const configured = settings.printer_name || 'System Default Printer';
  const widths = settings.paper_width === '58mm' ? ['58mm'] : ['80mm'];
  return {
    defaultPrinter: configured,
    paperWidth: settings.paper_width,
    printers: [
      { name: configured, paperWidths: widths, isDefault: true },
      { name: 'Microsoft Print to PDF', paperWidths: ['80mm', '58mm'], isDefault: false }
    ]
  };
}

function printReceipt(db, payload = {}) {
  const requested = Number(payload.txId);
  const row = Number.isInteger(requested) && requested > 0
    ? db.prepare('SELECT * FROM transactions WHERE id = ?').get(requested)
    : db
        .prepare(
          `SELECT * FROM transactions
            ORDER BY business_date DESC, receipt_number DESC, id DESC
            LIMIT 1`
        )
        .get();

  if (!row) throw new AppError('NOT_FOUND', 'Receipt not found.', 404);

  db.prepare(
    `UPDATE transactions
        SET printed_at = strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime'),
            print_count = print_count + 1
      WHERE id = ?`
  ).run(row.id);

  return {
    printed: true,
    printerName: printerSettings(db).printer_name || 'System Default Printer',
    paperWidth: printerSettings(db).paper_width,
    transactionId: row.id,
    receiptNumber: row.receipt_number
  };
}

function createPrinterService(db) {
  return {
    list: () => listPrinters(db),
    printReceipt: (txId) => printReceipt(db, { txId }),
    testPrint: () => ({
      printed: true,
      printerName: printerSettings(db).printer_name || 'System Default Printer',
      test: true
    }),
    openCashDrawer: () => ({ opened: true, pulse: 'ESC/POS drawer kick' })
  };
}

module.exports = { createPrinterService };
