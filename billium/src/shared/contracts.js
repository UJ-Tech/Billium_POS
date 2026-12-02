/* Shared DTO response helpers and IPC payload validators.
   Used by Main-process IPC handlers (and testable standalone in Node.js). */

function ok(data = null) {
  return { ok: true, data, error: null };
}

function fail(code, message) {
  return { ok: false, data: null, error: { code, message } };
}

function validateMenuItemPayload(item) {
  if (!item || typeof item !== 'object') return 'Invalid menu item payload.';
  if (!String(item.name || '').trim()) return 'Item name is required.';
  if (!Number.isInteger(item.displayOrder) || item.displayOrder < 1) {
    return 'Item index (#) must be a positive integer.';
  }
  if (!Array.isArray(item.variants) || item.variants.length === 0) {
    return 'At least one pricing variant is required.';
  }
  for (const v of item.variants) {
    if (typeof v.price !== 'number' || Number.isNaN(v.price) || v.price <= 0) {
      return 'Every variant price must be greater than 0.';
    }
  }
  return null;
}

function validateCheckoutPayload(order) {
  if (!order || typeof order !== 'object') return 'Invalid checkout payload.';
  if (!Array.isArray(order.items) || order.items.length === 0) {
    return 'Cart cannot be empty.';
  }
  const discount = Number(order.discountPercent || 0);
  if (Number.isNaN(discount) || discount < 0 || discount > 100) {
    return 'Discount must be between 0% and 100%.';
  }
  return null;
}

module.exports = {
  ok,
  fail,
  validateMenuItemPayload,
  validateCheckoutPayload
};
