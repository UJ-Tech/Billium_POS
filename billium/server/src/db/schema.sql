-- ============================================================================
-- Billium POS & KDS - SQLite schema (version 1)
-- Currency: Indian Rupees (INR)
--
-- Money is stored as INTEGER paise (1 rupee = 100 paise) so arithmetic is
-- exact; never store money as floating point. The `v_*_inr` views at the
-- bottom expose rupee amounts (NUMERIC) for dashboards and reports.
--
-- All timestamps are local-time text: 'YYYY-MM-DD HH:MM:SS.SSS'.
-- `business_date` is the local calendar day ('YYYY-MM-DD') used for the
-- daily receipt sequence, daily discount reset, and daily reports.
--
-- Apply this file once per database (idempotent). Foreign keys are enabled
-- per connection by the Electron main process (better-sqlite3):
--   db.pragma('foreign_keys = ON');
-- ============================================================================

PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

BEGIN;

-- ---------------------------------------------------------------------------
-- Schema bookkeeping
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schema_migrations (
  version    INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime'))
);

-- ---------------------------------------------------------------------------
-- 09. Settings, printer & backup (single row)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_settings (
  id                     INTEGER PRIMARY KEY CHECK (id = 1),
  shop_name              TEXT    NOT NULL DEFAULT 'Sunrise Cafe',
  shop_contact           TEXT,
  gstin                  TEXT,
  shop_address           TEXT,
  export_dir             TEXT,
  printer_name           TEXT,
  paper_width            TEXT    NOT NULL DEFAULT '80mm'
                                 CHECK (paper_width IN ('58mm', '80mm')),
  daily_discount_percent REAL    NOT NULL DEFAULT 0
                                 CHECK (daily_discount_percent BETWEEN 0 AND 100),
  daily_discount_date    TEXT,   -- YYYY-MM-DD; reset when the day rolls over
  updated_at             TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime'))
);

INSERT OR IGNORE INTO app_settings (id) VALUES (1);

-- ---------------------------------------------------------------------------
-- 06. Menu management
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS menu_categories (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL COLLATE NOCASE UNIQUE
                        CHECK (length(trim(name)) > 0),
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS menu_items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  display_order INTEGER NOT NULL UNIQUE CHECK (display_order > 0), -- the unique '#'
  name          TEXT    NOT NULL CHECK (length(trim(name)) > 0),
  category_id   INTEGER NOT NULL REFERENCES menu_categories (id) ON DELETE RESTRICT,
  kds_station   TEXT    NOT NULL DEFAULT 'Main Kitchen',
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime')),
  updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS ix_menu_items_category
  ON menu_items (category_id, display_order);

CREATE TABLE IF NOT EXISTS menu_item_variants (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id       INTEGER NOT NULL REFERENCES menu_items (id) ON DELETE CASCADE,
  variant_index INTEGER NOT NULL DEFAULT 0 CHECK (variant_index >= 0),
  name          TEXT    NOT NULL DEFAULT 'Regular'
                        CHECK (length(trim(name)) > 0),
  price_paise   INTEGER NOT NULL CHECK (price_paise > 0),
  UNIQUE (item_id, variant_index),
  UNIQUE (item_id, name)
);

-- ---------------------------------------------------------------------------
-- Shifts (open/close cash drawer, daily receipt sequence basis)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS shifts (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  opened_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime')),
  closed_at           TEXT,
  opened_by           TEXT,
  opening_cash_paise  INTEGER NOT NULL DEFAULT 0 CHECK (opening_cash_paise >= 0),
  counted_cash_paise  INTEGER CHECK (counted_cash_paise IS NULL OR counted_cash_paise >= 0),
  expected_cash_paise INTEGER CHECK (expected_cash_paise IS NULL OR expected_cash_paise >= 0),
  status              TEXT    NOT NULL DEFAULT 'open'
                              CHECK (status IN ('open', 'closed')),
  notes               TEXT,
  CHECK (
    (status = 'open'   AND closed_at IS NULL) OR
    (status = 'closed' AND closed_at IS NOT NULL)
  )
);

-- Only one shift may be open at a time.
CREATE UNIQUE INDEX IF NOT EXISTS ux_shifts_single_open
  ON shifts (status) WHERE status = 'open';

CREATE INDEX IF NOT EXISTS ix_shifts_opened_at
  ON shifts (opened_at DESC);

-- Receipt numbers are per business date and strictly monotonic, even after
-- a receipt is deleted. The trigger on `transactions` below advances this.
CREATE TABLE IF NOT EXISTS receipt_counters (
  business_date       TEXT    PRIMARY KEY,
  last_receipt_number INTEGER NOT NULL DEFAULT 0 CHECK (last_receipt_number >= 0)
);

-- ---------------------------------------------------------------------------
-- 04. Held orders (parked carts; items + discount + customer/table)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS held_orders (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name    TEXT    NOT NULL DEFAULT 'Counter'
                           CHECK (length(trim(customer_name)) > 0),
  table_label      TEXT,
  discount_percent REAL    NOT NULL DEFAULT 0
                           CHECK (discount_percent BETWEEN 0 AND 100),
  payment_type     TEXT    NOT NULL DEFAULT 'Cash'
                           CHECK (payment_type IN ('Cash', 'Online')),
  subtotal_paise   INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_paise >= 0),
  discount_paise   INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  total_paise      INTEGER NOT NULL DEFAULT 0 CHECK (total_paise >= 0),
  shift_id         INTEGER REFERENCES shifts (id) ON DELETE SET NULL,
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime')),
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime')),
  CHECK (discount_paise <= subtotal_paise),
  CHECK (total_paise = subtotal_paise - discount_paise)
);

