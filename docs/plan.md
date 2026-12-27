# Notti plan

Status: draft, waiting for approval.

## Decisions

| Topic | Decision |
|---|---|
| Audience | Public, beginners |
| Price | Free |
| First platform | Web. No desktop or mobile app until the owner says so |
| Code | Rust core in the browser, web screens. PHP and MySQL on cPanel for sync (proposed) |
| Storage | Notes are saved on the device first. An account is needed only for sync |
| Privacy | Synced notes are encrypted and recoverable. The server can technically unlock them |
| Sync | Edits merge automatically. Notti asks only when a note was deleted on one device and edited on another |
| Editing together | At launch. The browser checks for changes every 2 to 3 seconds (proposed) |
| AI search | Runs on the device |
| Limits | None shown. A hidden guard slows extreme use |
| Sign-in | Google, GitHub, email code |
| Languages | English, Indonesian |
| Settings | Grouped, with an Advanced tab |
| Look | Notion layout, Paper background (`#F6F2E7`), yellow for main buttons and selected items, round shapes, hand-drawn art. Home uses staggered note cards |

## Build order

Launch comes after step 8.

1. Design screens
2. Editor: blocks, slash menu, tables, quick capture, offline
3. Organizing: folders, subpages, tags, backlinks, daily notes, templates
4. Apple Notes set: drawing tools, media, covers, stickers
5. Databases, canvas, graph view
6. Sync, sign-in, encryption, recovery
7. Editing together, web share links, on-device AI search
8. Hidden guard, language check, security and load tests
