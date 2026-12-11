# Super Shop Management System — SRS

**তারিখ:** 2026-12-10 · **Version:** 1.0 (Draft)

এই সিস্টেম একটি সুপার শপের বিক্রয় (POS), স্টক, ক্রয়, খরচ ও হিসাব এক জায়গায় পরিচালনা করবে। দিন বা মাস শেষে লাভ-ক্ষতিসহ সব রিপোর্ট এক ক্লিকে পাওয়া যাবে।

---

## ১. ভূমিকা

**উদ্দেশ্য:** এই SRS (Software Requirements Specification) ডেভেলপার, ডিজাইনার ও দোকান মালিকের জন্য লেখা। কী বানানো হবে এবং কীভাবে কাজ করবে, এটি তার চুক্তিপত্র।

**Scope (এই সংস্করণে যা থাকবে):**

- Product, Category ও Subcategory ব্যবস্থাপনা (subcategory দেওয়া বাধ্যতামূলক নয়)
- Inventory বা স্টক ট্র্যাকিং, low-stock সতর্কতা
- POS: barcode scan করে cart-এ পণ্য যোগ, discount, VAT, একাধিক payment method
- Invoice সরাসরি thermal বা receipt printer-এ প্রিন্ট
- Supplier ও Purchase (ক্রয়) ব্যবস্থাপনা, supplier-এর বকেয়া
- Expense (খরচ) ব্যবস্থাপনা
- রিপোর্ট: best selling, top product, profit/loss, monthly sale, supplier, purchase

**Scope-এর বাইরে (পরের ধাপে):** e-commerce বা online order, multi-branch sync, loyalty points, HR/payroll, পূর্ণ accounting ledger (double-entry)।

**সংজ্ঞা:**

| শব্দ | অর্থ |
| --- | --- |
| POS | Point of Sale, কাউন্টারে বিক্রয়ের স্ক্রিন |
| SKU | প্রতিটি পণ্যের অনন্য কোড |
| Barcode | পণ্যের গায়ে থাকা EAN-13 বা Code-128 কোড, scanner দিয়ে পড়া হয় |
| COGS | Cost of Goods Sold, বিক্রিত পণ্যের ক্রয়মূল্য |
| Gross Profit | Net Sales − COGS |
| Net Profit | Gross Profit − Expense |
| Due | বাকি বা বকেয়া টাকা |

---

## ২. সামগ্রিক বিবরণ

সিস্টেমে তিন ধরনের user থাকবে। প্রত্যেকে শুধু নিজের অনুমতি পাওয়া মডিউল দেখবে (role-based access)।

| Role | কী করতে পারবে | কী পারবে না |
| --- | --- | --- |
| Admin / Owner | সব মডিউল, user তৈরি, settings, সব রিপোর্ট, profit/loss | — |
| Manager | Product, category, purchase, supplier, expense, inventory adjust, রিপোর্ট | User ও settings পরিবর্তন; profit দেখা (ঐচ্ছিক) |
| Cashier | শুধু POS, নিজের বিক্রয়ের তালিকা, invoice reprint, দিনের cash closing | দাম পরিবর্তন, ক্রয়মূল্য দেখা, রিপোর্ট |

**Operating environment:**

- Web application: Chrome বা Edge ব্রাউজারে চলবে (Windows PC কাউন্টারে)
- Hardware: USB বা Bluetooth barcode scanner (keyboard-wedge mode), 80mm বা 58mm thermal receipt printer, ঐচ্ছিক cash drawer (printer-এর সাথে যুক্ত)
- ইন্টারনেট চলে গেলেও POS চালু রাখার ক্ষমতা কাম্য (অধ্যায় ৭ দেখুন)

**Assumptions:**

- একটি দোকান (single branch), একটি মুদ্রা: বাংলাদেশি টাকা (৳)
- পণ্যে সাধারণত barcode থাকে; না থাকলে সিস্টেম নিজেই barcode তৈরি ও label প্রিন্ট করবে
- ওজনে বিক্রি হওয়া পণ্য (চাল, ডাল, সবজি) kg বা gm এককে দশমিক পরিমাণে বিক্রি হবে
- ইন্টারফেস বাংলা ও ইংরেজি দুই ভাষায় (ঐচ্ছিক, অধ্যায় ৯)

---

## ৩. Functional Requirements

