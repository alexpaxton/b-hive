# B-Hive

A personal PWA that looks and acts like an iOS app. It is made for the installed iPhone app (iOS 18 and later, portrait only). There is no backend. Data stays on the phone.

Live: https://alexpaxton.github.io/b-hive/

## Requirements

- Node 26 (see `.nvmrc`; use `nvm use`)

## Commands

```sh
npm ci                        # install
npm run dev                   # dev server
npm run build                 # build into dist/
npm run preview               # serve dist/
npm run check                 # typecheck, lint, format check, unit tests
npm test                      # unit tests (Vitest)
npx playwright install webkit # once, before e2e tests
npm run test:e2e              # end-to-end tests (Playwright, WebKit)
```

## Plan

See [docs/plan.md](docs/plan.md) for goals, decisions, spike results and the real iPhone check.
