# Super Shop: Printer আর Scanner setup

এই guide দেখায় দোকানের counter computer-এ barcode scanner, receipt printer, cash drawer আর barcode label printer কীভাবে লাগাবেন।

সব setup হয় অ্যাপের **Settings → Printers & scanner** page থেকে।

> **প্রতিটা counter PC-তে আলাদা করে setup করতে হবে।** এই setting server-এ না, সেই computer-এর browser-এ save থাকে। একটা PC-তে setup করলে অন্য PC-তে আসবে না। Browser-এর data (cache/cookies) মুছে ফেললে আবার setup করতে হবে।

## সংক্ষেপে

| Device | কী লাগবে | কোথায় test করবেন |
|---|---|---|
| USB barcode scanner | শুধু লাগিয়ে দিন | Printers & scanner → scan test box |
| Receipt printer | Printer driver (ভালো হয় QZ Tray-ও) | **Print a test receipt** |
| Cash drawer | Receipt printer-এ তার + QZ Tray | **Test cash drawer** |
| Barcode label printer | Printer driver + QZ Tray | **Print a test label** |

---

## 1. Barcode scanner

বেশিরভাগ USB scanner keyboard-এর মতো কাজ করে। কোনো driver বা software install করতে হয় না।

### Setup
1. Scanner-টা computer-এর USB port-এ লাগান।
2. অ্যাপে **Settings → Printers & scanner** খুলুন।
3. নিচের **Barcode scanner** অংশের test box-এ যেকোনো product-এর barcode scan করুন।
4. Code দেখালে আর scanner হিসেবে চিনলে কাজ শেষ। POS-এ scan করলেই product bill-এ যোগ হবে।

### সমস্যা হলে

| সমস্যা | সমাধান |
|---|---|
| **"No Enter key followed"** দেখায় | Scanner code পাঠাচ্ছে, কিন্তু শেষে Enter পাঠাচ্ছে না। Scanner-এর manual-এ **"Add Enter / CR suffix"** নামের setup barcode আছে, সেটা scan করুন। |
| Scan করলে কিছুই আসে না | অন্য USB port-এ লাগান। Notepad-এ scan করে দেখুন লেখা আসে কিনা; না এলে scanner বা তারে সমস্যা। |
| ভুল অক্ষর আসে (সংখ্যার জায়গায় চিহ্ন) | Computer-এর keyboard language **English (US)** করুন। |
| অ্যাপ scan-কে মানুষের typing ভাবে | পুরনো বা ধীর scanner হলে এমন হয়। **"Time between keys (ms)"** বাড়ান, যেমন 40 থেকে 80। |
| ছোট barcode চেনে না | **"Shortest barcode"** কমান (default 4)। |

### Wireless বা Bluetooth scanner
- **Wireless (USB receiver সহ):** receiver-টা USB-তে লাগান, তারপর USB scanner-এর মতোই।
- **Bluetooth:** computer-এর Bluetooth setting থেকে pair করুন।
- দুই ক্ষেত্রেই scanner **HID / keyboard mode**-এ থাকতে হবে। Manual-এ এর setup barcode থাকে।

### অন্যান্য setting
- **Beep when a barcode is not found:** অচেনা barcode scan করলে beep দেয়। চালু রাখাই ভালো।

---

## 2. Receipt printer

Receipt print করার দুটো উপায় আছে।

### উপায় ১: কোনো extra software ছাড়া (browser দিয়ে)
1. Printer-এর driver install করুন (printer-এর CD-তে বা company-র website-এ পাবেন)।
2. Computer-এর setting থেকে এই printer-কে **default printer** করুন।
3. এখন বিক্রির পর browser-এর print window খুলবে, **Print** চাপুন।

**অসুবিধা:** প্রতিবার print window আসে, আর cash drawer খোলে না।

### উপায় ২: QZ Tray দিয়ে (সুপারিশ করা)
QZ Tray থাকলে কোনো window ছাড়া সরাসরি print হয়, আর cash drawer-ও খোলে।

1. Printer-এর driver install করুন।
2. **https://qz.io/download** থেকে **QZ Tray** download করে install করুন।
3. QZ Tray চালু করুন। Menu bar বা system tray-তে QZ-এর icon দেখাবে। Computer চালু হলে যেন নিজে চালু হয়, সেটা QZ-এর setting-এ চালু রাখুন।
4. অ্যাপে **Settings → Printers & scanner** খুলুন।
5. **Receipt printer** list থেকে আপনার printer বেছে নিন।
6. **Paper** সেট করুন: printer-এর কাগজ অনুযায়ী **58mm** বা **80mm** (সাধারণ printer হলে **A4**)।
7. **Print a test receipt** চাপুন।
8. প্রথমবার QZ Tray একটা permission popup দেখাবে। **"Remember this decision"**-এ টিক দিয়ে **Allow** চাপুন। এরপর আর জিজ্ঞেস করবে না।

### Receipt-এর অন্যান্য setting

