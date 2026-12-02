import { renderComponentSlot } from '../components/index.js';

export const title = '03 POS Order Entry Workspace (FE-03)';
export function render() {
  return [
    renderComponentSlot('MenuSearchAndIndexLookup', '150ms debounced search + numeric #displayOrder lookup on Enter + Up/Down/Enter keyboard nav.', [
      { label: 'Search / Jump #1', action: 'pos-search' }
    ]),
    renderComponentSlot('CategoryMenuGrid', 'Collapsible category groups with variant selector, -/+ stepper, and Add button.', [
      { label: 'Add Item to Cart', action: 'pos-add-item' }
    ]),
    renderComponentSlot('PinnedCurrentOrderPanel', 'Cart lines keyed by itemId:variantIndex, Customer/Table, Daily Discount %, Payment Type, Subtotal/Total.', [
      { label: 'Hold Order', action: 'pos-hold' },
      { label: 'View Held (2)', route: 'held-orders' },
      { label: 'Send to Kitchen (KDS)', action: 'pos-send-kds' },
      { label: 'Checkout & Print', route: 'receipt' }
    ])
  ].join('');
}
