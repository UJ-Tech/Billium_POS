import { renderComponentSlot } from '../components/index.js';

export const title = '10 Help, Shortcuts & Diagnostics (FE-10)';
export function render() {
  return [
    renderComponentSlot('OperatorGuideAndShortcuts', 'POS workflow instructions, keyboard shortcuts (# + Enter, Arrows, F9), and support info.', []),
    renderComponentSlot('AboutAndSupportBundle', 'Version, Ujjwalit Technologies attribution, and Diagnostics Support Bundle ZIP export.', [
      { label: 'Export Support Bundle', action: 'diagnostics-bundle' }
    ])
  ].join('');
}
