# Super Shop: Deployment Guide

This guide puts Super Shop on the computer that will serve the shop. The usual setup has one **server PC** (Ubuntu, or Windows with WSL/Laragon) on the shop network. Every **counter PC** opens it in Chrome. The same steps work on a cloud VPS.

```
counter PC (Chrome + QZ Tray) ──┐
counter PC (Chrome + QZ Tray) ──┼── LAN ── server PC: Nginx ─┬─ frontend/dist (React build)
office PC  (Chrome)           ──┘                           ├─ /api, /storage → Laravel (PHP-FPM)
                                                             └─ MySQL 8 / MariaDB
```

## 1. Server requirements

| Item | Version / note |
|---|---|
| PHP | 8.4 with extensions: bcmath, ctype, curl, fileinfo, gd, intl, mbstring, openssl, pdo_mysql, tokenizer, xml, zip |
| Composer | 2.x |
| Node.js | 20+ (only to build the frontend; not needed at run time) |
| MySQL | 8.0+ or MariaDB 10.6+. `mysqldump` and `mysql` must be on the PATH, because backups use them. |
| Nginx | any recent version |
| Disk | 5 GB free to start. Backups and export files grow over time. |

On Ubuntu 24.04:

```bash
sudo add-apt-repository ppa:ondrej/php -y && sudo apt update
sudo apt install -y nginx mysql-server unzip git \
  php8.4-fpm php8.4-cli php8.4-bcmath php8.4-curl php8.4-gd php8.4-intl php8.4-mbstring php8.4-mysql php8.4-xml php8.4-zip
curl -sS https://getcomposer.org/installer | php && sudo mv composer.phar /usr/local/bin/composer
```

## 2. Database

```bash
sudo mysql <<'SQL'
CREATE DATABASE supershop CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'supershop'@'localhost' IDENTIFIED BY 'CHANGE-THIS-PASSWORD';
GRANT ALL PRIVILEGES ON supershop.* TO 'supershop'@'localhost';
FLUSH PRIVILEGES;
SQL
```

## 3. Backend (Laravel API)

Copy the project to `/var/www/supershop` (with git, a zip, or rsync), then:

```bash
cd /var/www/supershop/backend
composer install --no-dev --optimize-autoloader
cp .env.example .env
php artisan key:generate
```

Edit `backend/.env`:

```dotenv
APP_NAME="Super Shop"
APP_ENV=production
APP_DEBUG=false
APP_URL=http://192.168.0.10        # the address counter PCs type in Chrome
APP_TIMEZONE=Asia/Dhaka

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=supershop
DB_USERNAME=supershop
DB_PASSWORD=CHANGE-THIS-PASSWORD

LOG_LEVEL=warning
```

Then create the tables and the first admin. Run the seed only once.

```bash
php artisan migrate --force
php artisan db:seed --force          # roles, permissions, units, expense categories, admin user
php artisan storage:link             # product pictures, logo, receipts
php artisan config:cache && php artisan route:cache && php artisan view:cache

sudo chown -R www-data:www-data storage bootstrap/cache
sudo chmod -R ug+rwx storage bootstrap/cache
```

The time zone in **Settings › Date & time** overrides `APP_TIMEZONE` once it is saved.

### Scheduler (daily backup and export clean-up)

The daily backup (Settings › Backup) and the clean-up of old export files run from Laravel's scheduler. Add one cron line for the web user:

```bash
sudo crontab -u www-data -e
# add:
* * * * * cd /var/www/supershop/backend && php artisan schedule:run >> /dev/null 2>&1
```

Check it with `php artisan schedule:list`. The app uses no queue worker.

## 4. Frontend (React)

Build it on the server, or on any PC and copy `frontend/dist` over:

```bash
cd /var/www/supershop/frontend
npm ci
npm run build          # writes frontend/dist
```

The app calls the API at `/api/v1` on the same address, so no API URL setting is needed.

## 5. Nginx

`/etc/nginx/sites-available/supershop`:

```nginx
server {
    listen 80;
    server_name _;                      # or shop.example.com
    client_max_body_size 520M;          # backup upload limit; product import needs only 10M

    root /var/www/supershop/frontend/dist;
    index index.html;

    # Laravel API
    location /api/ {
        root /var/www/supershop/backend/public;
        try_files $uri /index.php?$query_string;
    }

    # Uploaded pictures (product images, logo, expense receipts)
    location /storage/ {
        alias /var/www/supershop/backend/public/storage/;
        expires 7d;
    }

    location = /index.php {
        root /var/www/supershop/backend/public;
        fastcgi_pass unix:/run/php/php8.4-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $document_root/index.php;
        include fastcgi_params;
        fastcgi_read_timeout 600;       # large backups and restores
    }

    # React app: every other path loads index.html
    location / {
        try_files $uri /index.html;
    }

    location ~ /\.(?!well-known) { deny all; }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/supershop /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Also raise PHP's upload limits in `/etc/php/8.4/fpm/php.ini` (`upload_max_filesize = 512M`, `post_max_size = 520M`), then run `sudo systemctl restart php8.4-fpm`.

### HTTPS (for a VPS or a public domain)

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d shop.example.com
```

