/* BE-10: Logging, Diagnostics & Auto-Update Service
   Owner: Backend Developer — Rotating logs, support bundle ZIP, version metadata */
const { app } = require('electron');
const { ok } = require('../../shared/contracts');

function createDiagnosticsService() {
  return {
    getVersion: async () => ok({ version: app.getVersion(), electron: process.versions.electron }),
    exportSupportBundle: async () => ok({ exported: true, message: 'Support bundle hook ready.' })
  };
}

module.exports = { createDiagnosticsService };
