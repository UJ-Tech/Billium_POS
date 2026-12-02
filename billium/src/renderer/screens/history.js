import { renderComponentSlot } from '../components/index.js';

export const title = '07 Transaction History (FE-07)';
export function render() {
  return [
    renderComponentSlot('HistoryFilterBar', 'Date picker, Receipt # search, Payment filter (All/Cash/Online), and PDF/Excel export.', [
      { label: 'Export Filtered PDF', action: 'history-export-pdf' },
      { label: 'Export Excel (.xlsx)', action: 'history-export-xlsx' }
    ]),
    renderComponentSlot('PaginatedReceiptsTable', '20 rows per page from SQLite query with accurate total pages and View/Delete actions.', [
      { label: 'View Receipt', route: 'receipt' },
      { label: 'Delete Receipt', action: 'history-delete' }
    ])
  ].join('');
}
