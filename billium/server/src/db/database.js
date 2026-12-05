/* SQLite connection for the Billium POS store.
   Opens (or creates) the database, applies `schema.sql`, enables WAL and
   foreign keys, and seeds the demo cafe menu on a fresh database. */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

const DEMO_MENU = [
  {
    displayOrder: 1,
    name: 'Masala Chai',
    category: 'Beverages',
    station: 'beverages',
    variants: [
      ['Regular', 30],
      ['Special Kulhad', 45]
    ]
  },
  {
    displayOrder: 2,
    name: 'Cold Coffee',
    category: 'Beverages',
    station: 'beverages',
    variants: [
      ['Regular', 60],
      ['Large', 90]
    ]
  },
  {
    displayOrder: 3,
    name: 'Paneer Tikka Sandwich',
    category: 'Sandwiches',
    station: 'grill',
    variants: [['Regular', 130]]
  },
  {
    displayOrder: 4,
    name: 'Veg Masala Maggi',
    category: 'Snacks',
    station: 'kitchen',
    variants: [['Regular', 70]]
  },
  {
    displayOrder: 5,
    name: 'Grill Sandwich',
    category: 'Sandwiches',
    station: 'grill',
    variants: [['Regular', 90]]
  },
  {
    displayOrder: 6,
    name: 'Filter Coffee',
    category: 'Beverages',
    station: 'beverages',
    variants: [['Regular', 25]]
  }
];

function seedDemoMenu(db) {
  const count = db.prepare('SELECT COUNT(*) AS n FROM menu_items').get().n;
  if (count > 0) return;

  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

  const seed = db.transaction(() => {
    const categoryIds = new Map();
    const insertCategory = db.prepare(
      'INSERT INTO menu_categories (name, display_order, created_at) VALUES (?, ?, ?)'
    );
    const insertItem = db.prepare(
      `INSERT INTO menu_items
         (display_order, name, category_id, kds_station, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const insertVariant = db.prepare(
      `INSERT INTO menu_item_variants (item_id, variant_index, name, price_paise)
       VALUES (?, ?, ?, ?)`
    );

    DEMO_MENU.forEach((entry) => {
      let categoryId = categoryIds.get(entry.category);
      if (!categoryId) {
        categoryId = Number(
          insertCategory.run(entry.category, categoryIds.size + 1, stamp).lastInsertRowid
        );
        categoryIds.set(entry.category, categoryId);
      }

      const itemId = Number(
        insertItem.run(entry.displayOrder, entry.name, categoryId, entry.station, stamp, stamp)
          .lastInsertRowid
      );

      entry.variants.forEach(([variantName, priceRupees], index) => {
        insertVariant.run(itemId, index, variantName, Math.round(priceRupees * 100));
      });
    });

    db.prepare(
      `UPDATE app_settings
          SET shop_contact = COALESCE(NULLIF(shop_contact, ''), '+91 98765 43210'),
              gstin = COALESCE(NULLIF(gstin, ''), '29ABCDE1234F1Z5'),
              shop_address = COALESCE(NULLIF(shop_address, ''), '14 MG Road, Indiranagar'),
              updated_at = ?
        WHERE id = 1`
    ).run(stamp);
  });

  seed();
}

function openDatabase({ filePath, seed = true } = {}) {
  if (!filePath) throw new Error('openDatabase requires a filePath');

  if (filePath !== ':memory:') {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }

  const db = new Database(filePath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');

  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));

  if (seed) seedDemoMenu(db);

  return db;
}

module.exports = { openDatabase, seedDemoMenu, DEMO_MENU };
