# Billium Desktop Scaffold

Billium is an offline-first Windows desktop **Point of Sale (POS)** and **Kitchen Display System (KDS)** built by **Ujjwalit Technologies Pvt Ltd**.

This directory (`billium/`) is the **modular desktop application scaffold** organized with strict separation between **Backend Modules** (Electron Main Process), the **Shared Preload IPC Contract**, and **Frontend Modules** (Renderer UI + KDS Window), matching the structure of `billium_app/`.

## Current status

This is a **modular navigation, contract, and component scaffold**:

- All **11 desktop screens** exist as modular renderer screens (`src/renderer/screens/`) wired with `[COMPONENT]` slots and `[ACTION] ... - placeholder` hooks (mirroring the TickIt scaffold pattern).
- All **10 backend services** exist as separated Node.js service modules (`src/main/services/` + `src/main/db/`) exposing the frozen IPC contract.
- Frontend developers can preview/develop `src/renderer/index.html` standalone using `src/renderer/mock-api.js` without backend wiring.
- A temporary wireframe CSS layer (`src/renderer/styles/wireframe.css`) highlights `[COMPONENT]` slots and `[ACTION]` controls (marked for removal before production styling).

> Note: The original working prototype remains runnable from the repository root (`../`).

## Authentication server (`server/`)

A standalone Express backend focused on authentication lives in [`server/`](server/README.md):

- Email/password register, login, and protected session with **JWT** access tokens.
- Client-side token store (`server/public/token-store.js`) that persists the token in `localStorage`.
- **Mail-provider regex** validation (Gmail, Outlook, Yahoo, iCloud, Proton, and more).
- **`createdAt` + 7-day** session and password-reset lifetimes; **forgot/reset password** with JWT revocation after a password change.

```powershell
npm run auth        # http://127.0.0.1:4310 (demo UI + API)
npm run auth:test   # end-to-end auth tests
```

It is self-contained and does not change the Electron scaffold in `src/`.

## Project structure

```text
billium/
├── package.json
├── README.md
├── design.md                           Plain-language story & operator walkthrough
├── AGENTS.md                           Desktop Electron architecture rules
└── src/
    ├── shared/                         Frozen IPC channels & DTO contracts
    │   ├── channels.js
    │   └── contracts.js
    ├── preload/
    │   └── preload.js                  contextBridge exposing window.billiumAPI
    ├── main/                           SEPARATED BACKEND MODULES (BE-01 .. BE-10)
    │   ├── index.js                    Main process bootstrap & window lifecycle
    │   ├── db/
    │   │   └── database.js             BE-01: SQLite WAL, migrations, transactions
    │   ├── ipc/
    │   │   └── registerHandlers.js     Validated IPC router
    │   └── services/
    │       ├── menuService.js          BE-02: Menu & variants catalog
    │       ├── orderService.js         BE-03: Checkout, hold/recall, shifts, receipt#
    │       ├── analyticsService.js     BE-04: History pagination, dashboard, reports
    │       ├── exportService.js        BE-05: PDF, Excel, CSV exports + folder picker
    │       ├── printerService.js       BE-06: Printer discovery, 58/80mm print, drawer
    │       ├── backupService.js        BE-07: Native backup/restore & rotation
    │       ├── licenseService.js       BE-08: Demo/Paid entitlement, time check, settings
    │       ├── kdsHubService.js        BE-09: Multi-window bounds & KDS event hub
    │       └── diagnosticsService.js   BE-10: Logging, support bundle, updates
    └── renderer/                       SEPARATED FRONTEND MODULES (FE-01 .. FE-11)
        ├── index.html                  Desktop POS shell
        ├── kds.html                    Separate KDS window entry
        ├── renderer.js                 FE-01: Shell router, license lock, toasts
        ├── kdsRenderer.js              FE-11: KDS window controller
        ├── mock-api.js                 Standalone mock window.billiumAPI for UI devs
        ├── styles/
        │   └── wireframe.css           Temporary scaffold styling (remove before prod)
        ├── components/                 Shared UI scaffold primitives
        │   ├── NavSidebar.js
        │   ├── TopStatusBar.js
        │   ├── ScreenScaffold.js
        │   ├── ComponentSlot.js
        │   ├── ToastAndConfirm.js
        │   └── index.js
        └── screens/                    11 screen modules (FE-02 .. FE-11)
            ├── welcome.js              01 Welcome & Activation
            ├── dashboard.js            02 Dashboard Overview
            ├── pos.js                  03 POS Order Entry
            ├── heldOrders.js           04 Held Orders Recall
            ├── receipt.js              05 Receipt Preview & Print
            ├── menu.js                 06 Menu Management
            ├── history.js              07 Transaction History
            ├── report.js               08 Sales Report & Export
            ├── settings.js             09 Settings, Printer & Backup
            ├── help.js                 10 Help, Shortcuts & Diagnostics
            └── kds.js                  11 Kitchen Display System (KDS)
```

## Screen map

| # | Screen | Route / Module | In Main Nav |
| --- | --- | --- | --- |
| 01 | Welcome & Activation | `welcome` (`screens/welcome.js`) | No |
| 02 | Dashboard Overview | `dashboard` (`screens/dashboard.js`) | Yes |
| 03 | POS Order Entry | `pos` (`screens/pos.js`) | Yes |
| 04 | Held Orders Recall | `held-orders` (`screens/heldOrders.js`) | No |
| 05 | Receipt Preview & Print | `receipt` (`screens/receipt.js`) | No |
| 06 | Menu Management | `menu` (`screens/menu.js`) | Yes |
| 07 | Transaction History | `history` (`screens/history.js`) | Yes |
| 08 | Sales Report & Export | `report` (`screens/report.js`) | Yes |
| 09 | Settings & Printer | `settings` (`screens/settings.js`) | Yes |
| 10 | Help & Diagnostics | `help` (`screens/help.js`) | Yes |
| 11 | Kitchen Display (KDS) | `kds` (`kds.html` / `screens/kds.js`) | KDS Window |

## Design & prototype references

- [Plain-language design walkthrough](design.md)
- [Operational Calm design tokens](../billium_app/operational_calm/DESIGN.md)
- [Screen-by-screen workflow](../billium_app/prototype/WORKFLOW.md)
- [Backend wiring & IPC contracts](../billium_app/prototype/BACKEND_WIRING.md)
- [Clickable desktop prototype](../billium_app/prototype/index.html)
