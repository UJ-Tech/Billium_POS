/* POS order flow: server-side price/total recomputation, checkout with a
   daily sequential receipt number, held-order park/recall, and cash shifts. */
const { AppError } = require('../utils/errors');
const { toPaise, fromPaise, localDateString, displayTime } = require('../utils/money');
const { getTransaction } = require('./transactionService');

const MAX_LINES = 100;

function normalizeCustomer(value) {
  const customer = String(value || '').trim() || 'Counter';
  if (customer.length > 120) {
    throw new AppError('VALIDATION_ERROR', 'Customer/table name is too long.', 400);
  }
  return customer;
}

function normalizePayment(value) {
  const payment = String(value || 'Cash').trim().toLowerCase();
  if (payment === 'cash') return 'Cash';
  if (['online', 'upi', 'card'].includes(payment)) return 'Online';
  throw new AppError('INVALID_PAYMENT', 'Payment type must be Cash or Online.', 400);
}

function normalizeDiscount(value) {
  const discount = Number(value == null || value === '' ? 0 : value);
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
    throw new AppError('VALIDATION_ERROR', 'Discount must be between 0 and 100.', 400);
  }
  return discount;
}

function resolveOrderLines(db, items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('EMPTY_CART', 'Add at least one item before continuing.', 400);
  }
  if (items.length > MAX_LINES) {
    throw new AppError('VALIDATION_ERROR', 'Too many line items.', 400);
  }

  const itemStatement = db.prepare(
    `SELECT mi.id, mi.name, mc.name AS category
       FROM menu_items mi
       JOIN menu_categories mc ON mc.id = mi.category_id
      WHERE mi.id = ?`
  );
  const variantStatement = db.prepare(
    `SELECT id, variant_index, name, price_paise
       FROM menu_item_variants
      WHERE item_id = ? AND variant_index = ?`
  );

  return items.map((raw, index) => {
    const quantity = Number.parseInt(raw && raw.quantity, 10);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
      throw new AppError(
        'INVALID_QUANTITY',
        `Line ${index + 1} needs a quantity between 1 and 999.`,
        400
      );
    }

    const numericId = Number(raw && raw.itemId);
    const item = Number.isInteger(numericId) && numericId > 0
      ? itemStatement.get(numericId)
      : null;

    if (item) {
      const variantIndex = Number.parseInt(raw.variantIndex, 10) || 0;
      const variant = variantStatement.get(item.id, variantIndex);
      if (!variant) {
        throw new AppError(
          'INVALID_VARIANT',
          `${item.name} has no variant #${variantIndex}.`,
          400
        );
      }
      return {
        itemId: item.id,
        variantId: variant.id,
        variantIndex: variant.variant_index,
        name: item.name,
        category: item.category,
        variantName: variant.name,
        unitPricePaise: variant.price_paise,
        quantity,
        lineTotalPaise: variant.price_paise * quantity
      };
    }

    const name = String((raw && raw.name) || '').trim();
    if (!name) throw new AppError('VALIDATION_ERROR', 'Every line needs an item name.', 400);
    const unitPricePaise = toPaise(raw && raw.unitPrice);
    if (!Number.isInteger(unitPricePaise) || unitPricePaise < 0) {
      throw new AppError('VALIDATION_ERROR', `Invalid price for ${name}.`, 400);
    }

    return {
      itemId: null,
      variantId: null,
      variantIndex: Number.parseInt(raw && raw.variantIndex, 10) || 0,
      name,
      category: null,
      variantName: String((raw && raw.variantName) || 'Regular').trim() || 'Regular',
      unitPricePaise,
      quantity,
      lineTotalPaise: unitPricePaise * quantity
    };
  });
}

function computeTotals(lines, discountPercent) {
  const subtotalPaise = lines.reduce((sum, line) => sum + line.lineTotalPaise, 0);
  const discountPaise = Math.round(subtotalPaise * (discountPercent / 100));
  return {
    subtotalPaise,
    discountPaise,
    totalPaise: subtotalPaise - discountPaise
  };
}

function getOpenShift(db) {
  return db.prepare("SELECT * FROM shifts WHERE status = 'open' LIMIT 1").get() || null;
}

function ensureOpenShift(db, user) {
  const existing = getOpenShift(db);
  if (existing) return existing;
  const id = Number(
    db
      .prepare('INSERT INTO shifts (opened_by, opening_cash_paise) VALUES (?, 0)')
      .run(user ? user.name : null).lastInsertRowid
  );
  return db.prepare('SELECT * FROM shifts WHERE id = ?').get(id);
}

