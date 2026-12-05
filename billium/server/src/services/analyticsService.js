/* Dashboard KPIs and sales reports, computed from checkout transactions. */
const { fromPaise, localDateString, addDays } = require('../utils/money');

function dateOrToday(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : localDateString();
}

function dayTotals(db, date) {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS bills,
              COALESCE(SUM(total_paise), 0) AS revenue,
              COALESCE(SUM(CASE WHEN payment_type = 'Cash' THEN total_paise ELSE 0 END), 0) AS cash,
              COALESCE(SUM(CASE WHEN payment_type = 'Online' THEN total_paise ELSE 0 END), 0) AS online
         FROM transactions
        WHERE business_date = ?`
    )
    .get(date);
  return {
    bills: row.bills,
    revenuePaise: row.revenue,
    cashPaise: row.cash,
    onlinePaise: row.online
  };
}

function dashboard(db, requestedDate) {
  const date = dateOrToday(requestedDate);
  const today = dayTotals(db, date);
  const yesterday = dayTotals(db, addDays(date, -1));

  const topSellers = db
    .prepare(
      `SELECT ti.item_name AS name, ti.variant_name AS variantName,
              SUM(ti.quantity) AS qty, SUM(ti.line_total_paise) AS revenue_paise
         FROM transaction_items ti
         JOIN transactions t ON t.id = ti.transaction_id
        WHERE t.business_date = ?
        GROUP BY ti.item_name, ti.variant_name
        ORDER BY qty DESC, revenue_paise DESC
        LIMIT 5`
    )
    .all(date)
    .map((row) => ({
      name: row.name,
      variantName: row.variantName,
      qty: row.qty,
      revenue: fromPaise(row.revenue_paise)
    }));

  const activeKdsCount = db
    .prepare(
      "SELECT COUNT(*) AS n FROM kds_tickets WHERE status IN ('new', 'preparing', 'ready')"
    )
    .get().n;
  const heldCount = db.prepare('SELECT COUNT(*) AS n FROM held_orders').get().n;

  return {
    date,
    todayRevenue: fromPaise(today.revenuePaise),
    todayBills: today.bills,
    cashRevenue: fromPaise(today.cashPaise),
    onlineRevenue: fromPaise(today.onlinePaise),
    avgBill: today.bills ? fromPaise(Math.round(today.revenuePaise / today.bills)) : 0,
    activeKdsCount,
    heldCount,
    topSellers,
    yesterdayRevenue: fromPaise(yesterday.revenuePaise),
    yesterdayBills: yesterday.bills
  };
}

function reportRange(period) {
  const value = String(period || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { from: value, to: value, period: value };
  }
  if (/^\d{4}-\d{2}$/.test(value)) {
    const [year, month] = value.split('-').map(Number);
    const lastDay = new Date(year, month, 0).getDate();
    return { from: `${value}-01`, to: `${value}-${String(lastDay).padStart(2, '0')}`, period: value };
  }
  const today = localDateString();
  const month = today.slice(0, 7);
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, '0')}`,
    period: month
  };
}

function salesReport(db, period) {
  const range = reportRange(period);

  const totals = db
    .prepare(
      `SELECT COUNT(*) AS bills, COALESCE(SUM(total_paise), 0) AS revenue
         FROM transactions
        WHERE business_date BETWEEN ? AND ?`
    )
    .get(range.from, range.to);

  const itemsSold = db
    .prepare(
      `SELECT COALESCE(SUM(ti.quantity), 0) AS qty
         FROM transaction_items ti
         JOIN transactions t ON t.id = ti.transaction_id
        WHERE t.business_date BETWEEN ? AND ?`
    )
    .get(range.from, range.to).qty;

  const items = db
    .prepare(
      `SELECT ti.item_name AS name, ti.variant_name AS variantName,
              SUM(ti.quantity) AS qty, SUM(ti.line_total_paise) AS revenue_paise
         FROM transaction_items ti
         JOIN transactions t ON t.id = ti.transaction_id
        WHERE t.business_date BETWEEN ? AND ?
        GROUP BY ti.item_name, ti.variant_name
        ORDER BY qty DESC, revenue_paise DESC`
    )
    .all(range.from, range.to)
    .map((row) => ({
      label:
        row.variantName && row.variantName !== 'Regular'
          ? `${row.name} (${row.variantName})`
          : row.name,
      name: row.name,
      variantName: row.variantName,
      qty: row.qty,
      revenue: fromPaise(row.revenue_paise)
    }));

  return {
    period: range.period,
    from: range.from,
    to: range.to,
    bills: totals.bills,
    totalRevenue: fromPaise(totals.revenue),
    totalItemsSold: itemsSold,
    items
  };
}

function createAnalyticsService(db) {
  return {
    dashboard: (date) => dashboard(db, date),
    salesReport: (period) => salesReport(db, period)
  };
}

module.exports = { createAnalyticsService, salesReport };
