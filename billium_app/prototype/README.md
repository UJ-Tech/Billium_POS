# Billium Desktop Prototype

A clickable, `1366×768` desktop prototype of **Billium** POS & Kitchen Display System (KDS). Each of the 11 screens is loaded from its original `code.html` layout in `billium_app/`, with interactive cross-screen navigation wired via the prototype shell.

## Open it

1. Open `billium_app/prototype/index.html` in any browser (works 100% offline — no CDN dependency).
2. Or run a tiny local static server:

```powershell
cd billium_app/prototype
npx serve .
```

## What is in the prototype

There are 11 desktop screens:

| # | Screen | Folder |
| --- | --- | --- |
| 01 | Welcome & Activation | `01_welcome_activation` |
| 02 | Dashboard Overview | `02_dashboard_overview` |
| 03 | POS Order Entry | `03_pos_order_entry` |
| 04 | Held Orders Recall | `04_held_orders_recall` |
| 05 | Receipt Preview & Print | `05_receipt_preview_print` |
| 06 | Menu Management | `06_menu_management` |
| 07 | Transaction History | `07_transaction_history` |
| 08 | Sales Report & Export | `08_sales_report_export` |
| 09 | Settings, Printer & Backup | `09_settings_printer_backup` |
| 10 | Help, Shortcuts & Diagnostics | `10_help_about_diagnostics` |
| 11 | Kitchen Display System (KDS) | `11_kds_kitchen_display` |

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Prototype shell, screen switcher sidebar, `1366×768` viewport scaler |
| `styles.css` | Prototype chrome styles |
| `app.js` | Hash routing, iframe injection, cross-screen click wiring, screenshot link |
| `frames-data.js` | Embedded copy of all 11 `code.html` screens for offline `file://` preview |
| `build-frames.js` | Rebuilds `frames-data.js` from each screen's `code.html` |
| `WORKFLOW.md` | Screen-by-screen desktop operator workflow |
| `BACKEND_WIRING.md` | IPC contract & SQLite wiring guide for Backend & Frontend developers |

## Rebuilding embedded frames

If you edit any `code.html` inside `billium_app/<screen_folder>/`, rebuild `frames-data.js`:

```powershell
cd billium_app/prototype
node build-frames.js
```
