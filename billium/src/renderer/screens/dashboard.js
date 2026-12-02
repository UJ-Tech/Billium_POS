import { renderComponentSlot } from '../components/index.js';

export const title = '02 Dashboard Overview (FE-08)';
export function render() {
  return [
    renderComponentSlot('TodayKpiStrip', 'Today Revenue (₹), Today Bills count, Payment Split, Active KDS/Held count.', [
      { label: 'Refresh Dashboard', action: 'dashboard-refresh' },
      { label: 'Open POS Billing', route: 'pos' }
    ]),
    renderComponentSlot('TopSellersList', 'Top 3–5 menu items ranked by quantity sold today.', [
      { label: 'Open Full Report', route: 'report' }
    ]),
    renderComponentSlot('YesterdayAndDatewiseLookup', 'Yesterday Revenue/Bills plus date picker for any historical day.', [
      { label: 'Lookup Selected Date', action: 'dashboard-datewise' }
    ])
  ].join('');
}
