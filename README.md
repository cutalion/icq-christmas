# ICQ’s 2002 musical holiday card

[Play in your browser](https://xmas.ctln.pw/?lang=en) · [Play on Telegram](https://xmas.ctln.pw/tg/?lang=en) · [QR code](preview/qr.png) · [Русская версия](README.ru.md)

A little New Year’s fan project for anyone who still remembers ICQ. The messenger shut down on June 26, 2024, and its singing reindeer are still a fun way to revisit the early-2000s web. [More on ICQ’s shutdown](https://www.straitstimes.com/tech/pioneering-internet-messenger-icq-shuts-after-28-years)

You can still find the Flash original on sites that run it through Ruffle, often alongside a lot of ads. This adaptation runs directly in modern browsers, supports touch controls, and works without ads or a Flash emulator.

![The English version of the card in a browser. Santa and the reindeer dance on a snow-covered roof.](preview/fan-project-en.gif)

[Download the video with music](preview/fan-project-en.mp4?raw=true) · A recording of the desktop and mobile versions with a separate soundtrack.

Created with **Astra 6.3**.

## How to play

- Santa starts playing first. Tap Santa or a reindeer to turn their part on or off. **Play all** starts the whole band. Press it again to stop everyone.
- On phones, the scene opens at 100% zoom. Pinch to zoom and drag with one finger to pan. You can also use the zoom control, the scrollbar, or double-tap an empty part of the scene.
- Open the **…** menu to pause, start over, change the language, or enter full screen. The browser version of the card also has a share button there.
- Sound is on by default. If your browser restricts autoplay, your first interaction starts the sound. You can mute the card before playback starts. [How browsers handle autoplay](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay)
- Playback continues when you switch tabs. Your mobile OS or in-app browser may suspend the tab in the background.

| Key | Action |
| --- | --- |
| 1–9 | Toggle performers, from left to right |
| A | Play all or stop all |
| M | Toggle sound |
| Space | Pause or resume |
| R | Start over |
| F, Esc | Enter or exit full screen |
| +, −, 0 | Zoom in, zoom out, or reset the view |
| Arrow keys | Pan the zoomed-in scene |

The card uses the first supported language in your browser preferences. It supports Russian, English, and Spanish and falls back to English. The card saves your manual language choice in the browser. Try [RU](https://xmas.ctln.pw/?lang=ru), [EN](https://xmas.ctln.pw/?lang=en), or [ES](https://xmas.ctln.pw/?lang=es).

## Sound and animation

In the full local copy, `source/original.swf` contains the original card. The adaptation uses vector artwork, keyframes, and 12 sounds extracted from it. The house, snow, and extended night sky are drawn in `src/winter.svg`. The original copyright notice sits on the wall beside the ICQ flower.

`src/score.js` defines the animation at 24 frames per second. The shared Web Audio clock in `src/audio.js` keeps it in time. The reindeer on the left tap their hooves on the beat every nine frames. A four-beat loop took 37 frames in the original and takes 36 here.

The red-nosed reindeer joins at the start of the next 4.5-second cycle, matching button 313 in the SWF. The reindeer on the far right waits for its next cue. Three of the four animal calls use two sounds spaced nine frames (375 ms) apart. Turning a reindeer off cancels the rest of its call.

## Build and test

GitHub hosts the adaptation code, documentation, and screen recordings. A full local build requires a local copy of the card assets. In that copy, `assets/` holds the graphics, scene data, sounds, and icons. `telegram/` holds the cover images. The browser version is linked at the top of this README.

With the full local copy, you only need Node.js to build the project. It was tested with Node.js 22.

```sh
npm run build
npm start
```

The build updates the standalone `index.html`, the website in `dist/`, and the Telegram SDK version in `dist/tg/`. You can copy the finished `index.html` to another computer and open it directly without a server or an internet connection. The local server is available at [127.0.0.1](http://127.0.0.1:8080/) after you start it. To test on a phone on the same Wi-Fi network, run `npm run phone -- --minutes=30`. The server prints a temporary URL and saves `phone-qr.png` if `qrencode` is installed.

Install the Playwright dependencies and browsers for browser testing.

```sh
npm ci
npx playwright install chromium webkit firefox
npm run test:all
```

For a quick check, `npm test` builds the card and runs the unit tests. `npm run test:all` also checks gestures, languages, animation, autoplay, background playback, and the actual sound cues for both soloists. You can also test the deployed version separately.

```sh
npm run test:solo -- https://xmas.ctln.pw/
npm run test:solo -- https://xmas.ctln.pw/ webkit
npm run test:solo -- https://xmas.ctln.pw/ firefox
npm run test:tabs -- https://xmas.ctln.pw/
npm run test:tg
```

The last command loads the official SDK from `/tg/` and simulates Telegram app events. It requires no account and sends no messages.

## Rebuilding the assets

This is only needed when rebuilding the artwork, sounds, lettering, or covers. You’ll need Java, JPEXS FFDec 26.6.0, FFmpeg, Python 3, FontTools, uharfbuzz, Chromium from Playwright, and [Lobster Regular](https://github.com/google/fonts/tree/main/ofl/lobster). The font license is in [assets/lettering-license.txt](assets/lettering-license.txt).

```sh
python3 tools/extract.py --ffdec /path/to/ffdec.jar
python3 tools/lettering.py /path/to/Lobster-Regular.ttf
node tools/icons.mjs
node tools/telegram-media.mjs
npm run build
```

## Deployment

The Netlify project uses `npm run build` and publishes `dist/`. Upload only the contents of `dist/` to the server. If you move to another domain, set `CARD_ORIGIN` before building so the share preview points to the right image. The bot link is in `src/platform.js`. [Netlify project](https://app.netlify.com/projects/xmas-ctln)

[BotFather setup and cover images (in Russian)](telegram/metadata.md)

## Credits and licensing

The original scene’s characters, artwork, animation, and sound come from ICQ’s 2002 holiday card. This is an unofficial fan project. The current rights holder for the original card is unknown to the author of the adaptation. The original copyright notice is reproduced below.

**Copyright © 2002 ICQ Inc. All Rights Reserved.**

This project has no general license. The Lobster font has its own license. [Font license](assets/lettering-license.txt)
