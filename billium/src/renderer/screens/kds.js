import { renderComponentSlot } from '../components/index.js';

export const title = '11 Kitchen Display System — KDS (FE-11)';
export function render() {
  return [
    renderComponentSlot('KdsStationFilterBar', 'Station tabs (All, Beverages, Grill, Main Kitchen) and live IPC sync status.', [
      { label: 'Filter Station', action: 'kds-filter' }
    ]),
    renderComponentSlot('KitchenTicketBoard', 'Live ticket cards with elapsed timers, urgency badges, notes, and lifecycle actions.', [
      { label: 'Acknowledge & Start', action: 'kds-ack' },
      { label: 'Mark Ready', action: 'kds-ready' },
      { label: 'Mark Served', action: 'kds-served' }
    ])
  ].join('');
}