প্রতিটি requirement-এর একটি ID আছে, যাতে development ও testing-এ রেফার করা যায়। Priority: **M** = Must (প্রথম release-এ লাগবেই), **S** = Should, **C** = Could।

### ৩.১ Authentication ও User Management

| ID | Requirement | Priority |
| --- | --- | --- |
| AUTH-01 | Username/phone ও password দিয়ে login; password hash করে সংরক্ষণ | M |
| AUTH-02 | Admin user তৈরি, role নির্ধারণ, active/inactive করতে পারবে | M |
| AUTH-03 | প্রতিটি role-এর permission অনুযায়ী menu ও API সীমাবদ্ধ | M |
| AUTH-04 | গুরুত্বপূর্ণ কাজের audit log (কে, কখন, কী পরিবর্তন করেছে: দাম, স্টক adjust, sale void) | S |

### ৩.২ Category ও Subcategory

| ID | Requirement | Priority |
| --- | --- | --- |
| CAT-01 | Category তৈরি, সম্পাদনা, নিষ্ক্রিয় করা (নাম, ঐচ্ছিক ছবি) | M |
| CAT-02 | Subcategory একটি category-র অধীনে থাকবে | M |
| CAT-03 | Product-এ subcategory **বাধ্যতামূলক নয়**; শুধু category দিলেই চলবে | M |
| CAT-04 | যে category-তে product আছে তা delete করা যাবে না, শুধু inactive করা যাবে | M |

### ৩.৩ Product

| ID | Requirement | Priority |
| --- | --- | --- |
| PRD-01 | Product field: নাম, SKU, barcode, category, subcategory (ঐচ্ছিক), brand, unit (pcs/kg/ltr/box), ক্রয়মূল্য, বিক্রয়মূল্য, VAT %, reorder level, ছবি, status | M |
| PRD-02 | Barcode অনন্য (unique) হবে; ডুপ্লিকেট হলে সতর্কবার্তা | M |
| PRD-03 | Barcode না থাকলে সিস্টেম auto-generate করবে ও barcode label প্রিন্ট করা যাবে | S |
| PRD-04 | নাম, SKU বা barcode দিয়ে দ্রুত search; category দিয়ে filter | M |
| PRD-05 | Excel/CSV থেকে একসাথে অনেক product import | S |
| PRD-06 | একই পণ্যের একাধিক barcode (যেমন single pack ও carton) | C |
| PRD-07 | Expiry date ও batch ট্র্যাকিং (দুধ, ওষুধ জাতীয় পণ্যে) | C |

### ৩.৪ Inventory (স্টক)

| ID | Requirement | Priority |
| --- | --- | --- |
| INV-01 | Purchase receive হলে স্টক স্বয়ংক্রিয়ভাবে বাড়বে, sale হলে কমবে, sale return হলে বাড়বে | M |
| INV-02 | প্রতিটি স্টক পরিবর্তন `stock_movements` টেবিলে লেখা থাকবে (কারণ, reference, পরিমাণ, তারিখ, user) | M |
| INV-03 | Stock adjustment: নষ্ট, হারানো, মেয়াদোত্তীর্ণ বা গণনার পার্থক্যের জন্য, কারণসহ | M |
| INV-04 | Reorder level-এর নিচে নামলে low-stock তালিকা ও dashboard-এ সতর্কতা | M |
| INV-05 | Current stock report: পরিমাণ ও মোট স্টক মূল্য (ক্রয়মূল্যে) | M |
| INV-06 | স্টক শূন্য হলে POS-এ বিক্রি আটকাবে, অথবা setting অনুযায়ী negative stock অনুমোদন | S |

### ৩.৫ POS (বিক্রয়)

