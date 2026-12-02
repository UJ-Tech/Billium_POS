/* BE-06: Desktop Printing & Hardware Adapter Service
   Owner: Backend Developer — OS printer discovery, 58/80mm print, cash drawer pulse */
const { ok } = require('../../shared/contracts');

function createPrinterService() {
  return {
    listPrinters: async (webContents) => {
      const printers = webContents ? await webContents.getPrintersAsync() : [];
      return ok(printers.map(p => ({ name: p.name, isDefault: p.isDefault })));
    },
    printReceipt: async (txId) => ok({ printed: true, txId, mode: 'scaffold' }),
    testPrint: async () => ok({ printed: true, message: 'Test print dispatched.' }),
    openCashDrawer: async () => ok({ pulsed: true })
  };
}

module.exports = { createPrinterService };
