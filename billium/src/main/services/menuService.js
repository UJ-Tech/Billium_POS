/* BE-02: Menu & Catalog Service
   Owner: Backend Developer — Owns menu_items & menu_variants tables */
const { ok, fail, validateMenuItemPayload } = require('../../shared/contracts');

function createMenuService(_db) {
  const sampleMenu = [
    { id: 1, displayOrder: 1, name: 'Masala Chai', category: 'Beverages', kdsStationId: 'beverages', variants: [{ name: 'Regular', price: 30 }, { name: 'Special Kulhad', price: 45 }] },
    { id: 2, displayOrder: 2, name: 'Cold Coffee', category: 'Beverages', kdsStationId: 'beverages', variants: [{ name: 'Regular', price: 70 }, { name: 'Large', price: 90 }] },
    { id: 6, displayOrder: 6, name: 'Paneer Tikka Sandwich', category: 'Sandwiches & Snacks', kdsStationId: 'grill', variants: [{ name: 'Regular', price: 130 }] },
    { id: 7, displayOrder: 7, name: 'Veg Masala Maggi', category: 'Sandwiches & Snacks', kdsStationId: 'kitchen', variants: [{ name: 'Half', price: 50 }, { name: 'Full', price: 80 }] }
  ];

  return {
    list: async () => ok([...sampleMenu].sort((a, b) => a.displayOrder - b.displayOrder)),
    save: async (item) => {
      const err = validateMenuItemPayload(item);
      if (err) return fail('VALIDATION_ERROR', err);
      const dup = sampleMenu.find(m => m.displayOrder === item.displayOrder && m.id !== item.id);
      if (dup) return fail('DUPLICATE_INDEX', `Item index #${item.displayOrder} is already in use.`);
      return ok({ ...item, id: item.id || Date.now() });
    },
    delete: async (id) => ok({ deletedId: id }),
    normalize: async () => ok({ normalized: 0 })
  };
}

module.exports = { createMenuService };
