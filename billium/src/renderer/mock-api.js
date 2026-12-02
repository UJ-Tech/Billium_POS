/* Standalone Mock IPC Layer for Frontend Developers
   Allows any FE-01..FE-11 module to be developed and tested in a plain browser
   without running Electron Main or SQLite. */

(function () {
  if (window.billiumAPI) return;

  const ok = (data = null) => Promise.resolve({ ok: true, data, error: null });
  const kdsListeners = new Set();

  window.billiumAPI = {
    menu: {
      list: () => ok([
        { id: 1, displayOrder: 1, name: 'Masala Chai', category: 'Beverages', variants: [{ name: 'Regular', price: 30 }] },
        { id: 2, displayOrder: 2, name: 'Cold Coffee', category: 'Beverages', variants: [{ name: 'Large', price: 90 }] }
      ]),
      save: (item) => ok({ ...item, id: item.id || Date.now() }),
      delete: (id) => ok({ deletedId: id }),
      normalize: () => ok({ normalized: 0 })
    },
    order: {
      checkout: (payload) => ok({ id: Date.now(), receiptNumber: 105, ...payload, total: 266 }),
      hold: (payload) => ok({ id: Date.now(), ...payload }),
      listHeld: () => ok([]),
      recallHeld: (id) => ok({ id, items: [] }),
      deleteHeld: (id) => ok({ deletedId: id }),
      getCurrentShift: () => ok({ id: 14, status: 'open' }),
      openShift: () => ok({ id: 15, status: 'open' }),
      closeShift: () => ok({ id: 14, status: 'closed' })
    },
    transactions: {
      query: () => ok({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 1 }),
      getById: (id) => ok({ id }),
      delete: (id) => ok({ deletedId: id })
    },
    analytics: {
      dashboard: () => ok({ todayRevenue: 18460, todayBills: 104, yesterdayRevenue: 16160, yesterdayBills: 91, topSellers: [] }),
      salesReport: (period) => ok({ period, totalRevenue: 18460, totalItemsSold: 248, items: [] })
    },
    export: {
      transactions: () => ok({ filePath: 'D:\\BilliumExports\\transactions_mock.pdf' }),
      salesReport: () => ok({ filePath: 'D:\\BilliumExports\\report_mock.pdf' }),
      pickDirectory: () => ok('D:\\BilliumExports')
    },
    printer: {
      list: () => ok([{ name: 'Mock Thermal Printer 80mm', isDefault: true }]),
      printReceipt: () => ok({ printed: true }),
      testPrint: () => ok({ printed: true }),
      openCashDrawer: () => ok({ pulsed: true })
    },
    backup: {
      create: () => ok({ filePath: 'D:\\BilliumBackups\\mock.db' }),
      restore: () => ok({ restoredFrom: 'mock.db' })
    },
    license: {
      getStatus: () => ok({ mode: 'demo', machineFingerprint: 'MOCK-WIN32-X64' }),
      switchDemo: () => ok({ mode: 'demo' }),
      generateDeviceRequest: () => ok({ fingerprint: 'MOCK-WIN32-X64' }),
      activateFile: () => ok({ mode: 'licensed' }),
      onChanged: () => () => {}
    },
    settings: {
      get: () => ok({ shopName: 'Sunrise Cafe (Mock)', storageDir: 'D:\\BilliumExports', paperWidth: '80mm' }),
      save: (s) => ok(s)
    },
    kds: {
      openWindow: () => ok({ opened: true }),
      closeWindow: () => ok({ closed: true }),
      sendOrder: (o) => {
        const ticket = { id: Date.now(), status: 'new', ...o };
        kdsListeners.forEach(cb => cb({ type: 'created', ticket }));
        return ok(ticket);
      },
      listTickets: () => ok([]),
      updateStatus: (id, status) => ok({ id, status }),
      reprintTicket: (id) => ok({ reprinted: id }),
      onTicketUpdated: (cb) => { kdsListeners.add(cb); return () => kdsListeners.delete(cb); }
    },
    diagnostics: {
      getVersion: () => ok({ version: '1.0.0-mock' }),
      exportSupportBundle: () => ok({ exported: true })
    }
  };
})();
