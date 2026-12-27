# Sync (stage 5a)

Server: `server/` (PHP 7.2 or newer with pdo_sqlite, any cPanel hosting). Tested on PHP 7.2 and 8.3 with PHP's own web server, **not yet on real hosting**.

## Turn it on
1. cPanel → SSL/TLS Status: the domain has HTTPS.
2. File Manager → `public_html`: make a folder `notti-sync`, upload `notti-sync.zip` there, Extract.
3. Edit `config.php`: put your email in `allow`, so strangers cannot use your server.
4. Open `https://YOUR-DOMAIN/notti-sync/rest/v1/items` in a browser. `{"error":401}` means it works.
5. The app uses `https://360framed.com/notti-sync` (`app/web/config.js`, and `connect-src` in `app/web/index.html`). For another server, change both and build the APK again.

## How it works
- Sign-in is optional. Email code, then a sync password (made once, typed on each new device) and a recovery key.
- All pages and files are encrypted on the device (AES-GCM, key from PBKDF2). The server holds only unreadable text, emails, ids, times and sizes.
- Data: `notti-data` in the hosting home folder (SQLite and files), outside the website.
- Offline first. Sync runs after a change, when the app opens or returns, and each minute.
- Changed on two devices: the newer keeps the page, the older is kept as "(conflict)". Databases keep the older one in page history.
- Settings (name, theme, workspace) and page history are not synced.

## Look after
- Back up `notti-data` (cPanel backups of the home folder include it).
- PHP 7.2 gets no security fixes since 2020. Use 8.x if cPanel → MultiPHP Manager offers it.
- Code emails can land in spam: check cPanel → Email Deliverability.
- Stage 5b: shared and published pages cannot be end-to-end encrypted.
