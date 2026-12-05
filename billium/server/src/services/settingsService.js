/* Shop identity, printer, storage, and daily-discount settings. */
const { AppError } = require('../utils/errors');

function settingsDto(row) {
  return {
    shopName: row.shop_name,
    shopContact: row.shop_contact || '',
    gstNumber: row.gstin || '',
    shopAddress: row.shop_address || '',
    storageDir: row.export_dir || '',
    printerName: row.printer_name || '',
    paperWidth: row.paper_width,
    dailyDiscountPercent: row.daily_discount_percent,
    dailyDiscountDate: row.daily_discount_date,
    updatedAt: row.updated_at
  };
}

function getSettings(db) {
  const row = db.prepare('SELECT * FROM app_settings WHERE id = 1').get();
  return settingsDto(row);
}

function cleanText(value, fallback, maxLength = 200) {
  if (value === undefined || value === null) return fallback;
  const text = String(value).trim();
  if (text.length > maxLength) {
    throw new AppError('VALIDATION_ERROR', 'Setting value is too long.', 400);
  }
  return text;
}

function saveSettings(db, payload = {}) {
  const current = db.prepare('SELECT * FROM app_settings WHERE id = 1').get();

  const shopName = cleanText(payload.shopName, current.shop_name, 120) || 'Billium Store';
  const shopContact = cleanText(payload.shopContact, current.shop_contact || '', 60);
  const gstNumber = cleanText(payload.gstNumber, current.gstin || '', 20);
  const shopAddress = cleanText(payload.shopAddress, current.shop_address || '', 300);
  const storageDir = cleanText(payload.storageDir, current.export_dir || '', 500);
  const printerName = cleanText(payload.printerName, current.printer_name || '', 200);

  const paperWidth = String(payload.paperWidth || current.paper_width || '80mm');
  if (!['58mm', '80mm'].includes(paperWidth)) {
    throw new AppError('VALIDATION_ERROR', 'Paper width must be 58mm or 80mm.', 400);
  }

  const discount = Number(
    payload.dailyDiscountPercent === undefined || payload.dailyDiscountPercent === ''
      ? current.daily_discount_percent
      : payload.dailyDiscountPercent
  );
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
    throw new AppError('VALIDATION_ERROR', 'Daily discount must be between 0 and 100.', 400);
  }

  const discountDate =
    payload.dailyDiscountDate === undefined
      ? current.daily_discount_date
      : cleanText(payload.dailyDiscountDate, null, 10);

  db.prepare(
    `UPDATE app_settings
        SET shop_name = ?, shop_contact = ?, gstin = ?, shop_address = ?,
            export_dir = ?, printer_name = ?, paper_width = ?,
            daily_discount_percent = ?, daily_discount_date = ?
      WHERE id = 1`
  ).run(
    shopName,
    shopContact,
    gstNumber,
    shopAddress,
    storageDir,
    printerName,
    paperWidth,
    discount,
    discountDate
  );

  return getSettings(db);
}

function createSettingsService(db) {
  return {
    get: () => getSettings(db),
    save: (payload) => saveSettings(db, payload)
  };
}

module.exports = { createSettingsService, getSettings };