Then set `APP_URL=https://shop.example.com` and run `php artisan config:cache`. On a shop LAN, plain HTTP is acceptable.

## 6. First login and setup

1. Open `http://<server-address>` and sign in as `admin@supershop.test` / `password`.
2. **Change the admin email and password at once** (Staff › Admin › Edit).
3. Settings: fill in shop details and logo, currency, VAT, invoice prefix and paper, the counter and payment methods, and the backup time.
4. Add staff accounts and choose their roles (Roles & permissions).
5. Add units, categories and products, or import them (Products › Import). Then record the opening stock as a purchase, or as a stock correction.

## 7. Counter PCs (printer, cash drawer, scanner)

Do these steps on **each** counter PC. The settings are stored in that PC's browser.

For a step-by-step guide in Bangla, with troubleshooting for each device, see [HARDWARE-SETUP.md](HARDWARE-SETUP.md).

1. Use Google Chrome. Bookmark the shop address, or install it as an app (⋮ › Cast, save and share › Install page as app).
2. **Barcode scanner**: plug it in. USB scanners act as a keyboard, so nothing needs installing. Test it in *Printers & scanner › Barcode scanner*.
3. **Silent printing**: install **QZ Tray** from https://qz.io/download and start it. Open *Printers & scanner*, choose "Allow" and tick "Remember this decision" when QZ asks. Then:
   - choose the receipt printer and the paper (80 mm / 58 mm / A4), and press *Print a test receipt*;
   - if a cash drawer is plugged into the receipt printer, turn on *Open the cash drawer* and press *Test cash drawer*;
   - choose the label printer and the label size, and press *Print a test label*.
4. Without QZ Tray, the app still works. Each print opens Chrome's print window instead.

> QZ Tray asks for permission once per PC. To remove that prompt completely, buy a QZ signing certificate. Then add the certificate and signing to `qzConnect()` in `frontend/src/lib/printing.ts`.

## 8. Backups

- **Automatic**: once a day at the time set in *Settings › Backup*. Only the newest backups are kept, as many as that setting says. Files are in `backend/storage/app/backups/`.
- **Manual**: *Settings › Backup › Back up now*, then **Download** to keep a copy off the server (USB drive, Google Drive). Keep at least one recent copy off the server.
- **Restore**: *Settings › Backup › Restore* (type RESTORE). The app makes a safety backup of the current data first, then everyone is signed out.
- From the command line: `php artisan backup:run`.

## 9. Updating to a new version

```bash
cd /var/www/supershop
php backend/artisan backup:run --label=before-update       # safety first
# copy the new code over (git pull, or unzip)
cd backend
composer install --no-dev --optimize-autoloader
php artisan migrate --force
php artisan config:cache && php artisan route:cache && php artisan view:cache
cd ../frontend && npm ci && npm run build
sudo systemctl reload php8.4-fpm
```

Counter PCs pick up the new frontend on their next page reload.

## 10. Security checklist

- [ ] `APP_DEBUG=false` and `APP_ENV=production`
- [ ] Default admin password changed. Each person has their own account; no shared logins.
- [ ] Roles reviewed: cashiers cannot see profit or cost, cancel bills, or change settings.
- [ ] Server firewall allows only 80/443 (and SSH from the office): `sudo ufw allow 'Nginx Full' && sudo ufw allow OpenSSH && sudo ufw enable`.
- [ ] MySQL listens only on 127.0.0.1 (the default).
- [ ] A backup is downloaded off the server every week.
- [ ] The *Activity log* is checked from time to time for price changes, stock corrections and cancelled bills.

## 11. Troubleshooting

| Problem | Fix |
|---|---|
| Blank page or 404 when reloading a page | The Nginx `location /` must have `try_files $uri /index.html;` |
| Pictures or the logo do not show | Run `php artisan storage:link` and check the `/storage/` alias in Nginx |
| "Server error" after an update | Run `php artisan migrate --force`, then `php artisan config:cache`. Read `backend/storage/logs/laravel.log` |
| Backup fails with "mysqldump failed" | Install the MySQL client (`sudo apt install mysql-client`) so `mysqldump` is on the PATH for `www-data` |
| Daily backup did not run | Check the cron line (section 3) and `php artisan schedule:list` |
| Receipt opens a print window instead of printing | QZ Tray is not running on that PC, or no printer is chosen in *Printers & scanner* |
| Scanner types into the wrong box | Raise *Time between keys* in *Printers & scanner › Barcode scanner* |
