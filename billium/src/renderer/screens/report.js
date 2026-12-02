import { renderComponentSlot } from '../components/index.js';

export const title = '08 Sales Report & Export (FE-09)';
export function render() {
  return [
    renderComponentSlot('ReportPeriodSelector', 'Switch between Monthly (YYYY-MM) dropdown and Daily (YYYY-MM-DD) date picker.', [
      { label: 'Export Report PDF', action: 'report-export-pdf' },
      { label: 'Export CSV', action: 'report-export-csv' }
    ]),
    renderComponentSlot('ItemBreakdownTable', 'Total Revenue, Total Items Sold, and sorted Item-wise Quantity & Value breakdown.', [
      { label: 'Refresh Breakdown', action: 'report-refresh' }
    ])
  ].join('');
}