| ID | Requirement | Priority |
| --- | --- | --- |
| POS-01 | Barcode scan করলে পণ্য সঙ্গে সঙ্গে cart-এ যোগ হবে (cursor সবসময় scan field-এ থাকবে) | M |
| POS-02 | একই পণ্য আবার scan করলে নতুন লাইন নয়, quantity ১ বাড়বে | M |
| POS-03 | Barcode না মিললে শব্দসহ সতর্কবার্তা; নাম লিখে search করে যোগ করার বিকল্প | M |
| POS-04 | Cart-এ quantity পরিবর্তন, লাইন মুছে ফেলা, ওজনের পণ্যে দশমিক quantity | M |
| POS-05 | লাইন-ভিত্তিক ও পুরো বিলে discount (টাকা বা %); cashier-এর সর্বোচ্চ discount সীমা setting-এ | M |
| POS-06 | VAT হিসাব (product-ভিত্তিক %) ও subtotal, discount, VAT, grand total দেখানো | M |
| POS-07 | Customer ঐচ্ছিক: walk-in customer ডিফল্ট; নাম ও ফোন দিয়ে customer যোগ | S |
| POS-08 | Hold / resume bill: একাধিক customer একসাথে সামলাতে | S |
| POS-09 | Keyboard shortcut: F2 payment, F4 hold, F8 discount, Esc cancel ইত্যাদি | S |
| POS-10 | Sale return / refund: invoice নম্বর দিয়ে খুঁজে নির্দিষ্ট পণ্য ফেরত, স্টক ফেরত | M |
| POS-11 | Sale void শুধু Manager/Admin অনুমতি দিয়ে করতে পারবে | S |
| POS-12 | দিনের শুরুতে opening cash ও শেষে closing cash (cash register shift) | S |

### ৩.৬ Payment

| ID | Requirement | Priority |
| --- | --- | --- |
| PAY-01 | Payment method: Cash, Card, Mobile Banking (bKash/Nagad/Rocket); method তালিকা setting থেকে বাড়ানো যাবে | M |
| PAY-02 | Split payment: একটি বিল একাধিক method-এ পরিশোধ (যেমন ৫০০ cash + ৩০০ bKash) | M |
| PAY-03 | Cash-এ প্রাপ্ত টাকা লিখলে ফেরত (change) স্বয়ংক্রিয়ভাবে দেখাবে | M |
| PAY-04 | Mobile banking বা card-এ transaction ID লেখার ঘর | S |
| PAY-05 | পরিচিত customer-কে বাকিতে বিক্রি (due) ও পরে due collection | S |
| PAY-06 | Supplier-কে payment (purchase-এর বিপরীতে, আংশিক বা সম্পূর্ণ) | M |

### ৩.৭ Invoice ও Printing

| ID | Requirement | Priority |
| --- | --- | --- |
| PRN-01 | Payment সম্পন্ন হলে invoice স্বয়ংক্রিয়ভাবে printer-এ প্রিন্ট হবে, preview ছাড়াই (direct print) | M |
| PRN-02 | Invoice-এ থাকবে: দোকানের নাম, ঠিকানা, ফোন, BIN/VAT নম্বর, invoice নম্বর, তারিখ-সময়, cashier, পণ্যের তালিকা, discount, VAT, total, payment method, paid, change, ধন্যবাদ বার্তা | M |
| PRN-03 | 80mm ও 58mm receipt layout; A4 invoice layout ঐচ্ছিক | M |
| PRN-04 | Invoice-এ barcode বা QR code (invoice নম্বর), return-এর সময় scan করার জন্য | S |
| PRN-05 | পুরনো invoice reprint ("Reprint" ছাপ সহ) | M |
| PRN-06 | Print শেষে cash drawer খুলবে (ESC/POS command) | C |
| PRN-07 | Invoice নম্বর ক্রমিক ও অনন্য, যেমন `INV-20261210-0001` | M |

### ৩.৮ Supplier

| ID | Requirement | Priority |
| --- | --- | --- |
| SUP-01 | Supplier তৈরি ও সম্পাদনা: নাম, কোম্পানি, ফোন, ঠিকানা, opening balance | M |
| SUP-02 | Supplier ledger: মোট ক্রয়, মোট পরিশোধ, বর্তমান বকেয়া | M |
| SUP-03 | যে supplier-এর লেনদেন আছে তা delete নয়, শুধু inactive | M |

### ৩.৯ Purchase (ক্রয়)

| ID | Requirement | Priority |
| --- | --- | --- |
| PUR-01 | Purchase entry: supplier, তারিখ, supplier invoice নম্বর, পণ্য (scan বা search), পরিমাণ, ক্রয়মূল্য | M |
| PUR-02 | Discount, পরিবহন খরচ ও অন্যান্য খরচ যোগ; মোট, paid, due হিসাব | M |
| PUR-03 | Purchase save হলে স্টক বাড়বে ও product-এর ক্রয়মূল্য আপডেট হবে (weighted average cost) | M |
| PUR-04 | Purchase return: supplier-কে পণ্য ফেরত, স্টক কমবে, supplier due কমবে | S |
| PUR-05 | Purchase Order (অর্ডার দেওয়া, পরে receive করা) | C |

