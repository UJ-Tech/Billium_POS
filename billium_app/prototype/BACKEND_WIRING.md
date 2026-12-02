# Billium Desktop Backend Wiring & Module Contract

This document defines the strict separation between **Backend Modules** (Electron Main Process + SQLite + OS APIs), the **Preload IPC Bridge**, and **Frontend Modules** (Electron Renderer UI), so separate developers can build and test each module independently.

## Architecture Rule

- **Frontend (`billium/src/renderer/`)**: Unprivileged Chromium renderer. Never imports `fs`, `crypto`, `path`, or `better-sqlite3`. Talks exclusively to `window.billiumAPI`. Can run standalone against `mock-api.js`.
- **Preload (`billium/src/preload/preload.js`)**: `contextBridge.exposeInMainWorld('billiumAPI', ...)` exposing only allow-listed channels defined in `billium/src/shared/channels.js`.
- **Backend (`billium/src/main/`)**: Node.js main process owning SQLite (`better-sqlite3` WAL), validation, transactions, exports, thermal printing, licensing, backups, diagnostics, and KDS multi-window events.

## Backend Modules (`BE-01` .. `BE-10`)

| ID | Module File | Responsibility |
| --- | --- | --- |
| `BE-01` | `main/db/database.js` | SQLite WAL connection, schema migrations, pre-migration backups, `withTransaction()`, monotonic sequences |
| `BE-02` | `main/services/menuService.js` | Menu CRUD, unique `#displayOrder` validation, variants, KDS station mapping |
| `BE-03` | `main/services/orderService.js` | Checkout total recomputation, daily sequential receipt#, held orders, shifts, daily discount reset |
| `BE-04` | `main/services/analyticsService.js` | Paginated history SQL query, dashboard KPIs, daily/monthly sales aggregations |
| `BE-05` | `main/services/exportService.js` | PDF (`pdfkit`), Excel (`.xlsx` via `exceljs`), CSV (`csv-writer`), native folder picker |
| `BE-06` | `main/services/printerService.js` | OS printer list, 58mm/80mm print window, silent print, test print, cash drawer pulse |
| `BE-07` | `main/services/backupService.js` | Native Save/Open dialogs, schema validation, `.db`/`.json` backup & restore, daily rotation |
| `BE-08` | `main/services/licenseService.js` | Demo/Paid state, signed `.lic` public-key verification, time-integrity audit, settings persistence |
| `BE-09` | `main/services/kdsHubService.js` | Multi-window bounds persistence, KDS window lifecycle, ticket routing & real-time IPC push |
| `BE-10` | `main/services/diagnosticsService.js` | Rotating file logger, support bundle `.zip` export, version & postponable update hooks |

## Frontend Modules (`FE-01` .. `FE-11`)

| ID | Module File | Consumed IPC Channels |
| --- | --- | --- |
| `FE-01` | `renderer/renderer.js` + `components/` | `license:get-status`, `settings:get`, `app:get-version` |
| `FE-02` | `renderer/screens/welcome.js` | `license:switch-demo`, `license:generate-device-request`, `license:activate-file` |
| `FE-03` | `renderer/screens/pos.js` | `menu:list`, `order:checkout`, `order:hold`, `kds:send-order`, `settings:get` |
| `FE-04` | `renderer/screens/heldOrders.js` | `order:list-held`, `order:recall-held`, `order:delete-held` |
| `FE-05` | `renderer/screens/receipt.js` | `printer:print-receipt`, `printer:open-cash-drawer`, `settings:get` |
| `FE-06` | `renderer/screens/menu.js` | `menu:list`, `menu:save`, `menu:delete` |
| `FE-07` | `renderer/screens/history.js` | `transactions:query`, `transactions:get-by-id`, `transactions:delete`, `export:transactions` |
| `FE-08` | `renderer/screens/dashboard.js` | `analytics:dashboard` |
| `FE-09` | `renderer/screens/report.js` | `analytics:sales-report`, `export:sales-report` |
| `FE-10` | `renderer/screens/settings.js` + `help.js` | `settings:save`, `dialog:pick-directory`, `printer:list`, `printer:test-print`, `backup:*`, `diagnostics:*` |
| `FE-11` | `renderer/screens/kds.js` (`kds.html`) | `kds:list-tickets`, `kds:update-ticket-status`, `kds:reprint-ticket`, event `kds:ticket-updated` |

## Standard IPC Response Envelope

All `ipcMain.handle` endpoints return:

```json
{
  "ok": true,
  "data": {},
  "error": null
}
```

On validation or I/O failure:

```json
{
  "ok": false,
  "data": null,
  "error": { "code": "DUPLICATE_INDEX", "message": "Item index #6 is already in use." }
}
```
