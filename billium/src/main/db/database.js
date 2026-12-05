/* BE-01: Database, Migrations & Data Integrity Engine
   Owner: Backend Developer (Data Layer)
   Target Desktop Tech: better-sqlite3 (WAL mode, foreign_keys = ON, pre-migration backups)
   Current Runtime: Persisted JSON store in userDataDir so Electron and Node server share real state without native bindings. */

const fs = require('fs');
const path = require('path');

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function createInitialState() {
  const today = todayIso();
  const now = Date.now();
  return {
    monotonicSeq: 10,
    dailyReceiptSeq: 104,
    dailyReceiptDate: today,
    menu: [
      { id: 1, displayOrder: 1, name: 'Masala Chai', category: 'Beverages', kdsStationId: 'beverages', variants: [{ name: 'Regular', price: 30 }, { name: 'Special Kulhad', price: 45 }] },
      { id: 2, displayOrder: 2, name: 'Cold Coffee', category: 'Beverages', kdsStationId: 'beverages', variants: [{ name: 'Large', price: 90 }, { name: 'Regular', price: 70 }] },
      { id: 3, displayOrder: 3, name: 'Fresh Lime Soda', category: 'Beverages', kdsStationId: 'beverages', variants: [{ name: 'Regular', price: 50 }] },
      { id: 6, displayOrder: 6, name: 'Paneer Tikka Sandwich', category: 'Sandwiches & Snacks', kdsStationId: 'grill', variants: [{ name: 'Regular', price: 130 }] },
      { id: 7, displayOrder: 7, name: 'Veg Masala Maggi', category: 'Sandwiches & Snacks', kdsStationId: 'kitchen', variants: [{ name: 'Half', price: 50 }, { name: 'Full', price: 80 }] },
      { id: 8, displayOrder: 8, name: 'Cheese Garlic Bread', category: 'Sandwiches & Snacks', kdsStationId: 'grill', variants: [{ name: 'Regular', price: 110 }] }
    ],
    heldOrders: [
      {
        id: 4001,
        label: 'Table 02 • Dine-In',
        customerName: 'Priya Sharma',
        paymentType: 'Cash',
        discountPercent: 0,
        heldAt: '09:14 AM',
        items: [
          { itemId: 1, variantIndex: 0, name: 'Masala Chai', variantName: 'Regular', unitPrice: 30, quantity: 2 },
          { itemId: 8, variantIndex: 0, name: 'Cheese Garlic Bread', variantName: 'Regular', unitPrice: 110, quantity: 1 },
          { itemId: 7, variantIndex: 1, name: 'Veg Masala Maggi', variantName: 'Full', unitPrice: 80, quantity: 1 }
        ],
        total: 250
      },
      {
        id: 4002,
        label: 'Counter Pickup',
        customerName: 'Staff Order #2',
        paymentType: 'Online',
        discountPercent: 10,
        heldAt: '09:22 AM',
        items: [
          { itemId: 2, variantIndex: 0, name: 'Cold Coffee', variantName: 'Large', unitPrice: 90, quantity: 3 },
          { itemId: 6, variantIndex: 0, name: 'Paneer Tikka Sandwich', variantName: 'Regular', unitPrice: 130, quantity: 2 }
        ],
        total: 477
      }
    ],
    transactions: [
      {
        id: 104,
        receiptNumber: 104,
        date: today,
        time: '09:28',
        timestamp: now - 120000,
        customerName: 'Table 04 — Aarav',
        paymentType: 'Online',
        discountPercent: 5,
        subtotal: 280,
        discountAmount: 14,
        total: 266,
        items: [
          { itemId: 1, variantIndex: 0, name: 'Masala Chai', variantName: 'Regular', unitPrice: 30, quantity: 2 },
          { itemId: 6, variantIndex: 0, name: 'Paneer Tikka Sandwich', variantName: 'Regular', unitPrice: 130, quantity: 1 },
          { itemId: 2, variantIndex: 0, name: 'Cold Coffee', variantName: 'Large', unitPrice: 90, quantity: 1 }
        ]
      },
      {
        id: 103,
        receiptNumber: 103,
        date: today,
        time: '09:19',
        timestamp: now - 600000,
        customerName: 'Counter',
        paymentType: 'Cash',
        discountPercent: 0,
        subtotal: 120,
        discountAmount: 0,
        total: 120,
        items: [
          { itemId: 1, variantIndex: 1, name: 'Masala Chai', variantName: 'Special Kulhad', unitPrice: 45, quantity: 2 },
          { itemId: 1, variantIndex: 0, name: 'Masala Chai', variantName: 'Regular', unitPrice: 30, quantity: 1 }
        ]
      },
      {
        id: 102,
        receiptNumber: 102,
        date: today,
        time: '09:08',
        timestamp: now - 1200000,
        customerName: 'Table 01 — Neha',
        paymentType: 'Online',
        discountPercent: 0,
        subtotal: 390,
        discountAmount: 0,
        total: 390,
        items: [
          { itemId: 6, variantIndex: 0, name: 'Paneer Tikka Sandwich', variantName: 'Regular', unitPrice: 130, quantity: 2 },
          { itemId: 8, variantIndex: 0, name: 'Cheese Garlic Bread', variantName: 'Regular', unitPrice: 110, quantity: 1 }
        ]
      },
      {
        id: 101,
        receiptNumber: 101,
        date: today,
        time: '08:51',
        timestamp: now - 2400000,
        customerName: 'Takeaway',
        paymentType: 'Cash',
        discountPercent: 0,
        subtotal: 210,
        discountAmount: 0,
        total: 210,
        items: [
          { itemId: 7, variantIndex: 1, name: 'Veg Masala Maggi', variantName: 'Full', unitPrice: 80, quantity: 2 },
          { itemId: 3, variantIndex: 0, name: 'Fresh Lime Soda', variantName: 'Regular', unitPrice: 50, quantity: 1 }
        ]
      }
    ],
    kdsTickets: [
      {
        id: 5001,
        receiptNumber: 102,
        customerName: 'Table 01 • Neha',
        stationId: 'grill',
        stationLabel: 'Grill • Dine-In • Neha',
        status: 'overdue',
        elapsed: '11:42',
        items: [
          { name: '2x Paneer Tikka Sandwich', note: 'Less spicy, extra mint chutney' },
          { name: '1x Cheese Garlic Bread' }
        ],
        createdAt: now - 702000
      },
      {
        id: 5002,
        receiptNumber: 104,
        customerName: 'Table 04 • Aarav',
        stationId: 'beverages',
        stationLabel: 'Beverages & Grill • Aarav',
        status: 'preparing',
        elapsed: '06:15',
        items: [
          { name: '2x Masala Chai (Regular)' },
          { name: '1x Cold Coffee (Large)', note: 'Less ice' },
          { name: '1x Paneer Tikka Sandwich' }
        ],
        createdAt: now - 375000
      },
      {
        id: 5003,
        receiptNumber: 105,
        customerName: 'Takeaway • Counter',
        stationId: 'kitchen',
        stationLabel: 'Main Kitchen • Counter',
        status: 'new',
        elapsed: '01:10',
        items: [
          { name: '2x Veg Masala Maggi (Full)' },
          { name: '1x Fresh Lime Soda', note: 'Sweet & salted' }
        ],
        createdAt: now - 70000
      },
      {
        id: 5004,
        receiptNumber: 103,
        customerName: 'Counter',
        stationId: 'beverages',
        stationLabel: 'Beverages',
        status: 'ready',
        elapsed: '04:05',
        items: [
          { name: '2x Masala Chai (Kulhad)' }
        ],
        createdAt: now - 245000
      }
    ],
    currentShift: { id: 14, status: 'open', openingCash: 2000, openedAt: now - 3600000 },
    settings: {
      shopName: 'Sunrise Cafe',
      shopContact: '+91 98765 43210',
      shopAddress: '14 MG Road, Indiranagar',
      gstNumber: '29ABCDE1234F1Z5',
      storageDir: 'D:\\BilliumExports',
      printerName: 'EPSON TM-T82III Receipt (80mm)',
      paperWidth: '80mm',
      silentPrint: true,
      dailyDiscount: 5,
      dailyDiscountDate: today
    },
    license: {
      mode: 'demo',
      plan: 'trial',
      daysRemaining: 5,
      trialStartAt: now,
      trialExpiresAt: now + 5 * 24 * 60 * 60 * 1000,
      licenseeName: 'Billium Demo'
    },
    currentSession: null,
    users: [
      {
        id: 1,
        name: 'Sunrise Cashier',
        email: 'cashier@sunrisecafe.in',
        role: 'cashier',
        password: '1234',
        createdAt: now,
        trialStartAt: now,
        trialExpiresAt: now + 5 * 24 * 60 * 60 * 1000,
        subscriptionStatus: 'trial'
      }
    ]
  };
}