### ৩.১০ Expense (খরচ)

| ID | Requirement | Priority |
| --- | --- | --- |
| EXP-01 | Expense category: ভাড়া, বিদ্যুৎ বিল, বেতন, পরিবহন, অন্যান্য (setting থেকে বাড়ানো যাবে) | M |
| EXP-02 | Expense entry: তারিখ, category, পরিমাণ, payment method, নোট, ঐচ্ছিক রসিদের ছবি | M |
| EXP-03 | তারিখ ও category দিয়ে expense তালিকা filter | M |

### ৩.১১ Dashboard ও Settings

| ID | Requirement | Priority |
| --- | --- | --- |
| DSH-01 | Dashboard: আজকের বিক্রয়, বিলের সংখ্যা, আজকের লাভ, low-stock সংখ্যা, supplier due, শেষ ৭ দিনের বিক্রয় chart | M |
| SET-01 | দোকানের তথ্য, logo, VAT নম্বর, invoice footer, printer size, মুদ্রা | M |
| SET-02 | Database backup (দৈনিক স্বয়ংক্রিয়) ও restore | M |

---

## ৪. Reports

সব রিপোর্টে তারিখের পরিসর (আজ, গতকাল, এই সপ্তাহ, এই মাস, custom) filter থাকবে। সব রিপোর্ট PDF ও Excel-এ export ও print করা যাবে।

| ID | Report | কী দেখাবে | মূল হিসাব |
| --- | --- | --- | --- |
| RPT-01 | Daily / Sales Report | প্রতিটি invoice, cashier, payment method অনুযায়ী মোট | Σ grand_total − returns |
| RPT-02 | Monthly Sale Report | মাসের প্রতিদিনের বিক্রয়, মোট, গড়; বছরের ১২ মাসের তুলনা (bar chart) | দিন বা মাস অনুযায়ী group |
| RPT-03 | Best Selling Product | পরিমাণ (quantity) অনুযায়ী সবচেয়ে বেশি বিক্রিত পণ্য, top 10/20 | Σ qty, return বাদে |
| RPT-04 | Top Product (by revenue/profit) | আয় বা লাভ অনুযায়ী শীর্ষ পণ্য ও category | Σ (qty × price) ও Σ (qty × (price − cost)) |
| RPT-05 | Profit & Loss | Net Sales, COGS, Gross Profit, Expense (category অনুযায়ী), Net Profit | নিচে সূত্র |
| RPT-06 | Purchase Report | তারিখ ও supplier অনুযায়ী ক্রয়, মোট, paid, due | Σ purchase total |
| RPT-07 | Supplier Report | প্রতিটি supplier-এর মোট ক্রয়, পরিশোধ, বকেয়া; ledger বিস্তারিত | opening + purchase − payment − return |
| RPT-08 | Stock Report | বর্তমান স্টক, স্টক মূল্য, low-stock, ধীরে বিক্রি হওয়া পণ্য | qty × avg cost |
| RPT-09 | Expense Report | category ও মাস অনুযায়ী খরচ | Σ amount |
| RPT-10 | Customer Due Report | কোন customer-এর কত বাকি | Σ due − collection |

**Profit & Loss সূত্র:**

```
Net Sales     = মোট বিক্রয় − Sale Discount − Sale Return
COGS          = বিক্রিত প্রতিটি পণ্যের (qty × বিক্রয়ের সময়ের cost price)
Gross Profit  = Net Sales − COGS
Net Profit    = Gross Profit − মোট Expense
```

> গুরুত্বপূর্ণ: বিক্রয়ের মুহূর্তের ক্রয়মূল্য `sale_items.cost_price`-এ সংরক্ষণ করতে হবে। পরে ক্রয়মূল্য বদলালেও পুরনো লাভের হিসাব তাহলে ভুল হবে না।

---

## ৫. Key Workflows

### ৫.১ POS-এ বিক্রয় (barcode থেকে print)

```
Cashier login
   → POS স্ক্রিন (cursor scan field-এ)
   → Barcode scan
        ├─ পণ্য পাওয়া গেছে → cart-এ যোগ / qty +1
        └─ পাওয়া যায়নি   → beep + সতর্কবার্তা → নাম দিয়ে search
   → (প্রয়োজনে) qty পরিবর্তন, discount
   → F2: Payment  → method(s) বাছাই, প্রাপ্ত টাকা → change দেখায়
   → Complete
        → একটি transaction-এ: sale + sale_items + payments save, stock কমানো, stock_movements লেখা
        → Invoice auto print (+ cash drawer খোলা)
        → নতুন খালি cart
```

