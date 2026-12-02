import { renderComponentSlot } from '../components/index.js';

export const title = '01 Welcome & Activation (FE-02)';
export function render() {
  return [
    renderComponentSlot('DemoOnboardingCard', 'Try Billium Demo immediately with resettable sample data (no 7-day timebomb).', [
      { label: 'Try Billium Demo', route: 'pos' }
    ]),
    renderComponentSlot('SignedLicenseCard', 'Displays machine HWID fingerprint, exports device request, and verifies signed .lic file.', [
      { label: 'Export Device Request', action: 'license-request' },
      { label: 'Import Signed License', action: 'license-activate' }
    ]),
    renderComponentSlot('PurchaseInfoCard', 'Opens Ujjwalit Technologies purchase/upgrade details.', [
      { label: 'Buy Billium', route: 'help' }
    ])
  ].join('');
}
