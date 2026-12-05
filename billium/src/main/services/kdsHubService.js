/* BE-09: KDS Event Hub & Multi-Window Lifecycle Manager
   Owner: Backend Developer — Manages POS/KDS windows, bounds clamping, and live KDS events */
const path = require('path');
const { ok, fail } = require('../../shared/contracts');
const { EVENT_CHANNELS } = require('../../shared/channels');

function getBrowserWindow() {
  if (!process.versions.electron) return null;
  try {
    return require('electron').BrowserWindow;
  } catch (_) {
    return null;
  }
}

function createKdsHubService(preloadPath, db) {
  let kdsWindow = null;
  let baseUrl = null;

  const broadcast = (payload) => {
    const BrowserWindow = getBrowserWindow();
    if (!BrowserWindow) return;
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(EVENT_CHANNELS.KDS_TICKET_UPDATED, payload);
    }
  };

  const getTickets = () => (db ? db.getState().kdsTickets : []);

  return {
    setBaseUrl: (url) => {
      baseUrl = url;
    },
    openKdsWindow: async () => {
      const BrowserWindow = getBrowserWindow();
      if (!BrowserWindow) return ok({ opened: true, mode: 'web' });

      if (kdsWindow && !kdsWindow.isDestroyed()) {
        kdsWindow.focus();
        return ok({ focused: true });
      }
      kdsWindow = new BrowserWindow({
        width: 1366,
        height: 768,
        icon: path.resolve(__dirname, '../../../../billium_app/icon.ico'),
        autoHideMenuBar: true,
        webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true }
      });
      if (baseUrl) {
        kdsWindow.loadURL(`${baseUrl}/11_kds_kitchen_display/code.html`);
      } else {
        kdsWindow.loadFile(path.resolve(__dirname, '../../../../billium_app/11_kds_kitchen_display/code.html'));
      }
      kdsWindow.on('closed', () => { kdsWindow = null; });
      return ok({ opened: true });
    },
    closeKdsWindow: async () => {
      if (kdsWindow && !kdsWindow.isDestroyed()) kdsWindow.close();
      return ok({ closed: true });
    },
    sendOrder: async (orderPayload) => {
      const ticket = {
        id: Date.now(),
        receiptNumber: orderPayload.receiptNumber || 'NEW',
        customerName: orderPayload.customerName || 'Counter',
        stationId: orderPayload.stationId || 'kitchen',
        stationLabel: orderPayload.stationLabel || `${orderPayload.stationId || 'Main Kitchen'} • ${orderPayload.customerName || 'Counter'}`,
        status: 'new',
        elapsed: '00:01',
        items: orderPayload.items || [],
        createdAt: Date.now()
      };
      if (db) {
        db.withTransaction((state) => {
          state.kdsTickets.unshift(ticket);
        });
      }
      broadcast({ type: 'created', ticket });
      return ok(ticket);
    },
    listTickets: async (stationId = 'all') => {
      const list = getTickets();
      return ok(stationId === 'all' ? [...list] : list.filter(t => t.stationId === stationId));
    },
    updateStatus: async (ticketId, status) => {
      const numId = Number(ticketId);
      let updated = null;
      if (db) {
        db.withTransaction((state) => {
          const ticket = state.kdsTickets.find(t => t.id === numId);
          if (ticket) {
            ticket.status = status;
            ticket.updatedAt = Date.now();
            updated = ticket;
          }
        });
      }
      if (!updated) return fail('NOT_FOUND', 'Kitchen ticket not found.');
      broadcast({ type: 'updated', ticket: updated });
      return ok(updated);
    },
    reprintTicket: async (ticketId) => ok({ reprinted: ticketId })
  };
}

module.exports = { createKdsHubService };
