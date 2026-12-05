/* Checkout transactions and receipt line items: history queries, receipt
   lookup, and deletion. Amounts are converted to rupees for the API. */
const { AppError } = require('../utils/errors');
const { fromPaise, displayDate, displayTime } = require('../utils/money');

function itemsFor(db, transactionId) {
  return db
    .prepare(
      `SELECT item_name, category_name, variant_name, unit_price_paise,
              quantity, line_total_paise
         FROM transaction_items
        WHERE transaction_id = ?
        ORDER BY position, id`
    )
    .all(transactionId)
    .map((row) => ({
      name: row.item_name,
      category: row.category_name,
      variantName: row.variant_name,
      unitPrice: fromPaise(row.unit_price_paise),
      quantity: row.quantity,
      lineTotal: fromPaise(row.line_total_paise)
    }));
}

function transactionDto(db, row) {
  const items = itemsFor(db, row.id);
  return {
    id: row.id,
    receiptNumber: row.receipt_number,
    businessDate: row.business_date,
    date: displayDate(row.created_at),
    time: displayTime(row.created_at),
    createdAt: row.created_at,
    customerName: row.customer_name,
    tableLabel: row.table_label,
    paymentType: row.payment_type,
    paymentReference: row.payment_reference,
    cashierName: row.cashier_name,
    subtotal: fromPaise(row.subtotal_paise),
    discountPercent: row.discount_percent,
    discountAmount: fromPaise(row.discount_paise),
    total: fromPaise(row.total_paise),
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    items
  };
}

function getTransaction(db, id) {
  let row;
  if (id === null || id === undefined || id === '') {
    row = db
      .prepare(
        `SELECT * FROM transactions
          ORDER BY business_date DESC, receipt_number DESC, id DESC
          LIMIT 1`
      )
      .get();
  } else {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId < 1) {
      throw new AppError('VALIDATION_ERROR', 'Invalid transaction id.', 400);
    }
    row = db.prepare('SELECT * FROM transactions WHERE id = ?').get(numericId);
  }
  if (!row) throw new AppError('NOT_FOUND', 'Receipt not found.', 404);
  return transactionDto(db, row);
}

function queryTransactions(db, filters = {}) {
  const search = String(filters.search || '').trim();
  const paymentType = String(filters.paymentType || '').trim();
  const date = String(filters.date || '').trim();
  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(filters.pageSize, 10) || 100));

  const where = [];
  const params = {};

  if (search) {
    where.push('(t.customer_name LIKE @search OR CAST(t.receipt_number AS TEXT) LIKE @search)');
    params.search = `%${search}%`;
  }
  if (paymentType && paymentType.toLowerCase() !== 'all' && paymentType.toLowerCase() !== 'all payments') {
    const normalized = paymentType.toLowerCase() === 'online' ? 'Online' : 'Cash';
    where.push('t.payment_type = @paymentType');
    params.paymentType = normalized;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    where.push('t.business_date = @date');
    params.date = date;
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db
    .prepare(`SELECT COUNT(*) AS n FROM transactions t ${whereSql}`)
    .get(params).n;

  const rows = db
    .prepare(
      `SELECT t.*
         FROM transactions t
         ${whereSql}
        ORDER BY t.business_date DESC, t.receipt_number DESC, t.id DESC
        LIMIT @limit OFFSET @offset`
    )
    .all({ ...params, limit: pageSize, offset: (page - 1) * pageSize });

  return {
    items: rows.map((row) => transactionDto(db, row)),
    total,
    page,
    pageSize,
    hasMore: page * pageSize < total
  };
}

function deleteTransaction(db, id) {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId < 1) {
    throw new AppError('VALIDATION_ERROR', 'Invalid transaction id.', 400);
  }
  const existing = db.prepare('SELECT id FROM transactions WHERE id = ?').get(numericId);
  if (!existing) throw new AppError('NOT_FOUND', 'Receipt not found.', 404);
  db.prepare('DELETE FROM transactions WHERE id = ?').run(numericId);
  return { deleted: true, id: numericId };
}

function createTransactionService(db) {
  return {
    query: (filters) => queryTransactions(db, filters),
    get: (id) => getTransaction(db, id),
    remove: (id) => deleteTransaction(db, id)
  };
}

module.exports = { createTransactionService, getTransaction, transactionDto };
