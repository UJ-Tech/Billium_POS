/* Kitchen Display System tickets: send a cart to a station, list the active
   queue, advance the ticket lifecycle, and reprint. */
const { AppError } = require('../utils/errors');
const {
  localDateTimeString,
  parseSqlDateTime,
  displayDate,
  displayTime
} = require('../utils/money');

const STATION_LABELS = {
  beverages: 'Beverages',
  grill: 'Grill & Sandwiches',
  kitchen: 'Main Kitchen'
};

const STATUSES = new Set(['new', 'preparing', 'ready', 'served', 'cancelled']);
const OVERDUE_AFTER_SECONDS = 10 * 60;

function stationLabel(stationId) {
  return STATION_LABELS[stationId] || stationId || 'Main Kitchen';
}

function elapsedSeconds(createdAt) {
  const created = parseSqlDateTime(createdAt).getTime();
  return Math.max(0, Math.floor((Date.now() - created) / 1000));
}

function elapsedLabel(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

function parseKdsItem(entry) {
  if (typeof entry === 'string') {
    const text = entry.trim();
    const match = /^(\d+)\s*x\s*(.+)$/i.exec(text);
    return {
      name: match ? match[2].trim() : text,
      variantName: 'Regular',
      quantity: match ? Number(match[1]) : 1,
      notes: null
    };
  }
  return {
    name: String((entry && (entry.name || entry.itemName)) || 'Item').trim(),
    variantName: String((entry && (entry.variantName || entry.variant)) || 'Regular').trim(),
    quantity: Number.parseInt(entry && entry.quantity, 10) || 1,
    notes: (entry && (entry.notes || entry.note || entry.noteText)) || null
  };
}

function ticketItems(db, ticketId) {
  return db
    .prepare(
      `SELECT item_name, variant_name, quantity, notes
         FROM kds_ticket_items
        WHERE ticket_id = ?
        ORDER BY position, id`
    )
    .all(ticketId)
    .map((row) => ({
      name:
        row.variant_name && row.variant_name !== 'Regular'
          ? `${row.item_name} (${row.variant_name})`
          : row.item_name,
      quantity: row.quantity,
      note: row.notes || null
    }));
}

function ticketDto(db, row) {
  const items = ticketItems(db, row.id);
  const seconds = elapsedSeconds(row.created_at);
  const overdue =
    ['new', 'preparing'].includes(row.status) && seconds >= OVERDUE_AFTER_SECONDS;
  return {
    id: row.id,
    transactionId: row.transaction_id,
    receiptNumber: row.receipt_number == null ? 'NEW' : row.receipt_number,
    customerName: row.customer_name,
    tableLabel: row.table_label,
    stationId: row.station_id,
    stationLabel: stationLabel(row.station_id),
    status: overdue ? 'overdue' : row.status,
    notes: row.notes,
    createdAt: row.created_at,
    date: displayDate(row.created_at),
    time: displayTime(row.created_at),
    elapsed: elapsedLabel(seconds),
    elapsedSeconds: seconds,
    items: items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      note: item.note
    }))
  };
}

function getTicket(db, id) {
  const row = db.prepare('SELECT * FROM kds_tickets WHERE id = ?').get(Number(id));
  if (!row) throw new AppError('NOT_FOUND', 'Kitchen ticket not found.', 404);
  return ticketDto(db, row);
}

