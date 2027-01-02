<img src="brand/svg/notti-logo-ink.svg" width="240" alt="Notti">

A free note app for beginners. Notes work offline.

Status: Android test app 0.33.0. Needs Android 8 with Android System WebView 69 or newer.

- `app/web/`: the app itself, plain HTML, CSS and JavaScript. `node app/icons-build.mjs <@phosphor-icons/core folder>` remakes the page icons
- `app/build-web.mjs`, `app/old/`: the copy of the app for the APK that old WebViews can read. Run `npm install` in `app/` once
- `app/core/`: the search core in Rust. `sh app/build.sh` builds it into the app
- `app/android/`: the Android app that shows `app/web`
- `app/account.test.mjs`: checks accounts with the real server code; needs PHP, no browser. `app/sync.test.mjs` checks sync with two devices in a browser
- `app/test.mjs`: checks the app in a phone-size browser. `app/ocr.test.mjs` checks Text from photo with a stand-in for the phone reader. `app/motion.test.mjs` checks the movement, `app/graph.test.mjs` the graph, `app/speed.test.mjs` the speed (55 pictures a second or more with the processor 4 times slower, 40 with 8 times; run it alone)

- `brand/`: logo files, icons and the one-page logo guide
- `design/mockups/`: app screens
- `design/source/`: code that draws the screens. Run `npm install`, then `npm run build`
- `docs/plan.md`: decisions and build order
- `docs/onboarding.md`: what a new user sees first
- `docs/mascot.md`: plan for the animal in the logo

![Home screen](design/mockups/2-home-desktop.png)
