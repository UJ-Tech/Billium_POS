/* BE-09: KDS Event Hub & Multi-Window Lifecycle Manager
   Owner: Backend Developer — Manages POS/KDS windows, bounds clamping, and live KDS events */
const { BrowserWindow } = require('electron');
const path = require('path');
const { ok, fail } = require('../../shared/contracts');
const { EVENT_CHANNELS } = require('../../shared/channels');

function createKdsHubService(preloadPath) {
  let kdsWindow = null;
  const tickets = [];

  const broadcast = (payload) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(EVENT_CHANNELS.KDS_TICKET_UPDATED, payload);
    }
  };

  return {
    openKdsWindow: async () => {
      if (kdsWindow && !kdsWindow.isDestroyed()) {
        kdsWindow.focus();
        return ok({ focused: true });
      }
      kdsWindow = new BrowserWindow({
        width: 1366,
        height: 768,
        autoHideMenuBar: true,
        webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true }
      });
      kdsWindow.loadFile(path.join(__dirname, '../../renderer/kds.html'));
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
        stationId: orderPayload.stationId || 'all',
        status: 'new',
        items: orderPayload.items || [],
        createdAt: Date.now()
      };
      tickets.unshift(ticket);
      broadcast({ type: 'created', ticket });
      return ok(ticket);
    },
    listTickets: async (stationId = 'all') =>
      ok(stationId === 'all' ? [...tickets] : tickets.filter(t => t.stationId === stationId)),
    updateStatus: async (ticketId, status) => {
      const ticket = tickets.find(t => t.id === ticketId);
      if (!ticket) return fail('NOT_FOUND', 'Kitchen ticket not found.');
      ticket.status = status;
      ticket.updatedAt = Date.now();
      broadcast({ type: 'updated', ticket });
      return ok(ticket);
    },
    reprintTicket: async (ticketId) => ok({ reprinted: ticketId })
  };
}

module.exports = { createKdsHubService };
