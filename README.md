# Billium

Billium ("Keeping Your Bills in Track!") is a calm, offline-first Windows desktop **Point of Sale (POS)** and **Kitchen Display System (KDS)** for cafés, cafeterias, and restaurants. It follows one dependable counter loop:

**Setup → Menu → Order → Kitchen → Checkout → Report & Backup**

All billing, inventory, kitchen tickets, thermal printing, and exports run locally on the shop PC with zero internet dependency during rush hours.

This repository holds everything for Billium: the modular Electron desktop app scaffold, the clickable desktop prototype, the `1366×768` screen designs with screenshots, and the backend/frontend wiring documents. Billium is built by **Ujjwalit Technologies Pvt Ltd**.

## What is in this repository

| Folder | What it is |
| --- | --- |
| [`billium/`](billium/) | The **modular Electron desktop app scaffold**, strictly separating Main-process Backend modules (`BE-01`..`BE-10`), the Preload/DTO IPC contract (`shared/`, `preload/`), and Renderer Frontend modules (`FE-01`..`FE-11`) across all 11 screens. |
| [`billium_app/`](billium_app/) | The **product and design references**: clickable `1366×768` HTML prototype, original screen designs (`code.html` + `screen.png`), workflow and backend wiring documents, and visual design tokens. |

## How to use

There are two ways to explore Billium: open the clickable prototype in a browser (no install needed), or run the modular Electron desktop scaffold.

### 1. Open the prototype (easiest, works offline)

1. Open `billium_app/prototype/index.html` in any web browser.
2. Use the left rail to jump between all 11 screens, or click buttons inside the `1366×768` desktop frame to navigate flows.

If your browser restricts local file frames, run a tiny static server instead:

```powershell
cd billium_app/prototype
npx serve .
```

Then open the local address shown in the terminal (for example `http://localhost:3000`).

### 2. Run the modular Electron desktop scaffold

You need **Node.js 20+** and `npm`.

```powershell
cd billium
npm install
npm start
```

Other useful commands (run inside `billium/`):

| Command | What it does |
| --- | --- |
| `npm start` | Launch the Electron POS window (`src/main/index.js`) |
| `npm run lint` | Run code checks |
| `npm test` | Run module unit and smoke tests |

> **Frontend standalone mode:** UI developers can open `billium/src/renderer/index.html` directly in a browser or local static server — `src/renderer/mock-api.js` automatically provides a mock `window.billiumAPI` when Electron is not attached.

## Read the docs (start here)

- [`billium/design.md`](billium/design.md) — **Start here.** Billium explained in simple language, with a full walkthrough of Sunrise Cafe using POS and KDS from opening to closing.
- [`billium/README.md`](billium/README.md) — Modular Electron project structure, separated Backend/Frontend boundaries, and the 11-screen map.
- [`billium/AGENTS.md`](billium/AGENTS.md) — Desktop Electron architecture rules for Main, Preload, and Renderer developers.
- [`billium_app/prototype/README.md`](billium_app/prototype/README.md) — How to use and rebuild the clickable desktop prototype.
- [`billium_app/prototype/WORKFLOW.md`](billium_app/prototype/WORKFLOW.md) — The complete screen-by-screen desktop operator workflow.
- [`billium_app/prototype/BACKEND_WIRING.md`](billium_app/prototype/BACKEND_WIRING.md) — How Frontend modules (`FE-01`..`FE-11`) connect to Backend modules (`BE-01`..`BE-10`) over `window.billiumAPI`.
- [`billium_app/operational_calm/DESIGN.md`](billium_app/operational_calm/DESIGN.md) — Visual design tokens for the light POS theme and dark KDS theme.

The numbered folders in `billium_app/` (`01_welcome_activation/` through `11_kds_kitchen_display/`) hold the original screen designs (`code.html` and `1366×768` `screen.png`) used as visual references.

## Current status

This repository is a **modular desktop architecture, prototype, and component scaffold**:

- All 11 desktop screens exist as modular renderer screens (`billium/src/renderer/screens/`) with `[COMPONENT]` slots and `[ACTION] ... - placeholder` hooks.
- Wireframe-only styles (`billium/src/renderer/styles/wireframe.css`) are temporary and marked for removal before production styling.
- All 10 backend services (`billium/src/main/services/` + `billium/src/main/db/`) and the frozen IPC contract (`billium/src/shared/` + `billium/src/preload/`) are separated for parallel team development, ready for SQLite (`better-sqlite3`), `pdfkit`/`exceljs`/`csv-writer`, thermal printing, and signed licensing wiring.

The prototype, screen images, and documents in `billium_app/` are the source of truth for how Billium should look and behave.

## Repository layout

```text
.
├── README.md                               ← this file
├── billium/                                ← modular Electron desktop app scaffold
│   ├── README.md
│   ├── design.md                           plain-language walkthrough
│   ├── AGENTS.md                           desktop Electron architecture rules
│   ├── package.json
│   └── src/
│       ├── shared/                         frozen IPC channels & payload validators
│       ├── preload/                        contextBridge exposing window.billiumAPI
│       ├── main/                           Backend modules (BE-01 .. BE-10)
│       └── renderer/                       Frontend modules (FE-01 .. FE-11)
└── billium_app/                            ← product, prototype & screen references
    ├── operational_calm/DESIGN.md          desktop POS & KDS design tokens
    ├── prototype/                          clickable 1366x768 prototype + workflow/wiring docs
    ├── 01_welcome_activation/              code.html + screen.png
    ├── 02_dashboard_overview/              code.html + screen.png
    ├── 03_pos_order_entry/                 code.html + screen.png
    ├── 04_held_orders_recall/              code.html + screen.png
    ├── 05_receipt_preview_print/           code.html + screen.png
    ├── 06_menu_management/                 code.html + screen.png
    ├── 07_transaction_history/             code.html + screen.png
    ├── 08_sales_report_export/             code.html + screen.png
    ├── 09_settings_printer_backup/         code.html + screen.png
    ├── 10_help_about_diagnostics/          code.html + screen.png
    └── 11_kds_kitchen_display/             code.html + screen.png
```

## License

Copyright (c) 2026 **Ujjwalit Technologies Private Limited**.
