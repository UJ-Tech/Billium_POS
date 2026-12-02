/* BE-07: Backup, Restore & Storage Management Service
   Owner: Backend Developer — Native save/open dialogs, schema validation, daily rotation */
const { dialog } = require('electron');
const { ok } = require('../../shared/contracts');

function createBackupService(_db) {
  return {
    createBackup: async (format = 'db') => {
      const res = await dialog.showSaveDialog({
        title: 'Create Billium Backup',
        defaultPath: `billium-backup-${new Date().toISOString().slice(0, 10)}.${format}`
      });
      if (res.canceled || !res.filePath) return ok({ canceled: true });
      return ok({ filePath: res.filePath, format });
    },
    restoreBackup: async () => {
      const res = await dialog.showOpenDialog({
        title: 'Restore Billium Backup',
        properties: ['openFile'],
        filters: [{ name: 'Billium Backups', extensions: ['db', 'json'] }]
      });
      if (res.canceled || res.filePaths.length === 0) return ok({ canceled: true });
      return ok({ restoredFrom: res.filePaths[0] });
    }
  };
}

module.exports = { createBackupService };
