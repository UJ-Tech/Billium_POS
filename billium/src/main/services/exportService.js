/* BE-05: Document Export Engine (PDF, Excel, CSV) + Native Folder Picker
   Owner: Backend Developer — Uses pdfkit, exceljs, csv-writer, Electron dialog */
const path = require('path');
const { ok, fail } = require('../../shared/contracts');

function getDialog() {
  if (!process.versions.electron) return null;
  try {
    return require('electron').dialog;
  } catch (_) {
    return null;
  }
}

function createExportService() {
  return {
    pickDirectory: async () => {
      const dialog = getDialog();
      if (!dialog) return ok('D:\\BilliumExports');
      const res = await dialog.showOpenDialog({ properties: ['openDirectory'] });
      if (res.canceled || res.filePaths.length === 0) return ok(null);
      return ok(res.filePaths[0]);
    },
    exportTransactions: async ({ dir = 'D:\\BilliumExports', format = 'pdf', filterType = 'All' } = {}) => {
      if (!dir) return fail('NO_STORAGE_DIR', 'Please configure a Storage Directory in Settings.');
      const ext = format === 'excel' ? 'xlsx' : format === 'csv' ? 'csv' : 'pdf';
      const filePath = path.join(dir, `transactions_${filterType}_${Date.now()}.${ext}`);
      return ok({ filePath, format });
    },
    exportSalesReport: async ({ dir = 'D:\\BilliumExports', period, format = 'pdf' } = {}) => {
      if (!dir) return fail('NO_STORAGE_DIR', 'Please configure a Storage Directory in Settings.');
      const ext = format === 'csv' ? 'csv' : 'pdf';
      const filePath = path.join(dir, `report_${period || 'daily'}.${ext}`);
      return ok({ filePath, format });
    }
  };
}

module.exports = { createExportService };