function shiftDto(row) {
  if (!row) {
    return {
      id: null,
      status: 'closed',
      openedAt: null,
      openedBy: null,
      openingCash: 0,
      countedCash: null,
      expectedCash: null
    };
  }
  return {
    id: row.id,
    status: row.status,
    openedAt: row.opened_at,
    openedBy: row.opened_by,
    openingCash: fromPaise(row.opening_cash_paise),
    countedCash: row.counted_cash_paise == null ? null : fromPaise(row.counted_cash_paise),
    expectedCash:
      row.expected_cash_paise == null ? null : fromPaise(row.expected_cash_paise)
  };
}

function getCurrentShift(db) {
  return shiftDto(getOpenShift(db));
}

function openShift(db, openingCash, user) {
  if (getOpenShift(db)) {
    throw new AppError('SHIFT_ALREADY_OPEN', 'A shift is already open.', 409);
  }
  const cashPaise = toPaise(openingCash == null ? 0 : openingCash);
  if (!Number.isInteger(cashPaise) || cashPaise < 0) {
    throw new AppError('VALIDATION_ERROR', 'Opening cash must be zero or more.', 400);
  }
  const id = Number(
    db
      .prepare('INSERT INTO shifts (opened_by, opening_cash_paise) VALUES (?, ?)')
      .run(user ? user.name : null, cashPaise).lastInsertRowid
  );
  return shiftDto(db.prepare('SELECT * FROM shifts WHERE id = ?').get(id));
}

function closeShift(db, countedCash) {
  const open = getOpenShift(db);
  if (!open) throw new AppError('NO_OPEN_SHIFT', 'There is no open shift.', 409);

  const countedPaise = toPaise(countedCash == null ? 0 : countedCash);
  if (!Number.isInteger(countedPaise) || countedPaise < 0) {
    throw new AppError('VALIDATION_ERROR', 'Counted cash must be zero or more.', 400);
  }

  const cashSales = db
    .prepare(
      `SELECT COALESCE(SUM(total_paise), 0) AS n
         FROM transactions
        WHERE shift_id = ? AND payment_type = 'Cash'`
    )
    .get(open.id).n;
  const expectedPaise = open.opening_cash_paise + cashSales;

  db.prepare(
    `UPDATE shifts
        SET status = 'closed',
            closed_at = strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime'),
            counted_cash_paise = ?,
            expected_cash_paise = ?
      WHERE id = ?`
  ).run(countedPaise, expectedPaise, open.id);

  return shiftDto(db.prepare('SELECT * FROM shifts WHERE id = ?').get(open.id));
}

function heldItemsFor(db, heldOrderId) {
  return db
    .prepare(
      `SELECT hi.item_id, hi.item_name, hi.variant_name, hi.unit_price_paise,
              hi.quantity, hi.line_total_paise, v.variant_index
         FROM held_order_items hi
         LEFT JOIN menu_item_variants v ON v.id = hi.variant_id
        WHERE hi.held_order_id = ?
        ORDER BY hi.position, hi.id`
    )
    .all(heldOrderId)
    .map((row) => ({
      itemId: row.item_id,
      variantIndex: row.variant_index == null ? 0 : row.variant_index,
      name: row.item_name,
      variantName: row.variant_name,
      unitPrice: fromPaise(row.unit_price_paise),
      quantity: row.quantity,
      lineTotal: fromPaise(row.line_total_paise)
    }));
}

function heldOrderDto(db, row) {
  const items = heldItemsFor(db, row.id);
  return {
    id: row.id,
    label: 'Parked Order',
    customerName: row.customer_name,
    tableLabel: row.table_label,
    discountPercent: row.discount_percent,
    paymentType: row.payment_type,
    subtotal: fromPaise(row.subtotal_paise),
    discountAmount: fromPaise(row.discount_paise),
    total: fromPaise(row.total_paise),
    createdAt: row.created_at,
    heldAt: displayTime(row.created_at),
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    items
  };
}

function getHeldOrder(db, id) {
  const row = db.prepare('SELECT * FROM held_orders WHERE id = ?').get(Number(id));
  if (!row) throw new AppError('NOT_FOUND', 'Held order not found.', 404);
  return heldOrderDto(db, row);
}

function listHeldOrders(db) {
  return db
    .prepare('SELECT * FROM held_orders ORDER BY created_at DESC, id DESC')
    .all()
    .map((row) => heldOrderDto(db, row));
}

