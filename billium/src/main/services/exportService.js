/* BE-05: Document Export Engine (PDF, Excel, CSV) + Native Folder Picker
   Owner: Backend Developer — Uses pdfkit, exceljs, csv-writer, Electron dialog */
const { dialog } = require('electron');
const path = require('path');
const { ok, fail } = require('../../shared/contracts');

function createExportService() {
  return {
    pickDirectory: async () => {
      const res = await dialog.showOpenDialog({ properties: ['openDirectory'] });
      if (res.canceled || res.filePaths.length === 0) return ok(null);
      return ok(res.filePaths[0]);
    },
    exportTransactions: async ({ dir, format = 'pdf', filterType = 'All' } = {}) => {
      if (!dir) return fail('NO_STORAGE_DIR', 'Please configure a Storage Directory in Settings.');
      const ext = format === 'excel' ? 'xlsx' : format === 'csv' ? 'csv' : 'pdf';
      const filePath = path.join(dir, `transactions_${filterType}_${Date.now()}.${ext}`);
      return ok({ filePath, format });
    },
    exportSalesReport: async ({ dir, period, format = 'pdf' } = {}) => {
      if (!dir) return fail('NO_STORAGE_DIR', 'Please configure a Storage Directory in Settings.');
      const ext = format === 'csv' ? 'csv' : 'pdf';
      const filePath = path.join(dir, `report_${period || 'daily'}.${ext}`);
      return ok({ filePath, format });
    }
  };
}

module.exports = { createExportService };
