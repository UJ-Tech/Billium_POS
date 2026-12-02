/* BE-08: Licensing, Demo Mode, Time Integrity & Settings Service
   Owner: Backend Developer — Public-key signed entitlements, machine fingerprint, settings */
const os = require('os');
const { ok } = require('../../shared/contracts');

function createLicenseService(_db) {
  let settings = {
    shopName: 'Sunrise Cafe',
    shopContact: '+91 98765 43210',
    shopAddress: '14 MG Road, Indiranagar',
    gstNumber: '29ABCDE1234F1Z5',
    storageDir: '',
    printerName: '',
    paperWidth: '80mm',
    silentPrint: false,
    dailyDiscount: 0,
    dailyDiscountDate: new Date().toISOString().slice(0, 10)
  };
  let licenseState = { mode: 'demo', daysRemaining: null, licenseeName: 'Billium Demo' };

  const getFingerprint = () => `${os.hostname()}-${os.platform()}-${os.arch()}`;

  return {
    getStatus: async () => ok({ ...licenseState, machineFingerprint: getFingerprint() }),
    switchDemo: async () => {
      licenseState = { mode: 'demo', daysRemaining: null, licenseeName: 'Billium Demo' };
      return ok({ ...licenseState, machineFingerprint: getFingerprint() });
    },
    generateDeviceRequest: async () => ok({ fingerprint: getFingerprint(), createdAt: new Date().toISOString() }),
    activateFile: async () => ok({ mode: 'licensed', message: 'Signed license verification placeholder.' }),
    getSettings: async () => ok({ ...settings }),
    saveSettings: async (next) => {
      settings = { ...settings, ...next };
      return ok({ ...settings });
    }
  };
}

module.exports = { createLicenseService };
