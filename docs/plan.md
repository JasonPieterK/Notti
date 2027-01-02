# Notti plan

Status: approved. Steps 1 to 4 are in the first Android test app.

## Decisions

| Topic | Decision |
|---|---|
| Audience | Public, beginners |
| Price | Free |
| Platforms | Web screens, also packed as an Android app (the owner asked for the APK). No desktop or iPhone app until the owner says so |
| Code | Rust core as WebAssembly (search now, sync later), web screens in `app/web`. The Android app shows the same files. PHP and MySQL on cPanel for sync (proposed) |
| Storage | Notes are saved on the device first. An account is needed only for sync |
| Privacy | Synced notes are encrypted and recoverable. The server can technically unlock them |
| Sync | Edits merge automatically. Notti asks only when a note was deleted on one device and edited on another |
| Editing together | At launch. The browser checks for changes every 2 to 3 seconds (proposed) |
| AI search | Runs on the device |
| Limits | None shown. A hidden guard slows extreme use |
| Sign-in | Google, GitHub, email code, password. Optional second step. Accounts are for 18 and older; Notti without an account is for everyone |
| Languages | English, Indonesian |
| Settings | One page with grouped sections |
| Look | Same layout as Notion, so Notion users know it. Name, logo and art are Notti's own. Black and white pages, one accent colour that the user picks, and a soft colour for each template group |
| Not wanted | AI chat, meeting notes, automations |

## Build order

New goal: an open-source app with Notion's features and layout. The first app (editor, drawing, covers, search) is the base. Each stage ends with a new APK, and pages are kept.

1. Layout: Home, page tree, page actions, search, settings, dark mode (done, 0.2.0)
2. Editor: block types, block menu, keyboard toolbar (done, 0.3.0; no columns, synced blocks, drag to move or web previews yet)
3. Databases: properties, views, filter, sort, group, database templates, calendar week start, relation, rollup, formula, timeline (done, 0.4.0; no chart, form or person yet)
4. Organising: template gallery, page history, import, export (done, 0.5.0; no Word or Evernote import yet)
4b. Black and white look, Notion-style settings and page menu, more sub-page tools (done, 0.6.0)
4c. Movement, live mascot, accent colours, 24 templates in six groups, new introduction, settings in topics, graph of linked pages (done, 0.8.0)
5. Online: sign-in, sync, encryption, share, publish, comments, members, inbox, notifications, editing together
   - 5a sign-in, sync, encryption (built, 0.7.0; needs your server set up, see sync.md)
   - 5b share and publish · 5c people · 5d editing together

Launch comes after stage 5.
