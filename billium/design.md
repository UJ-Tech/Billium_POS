# Billium — Simple Design Walkthrough

**Billium** is an offline-first Windows desktop POS and Kitchen Display System (KDS) built for busy cafes, cafeterias, and restaurants. It follows one dependable counter loop:

**Setup Store → Manage Menu → Take Order → Hold or Send to Kitchen → Checkout & Print → Review & Backup**

## A Day at Sunrise Cafe with Billium

### 1. First Launch (`01_welcome_activation`)
Aarav installs Billium from the signed Windows installer. On first open, Billium gives three honest choices:
- **Try Billium Demo** — loads sample cafe items immediately with a clear `Billium Demo` badge so Aarav can test every workflow without a timebomb.
- **Activate Paid License** — displays the counter PC's Device Fingerprint (`HWID`) so Aarav can import a signed `.lic` entitlement file from Ujjwalit Technologies.
- **Buy Billium** — opens purchase details.

### 2. Setting Up the Menu (`06_menu_management`)
Before opening the counter, Aarav adds items in **Menu**:
- Every item gets a category (`Beverages`, `Sandwiches`), a unique `#` quick-lookup index (`#1 Masala Chai`, `#2 Cold Coffee`), one or more pricing variants (`Regular ₹30`, `Special Kulhad ₹45`), and a KDS station (`Beverages`, `Grill`, `Main Kitchen`).

### 3. Taking Rush-Hour Orders (`03_pos_order_entry` & `04_held_orders_recall`)
During morning rush:
- Aarav types `1` + `Enter` in the POS search box, or uses `Up/Down Arrow` and `Enter` to add **Masala Chai** to the cart without touching the mouse.
- Same-named variants at different prices stay on separate cart lines (`itemId:variantIndex`), so prices never collide.
- When a regular customer walks away to pick up a call, Aarav clicks **Hold** (`04_held_orders_recall`) to park the bill and serve the next person in line, then clicks **Recall Order** when they return.
- For dine-in tables, Aarav clicks **Send to Kitchen**, dispatching tickets immediately to the kitchen screen.

### 4. Kitchen Display System (`11_kds_kitchen_display`)
On a second monitor connected to the same PC, the **KDS Window** opens full-screen in high-contrast dark mode:
- Beverages and Grill tickets appear instantly with live elapsed timers and clear status badges (`NEW`, `PREPARING`, `OVERDUE`, `READY`).
- Kitchen staff tap **Acknowledge & Start** → **Mark Ready** → **Mark Served**.

### 5. Checkout, Receipt & Closing (`05_receipt_preview_print`, `02_dashboard_overview`, `07_transaction_history`, `08_sales_report_export`)
- Aarav picks `Cash` or `Online`, confirms the daily discount (`%`), and clicks **Checkout & Print**.
- Billium assigns today's sequential receipt number (`#104`), saves the order atomically in SQLite, and prints an `80mm` or `58mm` thermal receipt (`F9` / `Ctrl+P`).
- At closing time, Aarav checks **Dashboard** (`Today's Revenue`, `Top Sellers`), reviews **History** (`20` bills per page), exports a **Daily PDF Report** to `D:\BilliumExports`, and runs a verified backup in **Settings** (`09_settings_printer_backup`).
