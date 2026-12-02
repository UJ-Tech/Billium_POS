import { renderComponentSlot } from '../components/index.js';

export const title = '04 Held Orders Queue (FE-04)';
export function render() {
  return [
    renderComponentSlot('HeldOrdersList', 'Lists parked orders persisted in SQLite held_orders with timestamp, customer/table, items, and total.', [
      { label: 'Recall Order to POS', route: 'pos' },
      { label: 'Discard Held Order', action: 'held-discard' }
    ])
  ].join('');
}