class DatabaseManager {
  constructor(userDataDir) {
    this.userDataDir = userDataDir || path.join(__dirname, '../../../data');
    this.dbPath = path.join(this.userDataDir, 'billium.db');
    this.storePath = path.join(this.userDataDir, 'billium-store.json');
    this.state = null;
  }

  init() {
    fs.mkdirSync(this.userDataDir, { recursive: true });
    if (fs.existsSync(this.storePath)) {
      try {
        const raw = fs.readFileSync(this.storePath, 'utf8');
        const parsed = JSON.parse(raw);
        this.state = { ...createInitialState(), ...parsed };
      } catch (_) {
        this.state = createInitialState();
        this.save();
      }
    } else {
      this.state = createInitialState();
      this.save();
    }
    return { dbPath: this.dbPath, storePath: this.storePath, mode: 'json-store' };
  }

  getState() {
    if (!this.state) this.init();
    return this.state;
  }

  save() {
    if (!this.state) return;
    fs.mkdirSync(this.userDataDir, { recursive: true });
    fs.writeFileSync(this.storePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  nextSequence() {
    const state = this.getState();
    state.monotonicSeq += 1;
    this.save();
    return state.monotonicSeq;
  }

  withTransaction(workFn) {
    const state = this.getState();
    const result = workFn(state);
    this.save();
    return result;
  }
}

module.exports = { DatabaseManager };
