# B-Hive project plan

## Status

- The base app is built.
- The real iPhone check (see below) has not been run.

## Goal

B-Hive is a personal PWA that looks and acts like an iOS app.

- It runs only as an installed app on iPhone (Add to Home Screen). Safari tabs are not a target.
- iOS 18 and later.
- Portrait only.
- No backend. The app is static files.
- Hosting: GitHub Pages at https://alexpaxton.github.io/b-hive/ (the repo is public).
- Data is kept in localStorage and IndexedDB on the phone. We accept the risk of data loss. There is no export or import.

## Decisions

| Decision        | Choice                                                              | Reason                                                                                                                                                                                                                                                                                                     |
| --------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime         | Node 26                                                             | Set in `.nvmrc` and `engines`. CI reads `.nvmrc`.                                                                                                                                                                                                                                                          |
| Package manager | npm                                                                 | Comes with Node. No extra tool.                                                                                                                                                                                                                                                                            |
| UI              | React 19 + TypeScript 6.0                                           | TypeScript 7 is blocked: typescript-eslint 8.74 supports TypeScript < 6.1 only.                                                                                                                                                                                                                            |
| Build           | Vite 8                                                              | Fast dev server. Base path is `/b-hive/` for GitHub Pages.                                                                                                                                                                                                                                                 |
| Styles          | CSS Modules + PostCSS (postcss-preset-env)                          | Plain CSS with local class names. `@csstools/postcss-global-data` is necessary for the shared `@custom-media` rules. Without it, the media queries stay unprocessed.                                                                                                                                       |
| PWA             | vite-plugin-pwa, `registerType: 'prompt'` + `src/app/autoUpdate.ts` | Makes the manifest and service worker. New versions load without asking, but not while a text field has focus or text, so a deploy cannot wipe typed text. `npm audit` shows 4 moderate warnings in build-only packages (glob, minimatch, through workbox-build). Accepted: they do not ship to the phone. |
| Gestures        | @use-gesture/react 10.3.1 + motion 14.14.0, behind `src/gestures`   | The last use-gesture release was in March 2024. All gesture code goes through `src/gestures`, so a change of library touches one place. Hammer.js 2.0.10 was the other option.                                                                                                                             |
| Hive renderer   | PixiJS 8 (WebGL), no `@pixi/react`                                  | Chosen by the owner for shader effects and text support. The scene in `src/hive/HiveScene.ts` is plain TypeScript. React only creates it and gives it data. Grid math and drop rules are pure functions with unit tests. Look values are in `src/hive/config.ts`.                                          |
| Database        | Dexie 4                                                             | Simple API on top of IndexedDB.                                                                                                                                                                                                                                                                            |
| Navigation      | In-memory screen stack, saved to localStorage. No router.           | The app does not use browser history, so the iOS swipe-back gesture has no history to go back to.                                                                                                                                                                                                          |
| Zoom            | Pinch zoom off                                                      | Native apps do not zoom.                                                                                                                                                                                                                                                                                   |
| Theme           | Follow iOS light/dark setting                                       | Same as native apps.                                                                                                                                                                                                                                                                                       |
| Updates         | Automatic                                                           | Only one user. No update prompt is necessary.                                                                                                                                                                                                                                                              |
| Code quality    | ESLint (typescript-eslint strictTypeChecked) + Prettier             | Lint covers all `.ts` and `.tsx` files, tests and configs too.                                                                                                                                                                                                                                             |
| Tests           | Vitest (unit) + Playwright on WebKit (end to end)                   | WebKit is the nearest match to iOS Safari that runs in CI.                                                                                                                                                                                                                                                 |
| Storage names   | All names start with `b-hive`                                       | All GitHub Pages projects on alexpaxton.github.io share one origin. They share localStorage and IndexedDB, so names must not collide.                                                                                                                                                                      |

## Spike results

Test setup: iOS Simulator, Xcode 26.3. XCUITest sent real touches and real keyboard input.

