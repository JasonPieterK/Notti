# Mascot plan

Status: mockup made (`design/mascot.html`), waiting for approval. Not in the app yet. Colours are now black and white, not yellow.

The logo symbol becomes a small paper animal. Its name is Notti, the same as the app. It is not a real species, so people can see the animal they like.

## Logo and mascot

| | Logo | Mascot |
|---|---|---|
| Where | App icon, website header, documents | Inside the app |
| Eyes | Never move | Blink, look around, twinkle |
| Shape | Fixed | Same body and square corner. It can tilt, hop and peek |

The rule "do not move or close the eyes" in the logo guide stays for the logo. The guide gets a new mascot part.

## Eyes

| Action | What happens | When |
|---|---|---|
| Blink | Eyes close and open in 0.2 seconds, every 4 to 7 seconds | Mascot is on the screen |
| Twinkle | A small four-point star shines once in each eye for 0.6 seconds | Something good happened |
| Look | Eyes move a little toward a button or the text | One time, to show what to do |
| Happy | Eyes become two curves | First note saved |
| Sleepy | Eyes are half closed | Nothing deleted, or no notes today |
| Curious | One eye is bigger | Search found nothing |

Twinkle is for good moments only. If the eyes shine all the time, nobody sees it.

## Where it appears

| Screen | Mood |
|---|---|
| Welcome | Blinks, then looks at "Get started" |
| First note saved | Hops once, happy eyes, twinkle |
| Home with no notes | Peeks from the bottom, looks at "New note" |
| Search with no result | Curious |
| Recently deleted, when empty | Sleepy |
| Backup saved | Twinkle |
| All to-dos in a note ticked | Small mascot next to the message, twinkle |

It never appears while the user writes, draws or records. It never talks, asks for a rating, or makes the user feel bad for not writing.

## Rules

- No mouth, arms or legs are added. The eyes and the body do all the work.
- Colours: black body with white eyes on white, and the reverse in dark mode.
- If the phone is set to "remove animations", the mascot stays still and only changes its eyes.
- It is decoration for screen readers. The text next to it says the same thing.
- It is made with SVG and CSS. No animation library, and it does not move when it is off the screen.

## Steps after approval

1. Draw one sheet with the six eye moods and three body poses (stand, peek, hop).
2. Make a short animated preview of blink and twinkle. The owner chooses the speed.
3. Put it in the app on the screens above.
4. Add the mascot part to the logo guide, and four mascot stickers for notes.