CREATE INDEX IF NOT EXISTS ix_held_orders_created_at
  ON held_orders (created_at DESC);

CREATE TABLE IF NOT EXISTS held_order_items (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  held_order_id    INTEGER NOT NULL REFERENCES held_orders (id) ON DELETE CASCADE,
  item_id          INTEGER REFERENCES menu_items (id) ON DELETE SET NULL,
  variant_id       INTEGER REFERENCES menu_item_variants (id) ON DELETE SET NULL,
  item_name        TEXT    NOT NULL CHECK (length(trim(item_name)) > 0),
  variant_name     TEXT    NOT NULL DEFAULT 'Regular',
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise >= 0),
  quantity         INTEGER NOT NULL CHECK (quantity > 0),
  line_total_paise INTEGER NOT NULL CHECK (line_total_paise >= 0),
  notes            TEXT,
  position         INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  CHECK (line_total_paise = unit_price_paise * quantity)
);

CREATE INDEX IF NOT EXISTS ix_held_order_items_order
  ON held_order_items (held_order_id, position);

-- ---------------------------------------------------------------------------
-- 05/07. Checkout transactions & receipt line items (history + reports)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS transactions (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_number     INTEGER NOT NULL CHECK (receipt_number > 0),
  business_date      TEXT    NOT NULL,   -- local YYYY-MM-DD
  created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime')),
  shift_id           INTEGER REFERENCES shifts (id) ON DELETE SET NULL,
  customer_name      TEXT    NOT NULL DEFAULT 'Counter'
                             CHECK (length(trim(customer_name)) > 0),
  table_label        TEXT,
  subtotal_paise     INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  discount_percent   REAL    NOT NULL DEFAULT 0
                             CHECK (discount_percent BETWEEN 0 AND 100),
  discount_paise     INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  total_paise        INTEGER NOT NULL CHECK (total_paise >= 0),
  payment_type       TEXT    NOT NULL DEFAULT 'Cash'
                             CHECK (payment_type IN ('Cash', 'Online')),
  payment_reference  TEXT,               -- UPI/transaction reference for Online
  cashier_name       TEXT,
  printed_at         TEXT,
  print_count        INTEGER NOT NULL DEFAULT 0 CHECK (print_count >= 0),
  UNIQUE (business_date, receipt_number),
  CHECK (discount_paise <= subtotal_paise),
  CHECK (total_paise = subtotal_paise - discount_paise)
);

CREATE INDEX IF NOT EXISTS ix_transactions_business_date
  ON transactions (business_date DESC, receipt_number DESC);

CREATE INDEX IF NOT EXISTS ix_transactions_payment_type
  ON transactions (payment_type, business_date DESC);

CREATE TABLE IF NOT EXISTS transaction_items (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id   INTEGER NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
  item_id          INTEGER REFERENCES menu_items (id) ON DELETE SET NULL,
  variant_id       INTEGER REFERENCES menu_item_variants (id) ON DELETE SET NULL,
  item_name        TEXT    NOT NULL CHECK (length(trim(item_name)) > 0),
  category_name    TEXT,
  variant_name     TEXT    NOT NULL DEFAULT 'Regular',
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise >= 0),
  quantity         INTEGER NOT NULL CHECK (quantity > 0),
  line_total_paise INTEGER NOT NULL CHECK (line_total_paise >= 0),
  position         INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  CHECK (line_total_paise = unit_price_paise * quantity)
);

CREATE INDEX IF NOT EXISTS ix_transaction_items_tx
  ON transaction_items (transaction_id, position);

CREATE INDEX IF NOT EXISTS ix_transaction_items_item
  ON transaction_items (item_id);

CREATE INDEX IF NOT EXISTS ix_transaction_items_name
  ON transaction_items (item_name, variant_name);

