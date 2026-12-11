# Super Shop — Development Guide

Requirements: [SRS (online doc)](https://claude.ai/artifact/H3Jpnc55zx6WwqiAVudb5J). The local `SRS.md` is an older copy; the online doc is the source of truth.

## Structure

```
supershop/
├── backend/    Laravel 13 REST API (Sanctum token auth, spatie/laravel-permission)
├── frontend/   React 19 + Vite + TypeScript + Tailwind CSS 4
├── SRS.md
└── DEVELOPMENT.md
```

## Running locally

```bash
# Backend: http://127.0.0.1:8000
cd backend
composer install
cp .env.example .env && php artisan key:generate   # first time only
php artisan migrate --seed
php artisan serve

# Frontend: http://localhost:5173
cd frontend
npm install
npm run dev
```

Default login after seeding: `admin@supershop.test` / `password`. Change it before production.

### Database

Development uses SQLite (`backend/database/database.sqlite`). To switch to MySQL:

```bash
brew services start mysql
mysql -uroot -e "CREATE DATABASE supershop CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
```

Then set these in `backend/.env` and run `php artisan migrate:fresh --seed`:

```
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=supershop
DB_USERNAME=root
DB_PASSWORD=
```

## Conventions

**API**
- All endpoints live under `/api/v1`, use JSON, and require a `Authorization: Bearer <token>` header (except login).
- List endpoints accept `search`, `sort` (`name` or `-name` for descending), `page`, `per_page` (10/25/50/100) and module filters (`category_id`, `status`, ...).
- Search, filters, sorting and pagination all run on the server (`search`, filter params, `sort=-col`, `page`, `per_page`); the browser only keeps them in the URL.
- Export (CMN-03), all on the server: `GET /api/v1/<module>/export?format=xlsx|pdf|csv` applies the same search and filters, writes the file to `storage/app/private/exports/<user>/<uuid>/`, records it in `export_files`, and answers `{ data: { file_name, rows, size, download_url } }`. The browser then downloads from `download_url`, a relative signed link valid for 30 minutes (`GET /api/v1/exports/{id}/download`, no token needed; a changed link gets 403). `GET /api/v1/exports` lists the user's files from the last 7 days (the Download menu shows them as "Recent downloads"); `php artisan exports:prune` (scheduled daily at 03:00) deletes older files. Reports use the same flow with `?format=`.
- Validation errors: HTTP 422 `{ message, errors: { field: [..] } }`. Missing permission: HTTP 403.
- Permissions are named `<module>.<action>`, for example `products.view`, `products.create`, `products.export`, plus special ones such as `products.change_price`.
- Money is `decimal(12,2)` and quantity is `decimal(12,3)`. Never use float.
- Records that other data points to are never hard-deleted. They are set to inactive.

**Backend layout**
- `app/Http/Controllers/Api/V1/*Controller.php`: one controller per module
- `app/Http/Requests/*Request.php`: validation
- `app/Concerns/ListsRecords.php`: shared search, filter, sort, paginate, list totals, and export to a stored xlsx/pdf/csv file
- `database/seeders/PermissionSeeder.php`: the single list of all permissions and default roles

**Frontend layout**
- `src/lib/api.ts`: axios client with the token
- `src/stores/auth.ts`: logged-in user and permissions (`can('products.create')`)
- `src/components/`: shared UI (DataTable, Modal, form fields)
- `src/pages/<module>/`: one folder per module

## Progress

SRS requirement IDs are in brackets.

### Phase 1: Foundation
- [x] Project scaffolding (Laravel API + React)
- [x] Auth: login with email or phone, logout, current user with permissions, login rate limit [AUTH-01]
- [x] Users, roles and the permission matrix; only an Admin can grant the Admin role [AUTH-02..05]
- [x] Settings: company and logo, currency, date-time, decimal, invoice, stock, POS, backup [SET-01..06]
- [x] Units, with an optional base unit and conversion (1 box = 12 pcs) [UNT-01..03]
- [x] Categories (optional picture) and subcategories; in-use records are turned off, not deleted [CAT-01..04]
- [x] Products: description, picture, cost and sale price, margin, price history, auto barcode and SKU, stock status [PRD-01..06]
- [x] Extra pack barcodes (carton of 24) [PRD-08]; import from Excel/CSV with template [PRD-07]
- [x] Shared list features: search, filter, sort, pagination, state kept in the URL [CMN-01..06]
- [x] Export as Excel (.xlsx), PDF (Bangla-capable FreeSerif) and CSV, built and stored on the server, downloaded by signed link, recent files listed [CMN-03]
- [x] Frontend: login, layout, permission-aware menu
- [x] Frontend: dashboard, units, categories, subcategories, products, settings, staff and roles pages

### Phase 2: Purchase and stock
- [x] Suppliers, ledger with running balance, payments spread over the oldest unpaid purchases [SUP-01..03, PAY-06]
- [x] Purchase: one supplier, many products, purchase unit converted to the base unit, discount/transport spread into landed cost, saved = stock added [PUR-01..06, UNT-02]
- [x] Weighted average or last-purchase cost; price history with source "purchase" [PUR-06, PRD-05]
- [x] Purchase edit/delete only by Admin and only while its batches are untouched [PUR-07]; purchase return [PUR-08]
- [x] Product batches with batch no., mfg and expiry date [EXY-01, EXY-02]
- [x] Stock movements for every change; stock correction with reason; stock and expiry lists [INV-01..05]
- [x] Waste valued at batch cost, photo, one-click waste of an expired batch [WST-01..04]
- [x] Frontend: suppliers (+ledger, pay), customers (+ledger, collect due), purchases (new/edit/detail/return), purchase returns, stock (current, batches & expiry, history, corrections), waste, promo codes
- [x] Frontend: product import modal, barcode label printing, extra barcodes and batch list on the product form

### Phase 3: POS
- [x] Scan (main or pack barcode), search, FEFO batch choice that skips expired stock, negative stock per setting [POS-01..06, EXY-03, EXY-04, INV-06]
- [x] Line and bill discount with cashier limit, VAT per product, rounding [POS-05, POS-06, SET-04]
- [x] Promo codes: percent/fixed, cap, minimum bill, dates, limits, whole bill/category/product [PRM-01..05]
- [x] Split payment, change from cash only, transaction ID, due sale for known customers with due limit, due collection [PAY-01..05]
- [x] Invoice numbers INV-YYYYMMDD-0001 [PRN-07]; reprint flag [PRN-05]
- [x] Sale return into the original batches (refund clears due first), void with reason (manager), shifts with expected vs counted cash [POS-10..12]
- [x] Frontend POS screen: always-focused scan box + scanner detection anywhere on the page, pack barcodes, name search, cart with decimal qty, line/bill discount, promo, live server totals, customer pick/quick add, split payment with change/due, hold/resume bills, shortcuts F1/F2/F4/F8/F9/Esc, shift open/close, reprint last [POS-01..12]
- [x] Frontend: sales list and bill detail (reprint, return, cancel), return by scanning the receipt, customer returns, shifts
- [x] Printing: 80/58 mm and A4 receipt with invoice barcode and REPRINT/CANCELLED stamp, return slip, silent printing through QZ Tray with browser-print fallback, cash drawer pulse [PRN-01..06]
- [x] Printers & scanner page per counter PC: receipt/label printer, paper, copies, label size, scanner speed test [PRS-01..07]

### Phase 4: Expense and reports
- [x] Expense categories and expenses with receipt upload [EXP-01..03]
- [x] Reports RPT-01..13 with date filters and Excel/PDF/CSV; dashboard [DSH-01]
- [x] Frontend: expenses + categories, reports page (11 reports, charts, downloads), dashboard (today, alerts, 7-day chart, best sellers, latest bills)

### Phase 5: Hardening
- [x] Backup (daily schedule + manual), download, upload, restore with automatic safety backup [SET-07]
- [x] Activity (audit) log: price, stock, waste, void, roles, users, settings, purchases [AUTH-06]
- [x] Frontend: activity log, settings tabs for counter & payment methods and backup (make, download, upload, restore)
- [x] Deployment guide: see [DEPLOYMENT.md](DEPLOYMENT.md)

## Tests

```bash
cd backend && php artisan test        # 34 API tests (TradingFlowTest covers purchase → sale → return → reports)
cd frontend && npm run lint && npm run build
```

## Open decisions
- Development uses SQLite until MySQL is started (see Database above).
- The UI is English for now; Bangla can be added with i18n later.
- Laravel Boost (the dev helper that `backend/CLAUDE.md` asks for) is not installed: its dependency `laravel/mcp` has open security advisories, so Composer blocks it. Retry `composer require laravel/boost --dev` once a fixed version is out.
