import { renderComponentSlot } from '../components/index.js';

export const title = '05 Receipt Preview & Thermal Print (FE-05)';
export function render() {
  return [
    renderComponentSlot('ThermalReceiptPreview', '58mm / 80mm receipt template with shop identity, GSTIN, Receipt #, items, discount, total, and footer.', [
      { label: 'Print Receipt (F9)', action: 'receipt-print' },
      { label: 'Kick Cash Drawer', action: 'drawer-pulse' },
      { label: 'Back to POS', route: 'pos' }
    ])
  ].join('');
}