| Setting | কাজ |
|---|---|
| **Copies** | প্রতিটা receipt কয় কপি print হবে (1–5)। |
| **Print after every sale** | চালু থাকলে প্রতিটা বিক্রির পর নিজে print হয়। বন্ধ থাকলে শুধু POS-এর **Reprint last** চাপলে print হয়। |
| **Print the shop logo** | Receipt-এর উপরে দোকানের logo। Logo upload করতে হয় **Settings → Company** থেকে। |

### সমস্যা হলে

| সমস্যা | সমাধান |
|---|---|
| Printer list খালি, বা "QZ Tray is not running" | QZ Tray চালু আছে কিনা দেখুন, তারপর page reload করুন। |
| Printer list-এ আমার printer নেই | Driver ঠিকমতো install হয়নি। Computer-এর printer setting-এ printer-টা দেখায় কিনা দেখুন। |
| Receipt-এর লেখা কাটা বা খুব ছোট | **Paper** setting আপনার কাগজের মাপের সাথে মেলান (58mm বা 80mm)। |
| Permission popup বারবার আসে | Popup-এ **"Remember this decision"**-এ টিক দিয়ে Allow করুন। |

---

## 3. Cash drawer

Cash drawer computer-এ না, **receipt printer-এর সাথে** লাগে। Printer-ই drawer খোলার signal পাঠায়।

1. Drawer-এর তার (RJ11, দেখতে phone-এর তারের মতো) receipt printer-এর পেছনের **DK** বা **Cash drawer** port-এ লাগান।
2. QZ Tray লাগবে (উপরের "উপায় ২")।
3. **Settings → Printers & scanner**-এ **Open the cash drawer on cash sales** চালু করুন।
4. **Test cash drawer** চাপুন। Drawer খুললে কাজ শেষ।

এরপর cash-এ বিক্রি হলে drawer নিজে খুলবে।

**Drawer না খুললে:** তার ঠিক port-এ লাগানো আছে কিনা দেখুন, আর Receipt printer হিসেবে সঠিক printer বাছা আছে কিনা দেখুন। কিছু printer-এ drawer-এর জন্য আলাদা setting থাকে; printer-এর manual দেখুন।

---

## 4. Barcode label printer (product-এ লাগানোর sticker)

1. Label printer-এর driver install করুন।
2. QZ Tray install করে চালু রাখুন (উপরের "উপায় ২")।
3. **Settings → Printers & scanner**-এ **Barcode label printer** list থেকে printer বেছে নিন।
4. Sticker-এর মাপ দিন: **Label width (mm)** আর **Label height (mm)**, যেমন **38 × 25**। মাপটা sticker roll-এর box-এ লেখা থাকে।
5. দরকারমতো **Show product name** আর **Show price** চালু বা বন্ধ করুন।
6. **Print a test label** চাপুন।

### Product-এর label print করা
- **Products** page-এ একটা product-এর পাশের barcode icon (**Print label**) চাপুন। কপির সংখ্যা শুরুতে সেই product-এর stock-এর সমান থাকে (সর্বোচ্চ 100), দরকার হলে বদলান।
- একসাথে অনেক product-এর জন্য page-এর উপরের **Print labels** button চাপুন, product খুঁজে যোগ করুন, আর প্রতিটার কয় কপি লাগবে সেটা দিন।

**Label ছোট-বড় বা বাঁকা হলে:** width আর height আবার মেপে ঠিক করুন। Printer-এর নিজের setting-এ (driver-এ) কাগজের মাপও একই রাখুন।

---

## 5. নতুন counter PC সাজানোর checklist

- [ ] Chrome install করা আছে, আর অ্যাপ খুলছে।
- [ ] Scanner লাগিয়ে test box-এ scan করে দেখেছি।
- [ ] Receipt printer-এর driver install করেছি।
- [ ] QZ Tray install করে চালু রেখেছি (computer চালু হলে নিজে চালু হয়)।
- [ ] Receipt printer আর paper size বেছে test receipt print করেছি।
- [ ] QZ-এর popup-এ "Remember this decision" দিয়ে Allow করেছি।
- [ ] Cash drawer থাকলে test করেছি।
- [ ] Label printer থাকলে test label print করেছি।

---

## Technical note (developer-দের জন্য)

- Device-এর setting browser-এর `localStorage`-এ `supershop-devices` key-তে থাকে (`frontend/src/stores/devices.ts`)।
- Printing-এর code আছে `frontend/src/lib/printing.ts`-এ। QZ Tray না থাকলে অ্যাপ নিজে browser-এর print window-এ চলে যায়।
- QZ Tray প্রতিটা PC-তে একবার permission চায়, কারণ অ্যাপটা QZ-এর certificate দিয়ে sign করা না। Popup একেবারে বন্ধ করতে চাইলে QZ থেকে signing certificate কিনে `printing.ts`-এর `qzConnect()`-এ certificate আর signature যোগ করতে হবে।
- Cash drawer খোলে ESC/POS command `ESC p 0 25 250` দিয়ে, যেটা বেশিরভাগ thermal printer বোঝে।
