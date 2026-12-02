# Billium Screen-by-Screen Workflow

This document defines the exact behavior of every desktop screen in **Billium** POS & KDS so Frontend and Backend developers share one source of truth.

## Core Operator Loop

**Welcome / Mode Select → Open Shift → POS Order Entry → (Hold / Recall) → Send to Kitchen (KDS) → Checkout → Receipt Print → History & Reports → Backup**

## Screen Inventory & Flows

### 01. Welcome & Activation (`01_welcome_activation`)
- Shown on first launch or when license state is unactivated/expired.
- Offers three actions:
  1. **Try Billium Demo**: Launches Demo mode with pre-loaded sample cafe data and a persistent `Billium Demo` badge. No 7-day timebomb.
  2. **Activate Paid License**: Displays Machine Fingerprint (`HWID`), exports a device request file, or imports a Ujjwalit-signed `.lic` entitlement file verified locally via embedded public key.
  3. **Buy Billium**: Opens official purchase page / Help details.

### 02. Dashboard Overview (`02_dashboard_overview`)
- Displays today's date, **Today's Revenue (`₹`)**, **Today's Bills**, Payment Split (Cash vs Online), active KDS/Held counters, **Today's Top Sellers**, **Yesterday's Overview**, and **Datewise Lookup**.

### 03. POS Billing Workspace (`03_pos_order_entry`)
- Split-screen (`62%` catalog / `38%` pinned cart):
  - **Search**: 150ms debounced text filter by item name or category; typing a `#` number + `Enter` isolates the matching `displayOrder` item.
  - **Keyboard Navigation**: `Down Arrow` from search focuses first item row; `Up`/`Down` moves across rows; `Enter` adds to cart and refocuses search.
  - **Cart Line Identity**: Keyed strictly by `itemId:variantIndex` so same-named variants at different prices never merge.
  - **Daily Discount**: `0–100%` persisted per local calendar date (`dailyDiscountDate`) and auto-reset on day rollover.
  - **Actions**: `Hold`, `Held (N)`, `Clear`, `Send to Kitchen` (creates KDS ticket), and `Checkout & Print` (assigns daily sequential receipt `#` starting from 1, saves transaction, opens Receipt).

### 04. Held Orders Queue (`04_held_orders_recall`)
- Displays parked orders stored in SQLite `held_orders` with timestamp, Customer/Table, item list, discount, payment type, and final total.
- `Recall Order` restores the draft to POS and removes it from the held queue; `Discard` deletes after confirmation.

### 05. Receipt Preview & Thermal Print (`05_receipt_preview_print`)
- Renders `80mm` or `58mm` thermal layout with shop header, GSTIN, Receipt `#`, `DD/MM/YYYY`, `HH:MM`, customer/table, payment method, itemized quantities/amounts, subtotal/discount, total, and footer.
- `F9` / `Ctrl+P` triggers print ONLY when the receipt preview is open. Supports silent print to configured printer and optional cash drawer pulse.

### 06. Menu Management (`06_menu_management`)
- Groups items by category, ordered by lowest `displayOrder` per category.
- Enforces unique positive integer `displayOrder` (`#`), category name, KDS station assignment, and `>= 1` pricing variant (`price > 0`, blank variant name defaults to `Regular`).

### 07. Transaction History (`07_transaction_history`)
- Paginated table (`20` rows/page) filtered simultaneously by Date, Receipt `#`, and Payment Type (`All`, `Cash`, `Online`).
- Actions: `View Receipt`, `Delete` (with confirmation), `Export PDF`, and `Export Excel`.

### 08. Sales Report & Export (`08_sales_report_export`)
- Toggle between **Monthly** (`YYYY-MM` dropdown) and **Daily** (`YYYY-MM-DD` picker).
- Displays **Total Revenue**, **Total Items Sold**, and sorted **Item-wise Breakdown** table.
- Exports A4 PDF (`report_<period>.pdf`) or CSV directly to the configured `storageDir` and displays the output file path.

### 09. Settings, Printer & Backup (`09_settings_printer_backup`)
- Configures Shop Name, Contact, GSTIN, Address, Export Storage Directory (native OS directory picker), Receipt Printer (`58mm`/`80mm`, silent print, test print), SQLite/JSON Backup & Restore, and License Activation.

### 10. Help, Shortcuts & Diagnostics (`10_help_about_diagnostics`)
- Cashier quick-start guide, keyboard shortcut table, Ujjwalit Technologies attribution, support contact, and `Export Support Bundle (.zip)`.

### 11. Kitchen Display System (`11_kds_kitchen_display`)
- Separate full-screen dark-theme Electron window on the same Windows PC.
- Station filter tabs (`All`, `Beverages`, `Grill`, `Main Kitchen`).
- Ticket cards show Receipt `#`, Table/Customer, items & preparation notes, live elapsed timer, and non-color-only urgency badges (`NEW`, `PREPARING`, `OVERDUE`, `READY`).
- One-tap lifecycle buttons: `Acknowledge & Start` → `Mark Ready` → `Mark Served`, plus `Reprint`.
