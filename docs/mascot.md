# Mascot plan

Status: approved and in the app since 0.8.0 (`app/web/mascot.js`). Colours are now black and white, not yellow.

The logo symbol becomes a small paper animal. Its name is Notti, the same as the app. It is not a real species, so people can see the animal they like.

## Logo and mascot

| | Logo | Mascot |
|---|---|---|
| Where | App icon, website header, documents | Inside the app |
| Eyes | Never move | Blink, look around |
| Shape | Fixed | Same body and square corner. It can tilt, hop and peek |

The rule "do not move or close the eyes" in the logo guide stays for the logo. The guide gets a new mascot part.

## Eyes

| Action | What happens | When |
|---|---|---|
| Blink | Eyes close and open in 0.2 seconds, every 4 to 7 seconds | Mascot is on the screen |
| Look | Eyes move a little toward a button or the text | One time, to show what to do |
| Happy | Eyes become two curves | First note saved |
| Sleepy | Eyes are half closed | Nothing deleted, or no notes today |
| Curious | One eye is bigger | Search found nothing |

## Where it appears

| Screen | Mood |
|---|---|
| Splash, each time the app opens | Wakes up, looks left and right, hops. About 1.3 seconds. A touch skips it |
| Welcome | Walks here from the splash. Blinks, looks around, follows the finger, hops when touched |
| First note saved | Hops once, happy eyes |
| Home with no notes | Peeks from the bottom, looks at "New note" |
| Search with no result | Curious |
| Recently deleted, when empty | Sleepy |
| Backup saved, all to-dos ticked | Small mascot next to the message, happy eyes. Not built yet |

It never appears while the user writes, draws or records. It never talks, asks for a rating, or makes the user feel bad for not writing.

## Rules

- No mouth, arms or legs are added. The eyes and the body do all the work.
- Colours: black body with white eyes on white, and the reverse in dark mode.
- If the phone is set to "remove animations", the mascot stays still and only changes its eyes.
- It is decoration for screen readers. The text next to it says the same thing.
- It is made with SVG and CSS. No animation library, and it does not move when it is off the screen.

## Still to do

- Add the mascot part to the logo guide, and four mascot stickers for notes.
