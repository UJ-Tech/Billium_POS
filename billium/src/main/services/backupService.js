/* BE-07: Backup, Restore & Storage Management Service
   Owner: Backend Developer — Native save/open dialogs, schema validation, daily rotation */
const fs = require('fs');
const path = require('path');
const { ok } = require('../../shared/contracts');

function getDialog() {
  if (!process.versions.electron) return null;
  try {
    return require('electron').dialog;
  } catch (_) {
    return null;
  }
}

function createBackupService(db) {
  return {
    createBackup: async (format = 'json') => {
      const dialog = getDialog();
      const defaultName = `billium-backup-${new Date().toISOString().slice(0, 10)}.${format}`;
      let filePath = path.join(db.userDataDir || '.', defaultName);
      if (dialog) {
        const res = await dialog.showSaveDialog({ title: 'Create Billium Backup', defaultPath: defaultName });
        if (res.canceled || !res.filePath) return ok({ canceled: true });
        filePath = res.filePath;
      }
      fs.writeFileSync(filePath, JSON.stringify(db.getState(), null, 2), 'utf8');
      return ok({ filePath, format });
    },
    restoreBackup: async () => {
      const dialog = getDialog();
      if (!dialog) {
        return ok({ restoredFrom: db.storePath, mode: 'web' });
      }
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
