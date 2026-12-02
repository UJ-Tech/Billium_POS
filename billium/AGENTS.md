# Billium Desktop Developer Rules (AGENTS.md)

This is an **Electron Windows-first Desktop Application** (POS + Kitchen Display System).

## Architectural Boundaries

1. **Main Process (`src/main/`) = Backend**:
   - Owns SQLite (`better-sqlite3` WAL), schema migrations, business total/tax/discount calculations, PDF/Excel/CSV export, OS dialogs, thermal printing, licensing verification, logging, and KDS window/event hub.
   - Never imports browser APIs (`window`, `document`, `IndexedDB`, `localStorage`).
2. **Preload (`src/preload/preload.js`) + Shared (`src/shared/`) = Contract Boundary**:
   - `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
   - Expose ONLY allow-listed `ipcRenderer.invoke` and `ipcRenderer.on` channels defined in `src/shared/channels.js`.
   - Validate all IPC payloads in the main process using `src/shared/contracts.js`.
3. **Renderer (`src/renderer/`) = Frontend**:
   - Unprivileged UI modules (`screens/` + `components/`).
   - Must run standalone against `src/renderer/mock-api.js` when no Electron main process is attached, so Frontend developers can build and test screens independently.
   - Never access Node.js APIs directly.

## Reference Source of Truth

The full screen layouts, screenshots (`screen.png`), clickable prototype, and workflow/wiring guides live in `../billium_app/`.