### ৫.২ Purchase

```
Purchase entry → supplier বাছাই → পণ্য scan/search, qty, cost
   → discount / পরিবহন খরচ → paid amount
   → Save → stock বাড়ে, avg cost আপডেট, supplier due আপডেট
   → পরে Supplier Payment → due কমে
```

### ৫.৩ Sale Return

```
Return স্ক্রিন → invoice নম্বর scan/লিখুন → ফেরতযোগ্য পণ্য ও qty বাছাই
   → refund method → Save → stock ফেরত, return receipt print
```

### ৫.৪ দিন শেষ (Closing)

```
Cashier: Close Shift → সিস্টেমে প্রত্যাশিত cash দেখায় (opening + cash sales − cash refund)
   → গুনে পাওয়া cash লিখুন → পার্থক্য (short/excess) রেকর্ড → closing report print
```

---

## ৬. Data Model (মূল টেবিল)

| Table | মূল field |
| --- | --- |
| users | id, name, phone, password_hash, role, is_active |
| categories | id, name, image, is_active |
| subcategories | id, category_id, name, is_active |
| products | id, name, sku, barcode (unique), category_id, subcategory_id (**nullable**), brand, unit, cost_price (avg), sell_price, vat_percent, reorder_level, stock_qty, image, is_active |
| suppliers | id, name, company, phone, address, opening_balance, is_active |
| customers | id, name, phone, address, opening_due |
| purchases | id, purchase_no, supplier_id, supplier_invoice_no, date, subtotal, discount, other_cost, total, paid, due, created_by |
| purchase_items | id, purchase_id, product_id, qty, unit_cost, line_total |
| sales | id, invoice_no (unique), customer_id (nullable), date_time, subtotal, discount, vat, grand_total, paid, change, due, status (completed/void/returned), cashier_id, shift_id |
| sale_items | id, sale_id, product_id, qty, unit_price, **cost_price**, discount, vat, line_total |
| payments | id, ref_type (sale/purchase/due_collection), ref_id, method, amount, trx_id, date |
| sale_returns / sale_return_items | id, sale_id, date, refund_amount, refund_method / product_id, qty, amount |
| purchase_returns / purchase_return_items | একই কাঠামো, supplier দিকে |
| stock_movements | id, product_id, type (purchase/sale/return/adjust), ref_id, qty_change (+/−), balance_after, date, user_id |
| stock_adjustments | id, product_id, qty_change, reason, note, user_id, date |
| expense_categories | id, name |
| expenses | id, expense_category_id, date, amount, method, note, attachment, created_by |
| shifts | id, cashier_id, opened_at, opening_cash, closed_at, expected_cash, counted_cash, difference |
| settings | key, value |
| audit_logs | id, user_id, action, entity, entity_id, old_value, new_value, created_at |

**সম্পর্ক:** Category 1→N Subcategory; Category/Subcategory 1→N Product; Supplier 1→N Purchase 1→N PurchaseItem; Sale 1→N SaleItem ও 1→N Payment; Product 1→N StockMovement।

**নিয়ম:** টাকার হিসাব `DECIMAL(12,2)`-এ রাখা হবে, float নয়। Quantity `DECIMAL(10,3)` (ওজনের পণ্যের জন্য)।

---

## ৭. Non-Functional Requirements

| ID | বিষয় | Requirement |
| --- | --- | --- |
| NFR-01 | Performance | Barcode scan থেকে cart-এ দেখাতে ≤ 300 ms; invoice save ও print ≤ 2 s; ১০,০০০+ product-এ search ≤ 500 ms |
| NFR-02 | Data integrity | Sale, purchase ও return এক database transaction-এ হবে: হয় সব save, নয়তো কিছুই না |
| NFR-03 | Concurrency | একাধিক কাউন্টার একসাথে বিক্রি করলেও স্টক সঠিক থাকবে (row lock বা atomic update) |
| NFR-04 | Availability | ইন্টারনেট ছাড়া চলার জন্য local network-এ server (desktop বা LAN deployment) সুপারিশ; cloud হলে offline queue |
| NFR-05 | Security | Password hash (bcrypt), role-based API authorization, HTTPS, session timeout |
| NFR-06 | Backup | দৈনিক স্বয়ংক্রিয় backup, অন্তত ৩০ দিনের কপি; এক ক্লিকে restore |
| NFR-07 | Usability | POS সম্পূর্ণ keyboard দিয়ে চালানো যাবে; বড় font ও বোতাম; touch screen সমর্থন |
| NFR-08 | Auditability | Invoice delete করা যাবে না, শুধু void বা return; সব পরিবর্তন audit log-এ |
| NFR-09 | Scalability | ৫ বছরের ডেটা (আনুমানিক ৫ লাখ+ invoice) রিপোর্ট ধীর না করে চলবে (তারিখে index) |

