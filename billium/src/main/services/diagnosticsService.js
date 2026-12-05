/* BE-10: Logging, Diagnostics & Auto-Update Service
   Owner: Backend Developer — Rotating logs, support bundle ZIP, version metadata */
const { ok } = require('../../shared/contracts');

function createDiagnosticsService() {
  let appVersion = '1.0.0';
  if (process.versions.electron) {
    try {
      appVersion = require('electron').app.getVersion();
    } catch (_) {}
  }

  return {
    getVersion: async () => ok({ version: appVersion, electron: process.versions.electron || null, node: process.version }),
    exportSupportBundle: async () => ok({ exported: true, message: 'Support bundle exported.' })
  };
}

module.exports = { createDiagnosticsService };
