---
name: Operational Calm POS & KDS
platform: Windows Desktop (Electron 1366x768 primary, 1024x768 min, 768x1024 touch)
colors:
  canvas: '#f4f6f9'
  surface: '#ffffff'
  surface-subtle: '#f8fafc'
  surface-muted: '#eef2f6'
  sidebar-bg: '#111827'
  sidebar-hover: '#1f2937'
  sidebar-active: '#4f46e5'
  text-primary: '#0f172a'
  text-secondary: '#475569'
  text-muted: '#64748b'
  border: '#e2e8f0'
  border-strong: '#cbd5e1'
  primary: '#4f46e5'
  primary-hover: '#4338ca'
  primary-soft: '#eef2ff'
  success: '#15803d'
  success-soft: '#dcfce7'
  warning: '#b45309'
  warning-soft: '#fef3c7'
  danger: '#b91c1c'
  danger-soft: '#fee2e2'
  kds-bg: '#0b1120'
  kds-surface: '#111827'
  kds-border: '#1e293b'
  kds-text: '#f8fafc'
typography:
  font-sans: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif"
  font-mono: "'JetBrains Mono', 'Consolas', monospace"
  kpi-xl: 32px / 700
  heading-lg: 22px / 700
  heading-md: 17px / 600
  body-md: 14px / 400
  label-sm: 12px / 600
touch:
  min-target-px: 44
  pos-row-min-height: 52
radii:
  card: 12px
  control: 8px
  badge: 9999px
---

# Operational Calm — Billium Desktop Design System

Design system for **Billium** POS and Kitchen Display System (KDS), derived from `PRODUCT_RELEASE_PLAN.md` Section 3.

## 1. Design Principles

1. **Calm, High-Contrast Operational UI**: Avoid noisy dashboard chrome during rush hours. Keep primary order totals and Checkout actions pinned and high-contrast.
2. **Desktop + Touch Ergonomics**: Every clickable button, stepper, and tab meets a minimum `44px` hit target at `1366×768` and `1024×768` so cashiers can switch seamlessly between mouse, keyboard (`Enter`, `ArrowUp/Down`, `F9`), and touch screens.
3. **Readable Currency & Numbers**: Tabular numerals (`font-variant-numeric: tabular-nums`) for all `₹` amounts, receipt IDs, quantities, and timers.
4. **Never Color-Only Status**: Trial/Demo banners, KDS urgency timers (`ON TIME`, `ATTENTION`, `OVERDUE`), and payment badges (`Cash`, `Online`) always combine color with clear text labels and icons.
5. **Two Purpose-Built Themes**:
   - **Light Operational Theme** for POS, Menu, History, Reports, and Settings (high legibility under bright counter lighting).
   - **Dark Kitchen Theme** (`#0b1120` canvas) for the dedicated full-screen KDS window for distance reading in kitchen environments.

## 2. Shell Layout Rules

- **Left Navigation Rail (`220px` desktop, `72px` compact `<1024px`)**:
  - Brand mark (`Billium`), active business identity, primary views (`Dashboard`, `POS`, `Menu`, `History`, `Report`, `Settings`, `Help`), and quick launch for `Open KDS Window`.
- **Top Status Bar (`56px`)**:
  - Active screen title, Shift status pill, Demo/Trial/Licensed badge, current date/time, and operator quick actions.
- **POS Split View**:
  - Left column (`~62%`): Search bar (`Search by name, category, or #index + Enter`), category filter pills / collapsible sections, and item rows with variant picker, `-/+` stepper, and `Add`.
  - Right column (`~38%`, pinned): Order header (`Hold Order`, `Held (N)`, `Clear`), Customer/Table, Discount %, Payment (`Cash`/`Online`), scrollable cart list, and fixed bottom summary (`Subtotal`, `Discount`, `Total`, `Send to Kitchen`, `Checkout`).

## 3. Target Viewport Breakpoints

- `1366×768` — Primary Windows POS laptop/terminal target (all reference `screen.png` captures use this size).
- `1024×768` — Minimum desktop POS terminal (`compact` left rail).
- `1920×1080` — Large counter monitor / KDS wall display.
- `768×1024` — Portrait touch terminal.
