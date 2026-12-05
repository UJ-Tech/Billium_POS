/* BE-02: Menu & Catalog Service
   Owner: Backend Developer — Owns menu_items & menu_variants tables */
const { ok, fail, validateMenuItemPayload } = require('../../shared/contracts');

function createMenuService(db) {
  return {
    list: async () => {
      const { menu } = db.getState();
      return ok([...menu].sort((a, b) => a.displayOrder - b.displayOrder));
    },
    save: async (item) => {
      const payload = {
        ...item,
        displayOrder: Number(item.displayOrder),
        variants: (item.variants || []).map(v => ({
          name: String(v.name || '').trim() || 'Regular',
          price: Number(v.price)
        }))
      };
      const err = validateMenuItemPayload(payload);
      if (err) return fail('VALIDATION_ERROR', err);

      return db.withTransaction((state) => {
        const dup = state.menu.find(m => m.displayOrder === payload.displayOrder && m.id !== payload.id);
        if (dup) return fail('DUPLICATE_INDEX', `Item index #${payload.displayOrder} is already in use.`);

        if (payload.id) {
          const idx = state.menu.findIndex(m => m.id === payload.id);
          if (idx !== -1) {
            state.menu[idx] = { ...state.menu[idx], ...payload };
            return ok(state.menu[idx]);
          }
        }
        const saved = { ...payload, id: payload.id || Date.now() };
        state.menu.push(saved);
        return ok(saved);
      });
    },
    delete: async (id) => {
      const numId = Number(id);
      return db.withTransaction((state) => {
        state.menu = state.menu.filter(m => m.id !== numId);
        return ok({ deletedId: numId });
      });
    },
    normalize: async () => ok({ normalized: 0 })
  };
}

module.exports = { createMenuService };