---

## ৮. Tech Stack, Hardware ও Development Phases

### সুপারিশকৃত Tech Stack

| স্তর | বিকল্প ১ (JS full-stack) | বিকল্প ২ (PHP) |
| --- | --- | --- |
| Frontend | React / Next.js + Tailwind | Laravel Blade + Livewire বা Vue |
| Backend | Node.js (NestJS বা Express) | Laravel |
| Database | PostgreSQL বা MySQL | MySQL |
| Desktop wrapper (offline ও direct print) | Electron বা Tauri | — (local server + browser) |
| Printing | ESC/POS (Electron-এ সরাসরি) অথবা QZ Tray (browser থেকে silent print) | QZ Tray |
| Reports export | PDF (server-side), Excel (SheetJS / Laravel Excel) | একই |

**Direct print নোট:** সাধারণ browser `window.print()` সবসময় dialog দেখায়। Dialog ছাড়া সরাসরি print করতে Electron/Tauri app, QZ Tray, অথবা Chrome-এর `--kiosk-printing` mode লাগবে।

**Barcode scanner নোট:** বেশিরভাগ scanner keyboard-এর মতো কাজ করে: কোড টাইপ করে শেষে Enter দেয়। POS-এর input field Enter পেলেই product খুঁজবে, তাই আলাদা driver লাগে না।

### Hardware

- কাউন্টার PC বা POS terminal (৪ GB+ RAM)
- 1D/2D barcode scanner (USB)
- 80mm thermal printer (ESC/POS সমর্থিত, যেমন Xprinter বা Epson TM সিরিজ)
- ঐচ্ছিক: cash drawer, barcode label printer, ওজন মাপার digital scale

### Development Phases

| Phase | মডিউল | আনুমানিক সময় |
| --- | --- | --- |
| ১. Foundation | Auth, roles, settings, category/subcategory, product, barcode | ২ সপ্তাহ |
| ২. Core selling | POS, cart, payment, invoice print, sale return, shift | ৩ সপ্তাহ |
| ৩. Stock ও purchase | Supplier, purchase, purchase return, stock adjustment, stock movements | ২ সপ্তাহ |
| ৪. Expense ও reports | Expense, সব রিপোর্ট, dashboard, export | ২ সপ্তাহ |
| ৫. Hardening | Backup, audit log, testing, offline mode, deployment, training | ১–২ সপ্তাহ |

সময়গুলো একজন full-time ডেভেলপারের অনুমান মাত্র; আসল সময় টিম ও stack-এর উপর নির্ভর করবে।

---

## ৯. Open Questions

শুরু করার আগে এই সিদ্ধান্তগুলো নিতে হবে:

- [ ] একটি দোকান, নাকি ভবিষ্যতে একাধিক branch?
- [ ] Web (cloud) নাকি desktop/LAN (offline-first)? ইন্টারনেট কতটা নির্ভরযোগ্য?
- [ ] কতগুলো কাউন্টার একসাথে চলবে?
- [ ] VAT invoice-এ কোন ফরম্যাট লাগবে (NBR Mushak 6.3 প্রয়োজন কি)?
- [ ] Customer-কে বাকিতে বিক্রি হবে কি?
- [ ] ওজনে বিক্রি হওয়া পণ্যের জন্য digital scale integration লাগবে কি?
- [ ] Expiry/batch ট্র্যাকিং কি প্রথম release-এ দরকার?
- [ ] ইন্টারফেসের ভাষা: শুধু ইংরেজি, শুধু বাংলা, নাকি দুটোই?
- [ ] কোন printer model ব্যবহার হবে (58mm নাকি 80mm)?
- [ ] Profit report Manager দেখতে পারবে কি?