function prepareOrder(db, payload) {
  const lines = resolveOrderLines(db, payload && payload.items);
  const discountPercent = normalizeDiscount(payload && payload.discountPercent);
  return {
    lines,
    discountPercent,
    paymentType: normalizePayment(payload && payload.paymentType),
    customerName: normalizeCustomer(payload && payload.customerName),
    tableLabel: payload && payload.tableLabel ? String(payload.tableLabel).trim() : null,
    totals: computeTotals(lines, discountPercent)
  };
}

function holdOrder(db, payload, user) {
  const order = prepareOrder(db, payload);
  const shift = ensureOpenShift(db, user);

  const insert = db.transaction(() => {
    const heldId = Number(
      db
        .prepare(
          `INSERT INTO held_orders
             (customer_name, table_label, discount_percent, payment_type,
              subtotal_paise, discount_paise, total_paise, shift_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          order.customerName,
          order.tableLabel,
          order.discountPercent,
          order.paymentType,
          order.totals.subtotalPaise,
          order.totals.discountPaise,
          order.totals.totalPaise,
          shift.id
        ).lastInsertRowid
    );

    const insertItem = db.prepare(
      `INSERT INTO held_order_items
         (held_order_id, item_id, variant_id, item_name, variant_name,
          unit_price_paise, quantity, line_total_paise, notes, position)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    order.lines.forEach((line, index) => {
      insertItem.run(
        heldId,
        line.itemId,
        line.variantId,
        line.name,
        line.variantName,
        line.unitPricePaise,
        line.quantity,
        line.lineTotalPaise,
        null,
        index
      );
    });

    return heldId;
  });

  return getHeldOrder(db, insert());
}

function recallHeldOrder(db, id) {
  const order = getHeldOrder(db, id);
  db.prepare('DELETE FROM held_orders WHERE id = ?').run(order.id);
  return order;
}

function deleteHeldOrder(db, id) {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId < 1) {
    throw new AppError('VALIDATION_ERROR', 'Invalid held order id.', 400);
  }
  const result = db.prepare('DELETE FROM held_orders WHERE id = ?').run(numericId);
  if (result.changes === 0) throw new AppError('NOT_FOUND', 'Held order not found.', 404);
  return { deleted: true, id: numericId };
}

function checkoutOrder(db, payload, user) {
  const order = prepareOrder(db, payload);
  const shift = ensureOpenShift(db, user);
  const businessDate = localDateString();

  const save = db.transaction(() => {
    const counter = db
      .prepare('SELECT last_receipt_number FROM receipt_counters WHERE business_date = ?')
      .get(businessDate);
    const receiptNumber = (counter ? counter.last_receipt_number : 0) + 1;

    const transactionId = Number(
      db
        .prepare(
          `INSERT INTO transactions
             (receipt_number, business_date, shift_id, customer_name, table_label,
              subtotal_paise, discount_percent, discount_paise, total_paise,
              payment_type, cashier_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          receiptNumber,
          businessDate,
          shift.id,
          order.customerName,
          order.tableLabel,
          order.totals.subtotalPaise,
          order.discountPercent,
          order.totals.discountPaise,
          order.totals.totalPaise,
          order.paymentType,
          user ? user.name : null
        ).lastInsertRowid
    );

    const insertItem = db.prepare(
      `INSERT INTO transaction_items
         (transaction_id, item_id, variant_id, item_name, category_name,
          variant_name, unit_price_paise, quantity, line_total_paise, position)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    order.lines.forEach((line, index) => {
      insertItem.run(
        transactionId,
        line.itemId,
        line.variantId,
        line.name,
        line.category,
        line.variantName,
        line.unitPricePaise,
        line.quantity,
        line.lineTotalPaise,
        index
      );
    });

    return transactionId;
  });

  return getTransaction(db, save());
}

function createOrderService(db) {
  return {
    checkout: (payload, user) => checkoutOrder(db, payload, user),
    hold: (payload, user) => holdOrder(db, payload, user),
    listHeld: () => listHeldOrders(db),
    recallHeld: (id) => recallHeldOrder(db, id),
    deleteHeld: (id) => deleteHeldOrder(db, id),
    currentShift: () => getCurrentShift(db),
    openShift: (openingCash, user) => openShift(db, openingCash, user),
    closeShift: (countedCash) => closeShift(db, countedCash)
  };
}

module.exports = { createOrderService };
