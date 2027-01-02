# Sync (stage 5a)

Server: `server/` (PHP 7.2 or newer with pdo_sqlite and openssl, any cPanel hosting). Tested on PHP 7.2 and 8.3 with PHP's own web server, **not yet on real hosting**.

## Turn it on
1. cPanel → SSL/TLS Status: the domain has HTTPS.
2. File Manager → `public_html`: make a folder `notti-sync`, upload `notti-sync.zip` there, Extract.
3. Edit `config.php`: put your email in `allow`, so strangers cannot use your server. Put the folder's address in `url`, so links in emails cannot point anywhere else.
4. Open `https://YOUR-DOMAIN/notti-sync/rest/v1/items` in a browser. `{"error":401}` means it works.
5. The app uses `https://360framed.com/notti-sync` (`app/web/config.js`, and `connect-src` in `app/web/index.html`). For another server, change both and build the APK again.

## How it works
- Sign-in is optional. Emailed code, Google or GitHub, then one password (made once) and a recovery key. Later the email and password also sign in.
- The password never reaches the server: it gets a second value made from it (PBKDF2, its own salt), which opens nothing.
- Forgot the password: emailed code, recovery key, new password. Other devices are signed out. Without the recovery key, delete the synced data and start again; pages on the device stay.
- Google and GitHub link to the account with the same email, only when the provider has checked that email and the person types a code sent there.
- All pages and files are encrypted on the device (AES-GCM, key from PBKDF2). The server holds only unreadable text, emails, ids, times and sizes.
- Data: `notti-data` in the hosting home folder (SQLite and files), outside the website.
- Offline first. Sync runs after a change, when the app opens or returns, and each minute.
- Changed on two devices: the newer keeps the page, the older is kept as "(conflict)". Databases keep the older one in page history.
- Settings (name, theme, writing, export) and page history are synced too. A page deleted forever on one device waits in Trash on the others.

## Accounts
- A new account asks for a birth date (18 or older, used once, not stored) and agreement to the terms. Older accounts are not asked. Notti without an account asks nothing. Fill in `TERMS` in `app/web/config.js` (`REPLACE_ME_TERMS_URL`); the link stays hidden until then.
- Emailed codes work 15 minutes, 5 an hour for each address and network. Wrong tries count for one code and for one address and network, so a stranger cannot lock anyone out. A device that has signed in before has its own share. After 20 wrong codes for an address in a day, new codes have 8 digits.
- Second step (optional): a code by email or an authenticator app, and 10 backup codes. At most 8 tries a minute, 20 wrong a day, 60 wrong a week. With an authenticator on, an emailed code alone does not sign in.
- A session ends after 30 days without use, and after 180 days in any case.
- Settings shows the last 10 sign-ins. A new device on a new network sends an email.
- Changing the email, the password, the second step or deleting the account asks for a code from the account's email, and for the authenticator when it is on.
- New email: open the link sent there, then type the password in the app. Every device is signed out. The old address can undo it for 7 days; that also takes back what was changed after it.
- Delete account: 30 days later everything goes. A sign-in before that keeps the account. There is no cron job: the next sign-in or token renewal by anyone does the cleaning.
- Easy passwords are refused in the app, because the server never sees the password.

### Update an older server
Upload the new `index.php`. The database upgrades itself at the first request; nobody is signed out. Back up `notti-data` first: an older `index.php` cannot sign people in with the upgraded database. Older apps still sign in to accounts they have; new accounts and second steps need the new app.

## Google and GitHub
The buttons stay hidden until the keys are in `config.php`. Upload the new `index.php`; do not replace your `config.php`, add these lines to it:
```php
'google_id' => 'REPLACE_ME_GOOGLE_CLIENT_ID', 'google_secret' => 'REPLACE_ME_GOOGLE_CLIENT_SECRET',
'github_id' => 'REPLACE_ME_GITHUB_CLIENT_ID', 'github_secret' => 'REPLACE_ME_GITHUB_CLIENT_SECRET',
```
- Google: console.cloud.google.com, APIs & Services, Credentials, OAuth client ID, type "Web application". Redirect URI: `https://360framed.com/notti-sync/auth/v1/oauth/google/callback`. Publish the consent screen.
- GitHub: github.com/settings/developers, New OAuth App. Callback URL: `https://360framed.com/notti-sync/auth/v1/oauth/github/callback`.
- The Android app comes back through `notti://auth`. A web copy also needs its address in `'web'`.

## Look after
- Back up `notti-data` (cPanel backups of the home folder include it), with `server.key` in it. Without that file backup codes and authenticator codes stop working.
- PHP 7.2 gets no security fixes since 2020. Use 8.x if cPanel → MultiPHP Manager offers it.
- Code emails can land in spam: check cPanel → Email Deliverability.
- Stage 5b: shared and published pages cannot be end-to-end encrypted.

## The copy outside the app
- Android: `Documents/Notti`. Each page is a Markdown file (a database is CSV), in folders like the page tree. One `notti-<date>-<id>.json` holds everything; the last 5 days are kept.
- It stays when the app is removed. A new install writes to new files and never over the old ones. "Bring back my notes" on the first screen reads the JSON file.
- A Markdown file changed outside the app is not written over; Notti writes "name (Notti).md" beside it. Edits made outside are not read back into the app.
- The files are not encrypted. Anyone who can open the phone's files can read them.
- Computer: the installed web app writes the same files to a folder the person chooses (Chrome and Edge only).
