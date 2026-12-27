# Sync (stage 5a)

Built and tested against a stand-in server. **Not connected to a real server yet.**

## Turn it on
1. Make a Supabase project.
2. SQL editor: run `supabase/schema.sql` once.
3. Authentication → Emails → "Magic Link" and "Confirm signup": put `{{ .Token }}` in the text, so the email holds a code.
4. Put the project URL and publishable key in `app/web/config.js`. Never the secret or service key.
5. Build the APK again.

## How it works
- Sign-in is optional. Email code, then a sync password (made once, typed on each new device) and a recovery key.
- All pages and files are encrypted on the device (AES-GCM, key from PBKDF2). The server holds only unreadable text, ids, times and sizes.
- Offline first. Sync runs after a change, when the app opens or returns, and each minute.
- Changed on two devices: the newer keeps the page, the older is kept as "(conflict)". Databases keep the older one in page history.
- Settings (name, theme, workspace) and page history are not synced.

## Before launch
- Own email service (the free built-in one sends very few emails each hour).
- Check free plan limits: storage size, 50 MB for each file, project pauses when unused.
- Stage 5b: shared and published pages cannot be end-to-end encrypted.