function createTicket(db, payload = {}) {
  const entries = Array.isArray(payload.items) ? payload.items : [];
  const items = entries.map(parseKdsItem).filter((item) => item.name);
  if (items.length === 0) {
    throw new AppError('EMPTY_TICKET', 'A kitchen ticket needs at least one item.', 400);
  }

  const stationId = String(payload.stationId || 'kitchen').trim().toLowerCase() || 'kitchen';
  const customerName = String(payload.customerName || 'Counter').trim() || 'Counter';
  const receiptNumber = Number.parseInt(payload.receiptNumber, 10);
  const tableLabel = payload.tableLabel ? String(payload.tableLabel).trim() : null;

  const create = db.transaction(() => {
    const ticketId = Number(
      db
        .prepare(
          `INSERT INTO kds_tickets
             (receipt_number, customer_name, table_label, station_id, status, notes)
           VALUES (?, ?, ?, ?, 'new', ?)`
        )
        .run(
          Number.isInteger(receiptNumber) && receiptNumber > 0 ? receiptNumber : null,
          customerName,
          tableLabel,
          stationId,
          payload.notes ? String(payload.notes) : null
        ).lastInsertRowid
    );

    const insertItem = db.prepare(
      `INSERT INTO kds_ticket_items
         (ticket_id, item_name, variant_name, quantity, notes, position)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    items.forEach((item, index) => {
      insertItem.run(
        ticketId,
        item.name,
        item.variantName,
        Math.max(1, item.quantity),
        item.notes ? String(item.notes) : null,
        index
      );
    });

    return ticketId;
  });

  return getTicket(db, create());
}

function listTickets(db, stationId) {
  const station = String(stationId || 'all').trim().toLowerCase();
  const rows =
    station && station !== 'all'
      ? db
          .prepare(
            `SELECT * FROM kds_tickets
              WHERE station_id = ? AND status IN ('new', 'preparing', 'ready')
              ORDER BY created_at ASC, id ASC`
          )
          .all(station)
      : db
          .prepare(
            `SELECT * FROM kds_tickets
              WHERE status IN ('new', 'preparing', 'ready')
              ORDER BY created_at ASC, id ASC`
          )
          .all();
  return rows.map((row) => ticketDto(db, row));
}

function updateTicketStatus(db, ticketId, status) {
  const nextStatus = String(status || '').trim().toLowerCase();
  if (!STATUSES.has(nextStatus)) {
    throw new AppError('INVALID_STATUS', 'Unknown kitchen ticket status.', 400);
  }

  const id = Number(ticketId);
  if (!Number.isInteger(id) || id < 1) {
    throw new AppError('VALIDATION_ERROR', 'Invalid kitchen ticket id.', 400);
  }
  const ticket = db.prepare('SELECT * FROM kds_tickets WHERE id = ?').get(id);
  if (!ticket) throw new AppError('NOT_FOUND', 'Kitchen ticket not found.', 404);

  const now = localDateTimeString();
  let acknowledgedAt = ticket.acknowledged_at;
  let readyAt = ticket.ready_at;
  let servedAt = ticket.served_at;

  if (['preparing', 'ready', 'served'].includes(nextStatus) && !acknowledgedAt) {
    acknowledgedAt = now;
  }
  if (['ready', 'served'].includes(nextStatus) && !readyAt) readyAt = now;
  if (nextStatus === 'served' && !servedAt) servedAt = now;

  db.prepare(
    `UPDATE kds_tickets
        SET status = ?, acknowledged_at = ?, ready_at = ?, served_at = ?
      WHERE id = ?`
  ).run(nextStatus, acknowledgedAt, readyAt, servedAt, id);

  return getTicket(db, id);
}

function reprintTicket(db, ticketId) {
  const id = Number(ticketId);
  if (!Number.isInteger(id) || id < 1) {
    throw new AppError('VALIDATION_ERROR', 'Invalid kitchen ticket id.', 400);
  }
  const ticket = db.prepare('SELECT id FROM kds_tickets WHERE id = ?').get(id);
  if (!ticket) throw new AppError('NOT_FOUND', 'Kitchen ticket not found.', 404);

  db.prepare('UPDATE kds_tickets SET reprint_count = reprint_count + 1 WHERE id = ?').run(id);
  return { reprinted: true, ticket: getTicket(db, id) };
}

function createKdsService(db) {
  return {
    send: (payload) => createTicket(db, payload),
    list: (stationId) => listTickets(db, stationId),
    updateStatus: (ticketId, status) => updateTicketStatus(db, ticketId, status),
    reprint: (ticketId) => reprintTicket(db, ticketId)
  };
}

module.exports = { createKdsService };
