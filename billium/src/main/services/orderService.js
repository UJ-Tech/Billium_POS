/* BE-03: Order, Checkout, Hold/Recall & Shift Service
   Owner: Backend Developer — Owns orders, order_lines, held_orders, shifts */
const { ok, fail, validateCheckoutPayload } = require('../../shared/contracts');

function formatTimeHHMM(date) {
  return date.toTimeString().slice(0, 5);
}

function createOrderService(db) {
  return {
    checkout: async (payload) => {
      const err = validateCheckoutPayload(payload);
      if (err) return fail('INVALID_ORDER', err);

      return db.withTransaction((state) => {
        const now = new Date();
        const today = now.toISOString().slice(0, 10);
        if (state.dailyReceiptDate !== today) {
          state.dailyReceiptDate = today;
          state.dailyReceiptSeq = 0;
        }
        state.dailyReceiptSeq += 1;

        const subtotal = payload.items.reduce((s, l) => s + Number(l.unitPrice) * Number(l.quantity), 0);
        const discountPercent = Number(payload.discountPercent || 0);
        const discountAmount = (subtotal * discountPercent) / 100;
        const total = subtotal - discountAmount;

        const tx = {
          id: state.dailyReceiptSeq,
          receiptNumber: state.dailyReceiptSeq,
          date: today,
          time: formatTimeHHMM(now),
          timestamp: now.getTime(),
          subtotal,
          discountPercent,
          discountAmount,
          total,
          paymentType: payload.paymentType || 'Cash',
          customerName: payload.customerName || 'Counter',
          items: payload.items
        };
        state.transactions.unshift(tx);
        return ok(tx);
      });
    },
    hold: async (payload) => {
      if (!payload || !Array.isArray(payload.items) || payload.items.length === 0) {
        return fail('INVALID_ORDER', 'Cannot hold an empty cart.');
      }
      return db.withTransaction((state) => {
        const subtotal = payload.items.reduce((s, l) => s + Number(l.unitPrice) * Number(l.quantity), 0);
        const discountPercent = Number(payload.discountPercent || 0);
        const total = subtotal - (subtotal * discountPercent) / 100;
        const now = new Date();
        const held = {
          id: Date.now(),
          label: payload.label || 'Counter Pickup',
          customerName: payload.customerName || 'Walk-in',
          paymentType: payload.paymentType || 'Cash',
          discountPercent,
          heldAt: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          items: payload.items,
          total
        };
        state.heldOrders.unshift(held);
        return ok(held);
      });
    },
    listHeld: async () => ok([...db.getState().heldOrders]),
    recallHeld: async (id) => {
      const numId = Number(id);
      return db.withTransaction((state) => {
        const idx = state.heldOrders.findIndex(h => h.id === numId);
        if (idx === -1) return fail('NOT_FOUND', 'Held order not found.');
        const [order] = state.heldOrders.splice(idx, 1);
        return ok(order);
      });
    },
    deleteHeld: async (id) => {
      const numId = Number(id);
      return db.withTransaction((state) => {
        state.heldOrders = state.heldOrders.filter(h => h.id !== numId);
        return ok({ deletedId: numId });
      });
    },
    getCurrentShift: async () => ok(db.getState().currentShift),
    openShift: async (openingCash) => {
      return db.withTransaction((state) => {
        state.currentShift = { id: (state.currentShift?.id || 14) + 1, status: 'open', openingCash: Number(openingCash || 0), openedAt: Date.now() };
        return ok(state.currentShift);
      });
    },
    closeShift: async (countedCash) => {
      return db.withTransaction((state) => {
        state.currentShift = { ...state.currentShift, status: 'closed', countedCash: Number(countedCash || 0), closedAt: Date.now() };
        return ok(state.currentShift);
      });
    }
  };
}

module.exports = { createOrderService };
