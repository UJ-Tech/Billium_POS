import { renderComponentSlot } from '../components/index.js';

export const title = '09 Settings, Printer & Backup (FE-10)';
export function render() {
  return [
    renderComponentSlot('StoreIdentityForm', 'Shop Name, Contact, GSTIN, Address, Export Directory picker.', [
      { label: 'Pick Export Folder', action: 'settings-pick-dir' },
      { label: 'Save Settings', action: 'settings-save' }
    ]),
    renderComponentSlot('ThermalPrinterConfig', 'Discover OS printers, set 58mm/80mm width, silent print toggle, and test print.', [
      { label: 'Run Test Print', action: 'printer-test' }
    ]),
    renderComponentSlot('BackupAndLicensing', 'Native .db/.json Backup & Restore plus signed license file activation.', [
      { label: 'Backup Data', action: 'backup-create' },
      { label: 'Restore Backup', action: 'backup-restore' },
      { label: 'Open Activation Screen', route: 'welcome' }
    ])
  ].join('');
}
