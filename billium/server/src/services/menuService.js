/* Menu catalog: categories, items with a unique display index (#), variants,
   and KDS station mapping. */
const { AppError } = require('../utils/errors');
const { toPaise, fromPaise } = require('../utils/money');

function variantDto(row) {
  return {
    id: row.id,
    index: row.variant_index,
    variantIndex: row.variant_index,
    name: row.name,
    price: fromPaise(row.price_paise)
  };
}

function listMenu(db) {
  const items = db
    .prepare(
      `SELECT mi.id, mi.display_order, mi.name, mi.kds_station, mi.is_active,
              mc.name AS category
         FROM menu_items mi
         JOIN menu_categories mc ON mc.id = mi.category_id
        ORDER BY mc.display_order, mi.display_order, mi.id`
    )
    .all();

  const variants = db
    .prepare(
      `SELECT id, item_id, variant_index, name, price_paise
         FROM menu_item_variants
        ORDER BY item_id, variant_index`
    )
    .all();

  const byItem = new Map();
  variants.forEach((row) => {
    const list = byItem.get(row.item_id) || [];
    list.push(variantDto(row));
    byItem.set(row.item_id, list);
  });

  return items.map((row) => ({
    id: row.id,
    displayOrder: row.display_order,
    name: row.name,
    category: row.category,
    kdsStationId: row.kds_station,
    isActive: Boolean(row.is_active),
    variants: byItem.get(row.id) || []
  }));
}

function getMenuItem(db, id) {
  return listMenu(db).find((item) => Number(item.id) === Number(id)) || null;
}

function resolveCategoryId(db, categoryName) {
  const existing = db
    .prepare('SELECT id FROM menu_categories WHERE name = ?')
    .get(categoryName);
  if (existing) return existing.id;

  const max = db.prepare('SELECT COALESCE(MAX(display_order), 0) AS n FROM menu_categories').get().n;
  return Number(
    db
      .prepare('INSERT INTO menu_categories (name, display_order) VALUES (?, ?)')
      .run(categoryName, max + 1).lastInsertRowid
  );
}

function saveMenuItem(db, payload = {}) {
  const name = String(payload.name || '').trim();
  if (!name) throw new AppError('VALIDATION_ERROR', 'Item name is required.', 400);
  if (name.length > 120) throw new AppError('VALIDATION_ERROR', 'Item name is too long.', 400);

  const displayOrder = Number.parseInt(payload.displayOrder, 10);
  if (!Number.isInteger(displayOrder) || displayOrder < 1) {
    throw new AppError('VALIDATION_ERROR', 'Item index (#) must be a positive integer.', 400);
  }

  const categoryName = String(payload.category || '').trim() || 'General';
  const kdsStation = String(payload.kdsStationId || payload.kdsStation || 'kitchen')
    .trim()
    .toLowerCase();

  const variants = Array.isArray(payload.variants) ? payload.variants : [];
  if (variants.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'At least one price variant is required.', 400);
  }

  const normalizedVariants = variants.map((variant) => {
    const variantName = String((variant && variant.name) || '').trim() || 'Regular';
    const pricePaise = toPaise(variant && variant.price);
    if (!Number.isInteger(pricePaise) || pricePaise <= 0) {
      throw new AppError('VALIDATION_ERROR', 'Every variant price must be greater than 0.', 400);
    }
    return { name: variantName, pricePaise };
  });

  const seen = new Set();
  normalizedVariants.forEach((variant) => {
    const key = variant.name.toLowerCase();
    if (seen.has(key)) {
      throw new AppError('DUPLICATE_VARIANT', `Variant "${variant.name}" is duplicated.`, 409);
    }
    seen.add(key);
  });

  const requestedId =
    payload.id === null || payload.id === undefined || payload.id === ''
      ? null
      : Number(payload.id);
  if (requestedId !== null && !Number.isInteger(requestedId)) {
    throw new AppError('VALIDATION_ERROR', 'Invalid menu item id.', 400);
  }

  const write = db.transaction(() => {
    const categoryId = resolveCategoryId(db, categoryName);

    const duplicate = db
      .prepare('SELECT id, name FROM menu_items WHERE display_order = ? AND id <> ?')
      .get(displayOrder, requestedId === null ? -1 : requestedId);
    if (duplicate) {
      throw new AppError(
        'DUPLICATE_INDEX',
        `Item index #${displayOrder} is already in use by ${duplicate.name}.`,
        409
      );
    }

    let itemId = requestedId;
    if (itemId !== null) {
      const existing = db.prepare('SELECT id FROM menu_items WHERE id = ?').get(itemId);
      if (!existing) throw new AppError('NOT_FOUND', 'Menu item not found.', 404);

      db.prepare(
        `UPDATE menu_items
            SET display_order = ?, name = ?, category_id = ?, kds_station = ?
          WHERE id = ?`
      ).run(displayOrder, name, categoryId, kdsStation, itemId);

      // Variants are replaced wholesale; historical rows keep their snapshots.
      db.prepare('DELETE FROM menu_item_variants WHERE item_id = ?').run(itemId);
    } else {
      itemId = Number(
        db
          .prepare(
            `INSERT INTO menu_items (display_order, name, category_id, kds_station)
             VALUES (?, ?, ?, ?)`
          )
          .run(displayOrder, name, categoryId, kdsStation).lastInsertRowid
      );
    }

    const insertVariant = db.prepare(
      `INSERT INTO menu_item_variants (item_id, variant_index, name, price_paise)
       VALUES (?, ?, ?, ?)`
    );
    normalizedVariants.forEach((variant, index) => {
      insertVariant.run(itemId, index, variant.name, variant.pricePaise);
    });

    return itemId;
  });

  return getMenuItem(db, write());
}

function deleteMenuItem(db, id) {
  const itemId = Number(id);
  if (!Number.isInteger(itemId) || itemId < 1) {
    throw new AppError('VALIDATION_ERROR', 'Invalid menu item id.', 400);
  }
  const existing = db.prepare('SELECT id FROM menu_items WHERE id = ?').get(itemId);
  if (!existing) throw new AppError('NOT_FOUND', 'Menu item not found.', 404);

  db.prepare('DELETE FROM menu_items WHERE id = ?').run(itemId);
  return { deleted: true, id: itemId };
}

function normalizeMenu(db) {
  const renumber = db.transaction(() => {
    // Offset first so the UNIQUE(display_order) constraint never collides.
    db.prepare('UPDATE menu_items SET display_order = display_order + 1000000').run();
    const rows = db
      .prepare(
        `SELECT mi.id
           FROM menu_items mi
           JOIN menu_categories mc ON mc.id = mi.category_id
          ORDER BY mc.display_order, mi.display_order, mi.id`
      )
      .all();
    const update = db.prepare('UPDATE menu_items SET display_order = ? WHERE id = ?');
    rows.forEach((row, index) => update.run(index + 1, row.id));
  });
  renumber();
  return listMenu(db);
}

function createMenuService(db) {
  return {
    list: () => listMenu(db),
    save: (payload) => saveMenuItem(db, payload),
    remove: (id) => deleteMenuItem(db, id),
    normalize: () => normalizeMenu(db)
  };
}

module.exports = { createMenuService, listMenu, getMenuItem };
