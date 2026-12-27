# Onboarding plan

Goal: a new user saves one real note in under a minute and sees it on the home screen. No account is needed.

## Flow

| # | Screen | User does | What it changes |
|---|---|---|---|
| 1 | Welcome | Chooses English or Indonesian, taps Get started | Language |
| 2 | Name | Types a name | The greeting on Home |
| 3 | What is Notti for? | Picks any of six uses | Which groups of pages are made, "For you" in Templates, the ideas on a new page |
| 4 | Tell me a little more | Answers one question for each of the first two uses, or types own words | Each answer becomes a page, for example "Biology" |
| 5 | Make it yours | Picks a colour and a theme | The whole app, at once |
| 6 | Where should Notti open? | Picks Home, Today or Last page | The start screen |
| 7 | What do you need to remember? | Writes one real note, or taps an example | The first note |
| - | Home | Watches the pages arrive one by one | These are the real pages, not a fake loading screen |
| Later | Sync offer | Signs in, or keeps notes on the device | Appears after the third saved note, not before (not built yet) |

The mockups in `design/mockups/5` to `7` show the older flow.

## Rules

- Skip is on steps 2 to 7. It goes to Home and uses the answers given so far. With no notes, Home shows "Write your first note".
- A note is saved on the device as the user types. Skip or a closed tab does not lose the text.
- Going back keeps earlier choices.
- "I have an account" opens sign-in, then loads the synced notes and skips steps 2 to 7.
- Language starts from the browser setting. The user can change it on screen 1 or in settings.
- With no use picked on step 3, step 4 is skipped.
- Starter notes are normal notes. The user can change or delete them.
- Onboarding shows once per device. The user can open it again from settings.
- The sync offer shows once. After "Not now", sync stays in settings.

## Tips that appear later

Each tip shows once, only when it is useful.

| When | Tip |
|---|---|
| First empty line in a note | Type / to add a list, table or drawing |
| Fifth saved note | Put notes in folders |
| First search with no exact match | Offer the one-time download for search by meaning, and show its size |
| First opening of a shared link | Explain who can see the note |

## Left out on purpose

- Payment screen: Notti is free.
- Reviews and user numbers: there are none yet.
- Fake loading screen: nothing is being prepared.
- Questions that change nothing in the app.
- Permission requests: Notti asks for the camera or microphone only when the user taps that tool.

## How to check it

Watch five beginners use it. At least four should save a note in under a minute without help.