| Check                                                              | iOS 18.6                                                                       | iOS 26.3                                                             |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Card drag                                                          | Works                                                                          | Works                                                                |
| Page pinch zoom                                                    | Did not zoom                                                                   | Did not zoom                                                         |
| Edge swipe-back blocking                                           | Works. With blocking off, the swipe went back. With blocking on, it did not.   | Not proven. The simulated swipe did nothing, also with blocking off. |
| Keyboard: final layout                                             | Correct                                                                        | Correct                                                              |
| Keyboard: transition                                               | In Safari, on the second open, the header was 268px too high for a short time. | Not measured                                                         |
| Installed app: `persist()` granted, IndexedDB + localStorage write | Works                                                                          | Works                                                                |
| Installed app: data after relaunch                                 | Works                                                                          | Not tested                                                           |

In a Safari tab (not installed), `navigator.storage.persist()` was refused.

Key findings:

- On iOS, the keyboard also makes `window.innerHeight` smaller. Thus, do not compare `visualViewport.height` with `innerHeight`. Compare it with the largest height seen so far (`baseHeight` in `src/layout/keyboard.ts`).
- iOS Safari does not support the `interactive-widget` viewport setting (caniuse, through iOS 27.2). The app must handle the keyboard in JavaScript.

Numbers used in unit tests (keyboard open):

- iOS 18.6 installed app: base height 812, visual viewport height 494, offsetTop 318.
- iOS 26.3 Safari: base height 714, visual viewport height 377, offsetTop 337.

## Open risks

1. Swipe-back blocking on iOS 26 and later (also iOS 27) is not proven.
2. The keyboard transition can make the layout jump for a short time.
3. Timing in the simulator can be different from timing on a real phone.

## Real iPhone check

Use the owner's iPhone 18 on the newest iOS.

Setup:

- Open https://alexpaxton.github.io/b-hive/ in Safari.
- Tap Share > Add to Home Screen.
- Open the app from the Home Screen icon.

Steps:

1. Swipe from the left edge on the list screen and on a detail screen. Expected: nothing happens.
2. Open Item 3, then tap Back. Expected: the list screen shows.
3. Drag the "Drag me" card and release it. Expected: it springs back.
4. Tap New note, then tap the Note field. Expected: the keyboard opens, the header stays visible at the top, and the input is directly above the keyboard. Close the keyboard. Do this step 3 times.
5. Save a note. Close the app from the app switcher. Open it again. Expected: the note is still there.
6. Turn on airplane mode and open the app. Expected: the app loads.
7. Turn the phone to landscape. Expected: "Rotate your phone" shows.
8. Pinch on each screen. Expected: no zoom.

Record the results in the issue tracker or in this file.

If step 1 fails, record it as a known problem (decision of the owner). It is important only when a feature that uses an edge swipe is added.

## How to run

Use Node 26 (`nvm use`), then `npm ci`.

| Command                | What it does                                      |
| ---------------------- | ------------------------------------------------- |
| `npm run dev`          | Start the dev server.                             |
| `npm run build`        | Build the app into `dist/`.                       |
| `npm run preview`      | Serve `dist/` on a local server.                  |
| `npm run typecheck`    | Check types with `tsc`.                           |
| `npm run lint`         | Run ESLint.                                       |
| `npm run format`       | Format all files with Prettier.                   |
| `npm run format:check` | Check formatting only.                            |
| `npm test`             | Run unit tests (Vitest).                          |
| `npm run test:e2e`     | Build, serve and run Playwright tests on WebKit.  |
| `npm run check`        | Run typecheck, lint, format:check and unit tests. |

Before the first e2e run, install the browser: `npx playwright install webkit`.

## Deploy

A push to `main` runs `.github/workflows/deploy.yml`. It runs all checks and tests, builds the app, and deploys `dist/` to GitHub Pages. If a check fails, there is no deploy. On a failure, the Playwright report is uploaded as a workflow artifact.

One-time setup: in the GitHub repo, go to Settings > Pages and set Source to "GitHub Actions".
