/* BE-04: Transaction History & Analytics Query Service
   Owner: Backend Developer — Owns paginated history SQL & KPI aggregations */
const { ok } = require('../../shared/contracts');

function createAnalyticsService(_db) {
  return {
    queryTransactions: async ({ page = 1, pageSize = 20 } = {}) =>
      ok({ items: [], page, pageSize, total: 0, totalPages: 1 }),
    getTransactionById: async (id) => ok({ id }),
    deleteTransaction: async (id) => ok({ deletedId: id }),
    getDashboard: async (dateStr) =>
      ok({
        date: dateStr || new Date().toISOString().slice(0, 10),
        todayRevenue: 18460,
        todayBills: 104,
        yesterdayRevenue: 16160,
        yesterdayBills: 91,
        topSellers: [
          { name: 'Masala Chai', qty: 78 },
          { name: 'Cold Coffee', qty: 46 },
          { name: 'Paneer Tikka Sandwich', qty: 34 }
        ]
      }),
    getSalesReport: async (period) =>
      ok({ period, totalRevenue: 18460, totalItemsSold: 248, items: [] })
  };
}

module.exports = { createAnalyticsService };
