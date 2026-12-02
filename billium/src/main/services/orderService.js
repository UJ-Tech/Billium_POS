/* BE-03: Order, Checkout, Hold/Recall & Shift Service
   Owner: Backend Developer — Owns orders, order_lines, held_orders, shifts */
const { ok, fail, validateCheckoutPayload } = require('../../shared/contracts');

function createOrderService(_db) {
  const heldOrders = [];
  let dailyReceiptSeq = 104;

  return {
    checkout: async (payload) => {
      const err = validateCheckoutPayload(payload);
      if (err) return fail('INVALID_ORDER', err);
      const subtotal = payload.items.reduce((s, l) => s + Number(l.unitPrice) * Number(l.quantity), 0);
      const discountPercent = Number(payload.discountPercent || 0);
      const discountAmount = (subtotal * discountPercent) / 100;
      const total = subtotal - discountAmount;
      dailyReceiptSeq += 1;
      return ok({
        id: Date.now(),
        receiptNumber: dailyReceiptSeq,
        timestamp: Date.now(),
        subtotal,
        discountPercent,
        discountAmount,
        total,
        paymentType: payload.paymentType || 'Cash',
        customerName: payload.customerName || '',
        items: payload.items
      });
    },
    hold: async (payload) => {
      const held = { id: Date.now(), ...payload, heldAt: Date.now() };
      heldOrders.push(held);
      return ok(held);
    },
    listHeld: async () => ok([...heldOrders]),
    recallHeld: async (id) => {
      const idx = heldOrders.findIndex(h => h.id === id);
      if (idx === -1) return fail('NOT_FOUND', 'Held order not found.');
      const [order] = heldOrders.splice(idx, 1);
      return ok(order);
    },
    deleteHeld: async (id) => ok({ deletedId: id }),
    getCurrentShift: async () => ok({ id: 14, status: 'open', openedAt: Date.now() }),
    openShift: async (openingCash) => ok({ id: 15, status: 'open', openingCash }),
    closeShift: async (countedCash) => ok({ id: 14, status: 'closed', countedCash })
  };
}

module.exports = { createOrderService };