-- ---------------------------------------------------------------------------
-- 11. Kitchen Display System (KDS)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kds_tickets (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
  receipt_number INTEGER,               -- NULL until the cart is checked out
  customer_name  TEXT    NOT NULL DEFAULT 'Counter'
                         CHECK (length(trim(customer_name)) > 0),
  table_label    TEXT,
  station_id     TEXT    NOT NULL DEFAULT 'kitchen',
  status         TEXT    NOT NULL DEFAULT 'new'
                         CHECK (status IN ('new', 'preparing', 'ready', 'served', 'cancelled')),
  notes          TEXT,
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime')),
  acknowledged_at TEXT,
  ready_at       TEXT,
  served_at      TEXT,
  reprint_count  INTEGER NOT NULL DEFAULT 0 CHECK (reprint_count >= 0),
  CHECK (status <> 'preparing' OR acknowledged_at IS NOT NULL),
  CHECK (status <> 'ready'     OR ready_at IS NOT NULL),
  CHECK (status <> 'served'    OR served_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS ix_kds_tickets_queue
  ON kds_tickets (status, station_id, created_at);

CREATE TABLE IF NOT EXISTS kds_ticket_items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id    INTEGER NOT NULL REFERENCES kds_tickets (id) ON DELETE CASCADE,
  item_name    TEXT    NOT NULL CHECK (length(trim(item_name)) > 0),
  variant_name TEXT    NOT NULL DEFAULT 'Regular',
  quantity     INTEGER NOT NULL CHECK (quantity > 0),
  notes        TEXT,
  position     INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0)
);

CREATE INDEX IF NOT EXISTS ix_kds_ticket_items_ticket
  ON kds_ticket_items (ticket_id, position);

-- ---------------------------------------------------------------------------
-- Triggers: timestamps & monotonic daily receipt numbers
-- ---------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_app_settings_updated_at
AFTER UPDATE ON app_settings
FOR EACH ROW
BEGIN
  UPDATE app_settings
     SET updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime')
   WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_menu_items_updated_at
AFTER UPDATE ON menu_items
FOR EACH ROW
BEGIN
  UPDATE menu_items
     SET updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime')
   WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_held_orders_updated_at
AFTER UPDATE ON held_orders
FOR EACH ROW
BEGIN
  UPDATE held_orders
     SET updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now', 'localtime')
   WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_transactions_receipt_counter
AFTER INSERT ON transactions
FOR EACH ROW
BEGIN
  INSERT INTO receipt_counters (business_date, last_receipt_number)
  VALUES (NEW.business_date, NEW.receipt_number)
  ON CONFLICT (business_date) DO UPDATE
     SET last_receipt_number = MAX(last_receipt_number, excluded.last_receipt_number);
END;

-- ---------------------------------------------------------------------------
-- Rupee-facing reporting views (amounts exposed in INR)
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS v_transactions_inr;
CREATE VIEW v_transactions_inr AS
SELECT
  t.id,
  t.receipt_number,
  t.business_date,
  t.created_at,
  t.customer_name,
  t.table_label,
  t.payment_type,
  t.payment_reference,
  t.cashier_name,
  t.shift_id,
  t.subtotal_paise / 100.0 AS subtotal_rupees,
  t.discount_paise / 100.0 AS discount_rupees,
  t.total_paise    / 100.0 AS total_rupees,
  COALESCE((
    SELECT SUM(ti.quantity)
      FROM transaction_items ti
     WHERE ti.transaction_id = t.id
  ), 0) AS items_sold
FROM transactions t;

DROP VIEW IF EXISTS v_daily_sales_inr;
CREATE VIEW v_daily_sales_inr AS
SELECT
  business_date,
  COUNT(*) AS bills,
  SUM(total_paise) / 100.0 AS revenue_rupees,
  SUM(CASE WHEN payment_type = 'Cash'   THEN total_paise ELSE 0 END) / 100.0 AS cash_rupees,
  SUM(CASE WHEN payment_type = 'Online' THEN total_paise ELSE 0 END) / 100.0 AS online_rupees,
  ROUND(AVG(total_paise) / 100.0, 2) AS avg_bill_rupees
FROM transactions
GROUP BY business_date;

DROP VIEW IF EXISTS v_item_sales_inr;
CREATE VIEW v_item_sales_inr AS
SELECT
  t.business_date,
  ti.item_name,
  ti.category_name,
  ti.variant_name,
  SUM(ti.quantity) AS qty_sold,
  SUM(ti.line_total_paise) / 100.0 AS revenue_rupees
FROM transaction_items ti
JOIN transactions t ON t.id = ti.transaction_id
GROUP BY t.business_date, ti.item_name, ti.category_name, ti.variant_name;

DROP VIEW IF EXISTS v_held_orders_inr;
CREATE VIEW v_held_orders_inr AS
SELECT
  h.id,
  h.customer_name,
  h.table_label,
  h.discount_percent,
  h.payment_type,
  h.created_at,
  h.subtotal_paise / 100.0 AS subtotal_rupees,
  h.discount_paise / 100.0 AS discount_rupees,
  h.total_paise    / 100.0 AS total_rupees,
  COALESCE((
    SELECT SUM(hi.quantity)
      FROM held_order_items hi
     WHERE hi.held_order_id = h.id
  ), 0) AS item_count
FROM held_orders h;

INSERT OR IGNORE INTO schema_migrations (version) VALUES (1);

COMMIT;
