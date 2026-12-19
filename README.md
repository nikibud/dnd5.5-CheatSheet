# D&D 5.5 Cheat Sheet

An installable, offline phone web app for players of the 2024 (“5.5”) fifth edition rules.
Every ability your character has will show as an easy-to-read card. Nothing leaves your phone.

**Live app:** https://nikibud.github.io/dnd5.5-CheatSheet/

Status: app shell (Home, About), the Library (search and filter every card, with a
"Show 2014 rules" switch), the new character wizard (saved on the phone,
[character record](docs/character-schema.md)) and the rules data
for all SRD 5.2 spells, class and subclass features (levels 1–20, with level tables), species,
backgrounds and feats ([card schema](docs/card-schema.md)). See
[`ideas/dnd-cheatsheet.md`](ideas/dnd-cheatsheet.md) for the full plan and the
[issues](https://github.com/nikibud/dnd5.5-CheatSheet/issues) for progress.

## Install on your phone

Open **https://nikibud.github.io/dnd5.5-CheatSheet/** once while online, wait until the Home
screen says **“Ready to use without internet”**, then:

**iPhone / iPad (Safari)**
1. Tap the **Share** button (square with an arrow).
2. Scroll down and tap **Add to Home Screen** (if you see an *Open as Web App* switch, leave it
   on).
3. Tap **Add**. The “DnD Cards” icon appears on your Home Screen and opens full screen.

**Android (Chrome)**
1. Tap the **⋮** menu.
2. Tap **Add to Home screen** → **Install** (or accept the *Install app* banner if it shows).
3. The “DnD Cards” icon appears in your launcher and opens full screen.

After that the app opens in airplane mode. New versions download in the background and are used
the next time you open the app.

> iOS can delete a web app’s saved data if the app is not used for a long time. Once characters
> exist, use **Export character** (character page) to keep a backup file and **Import character** (Home) to restore it.

## Run locally

Needs Node.js 22.18+ (the data scripts are TypeScript run by Node directly).

```sh
npm install
npm run dev        # dev server at http://localhost:5173/dnd5.5-CheatSheet/
npm test           # unit tests (Vitest + Testing Library)
npm run lint       # ESLint
npm run build      # type-check + production build into dist/ (with service worker)
npm run preview    # serve dist/ at http://localhost:4173/dnd5.5-CheatSheet/
```

`npm run build && node scripts/screenshots-library.mjs` checks the Library (search, filters,
empty state, 360px, speed with the CPU slowed 4×) and saves screenshots to `docs/screenshots/issue-5/`.

Card design preview (developer only, not linked anywhere): open `#/cards-preview`, e.g.
http://localhost:5173/dnd5.5-CheatSheet/#/cards-preview. `npm run build && node scripts/screenshots-cards.mjs`
checks the cards in headless Chrome and saves screenshots to `docs/screenshots/issue-4/`.
`node scripts/screenshots-character.mjs` (after a build) walks through the new character wizard and
saves screenshots to `docs/screenshots/issue-6/`.

The service worker only runs in the production build, so test offline behaviour with
`npm run build && npm run preview`, then in Chrome DevTools → Application → Service workers
tick **Offline** and reload.

To try it on a phone on the same Wi-Fi: `npm run build && npm run preview -- --host`, then open
the printed network URL. (Service workers need HTTPS except on `localhost`, so offline mode only
works from the GitHub Pages URL or localhost.)

### Rules data

Cards are stored as JSON in `public/data/`. The service worker precaches these files, so they
work offline. The card format is described in [`docs/card-schema.md`](docs/card-schema.md).

```sh
npm run data:validate   # check every public/data/*.json against the card schema
npm run data:spells     # rebuild public/data/spells.json from the pinned SRD sources
npm run data:rules      # rebuild class-features/species/backgrounds/feats/rules.json
npm run data:show -- druid 1-5   # print a class's level table and the cards it gains
```

Plain-English summaries are edited by hand in `data/summaries/*.json`; action types, uses and
costs of class features in `data/card-meta.json`. Run `npm run data:spells` or
`npm run data:rules` after changing them.

### End-to-end check and screenshots

```sh
npx playwright install chromium   # once (or set CHROME_PATH to an existing Chrome)
npm run build && npm run screenshots
```

This serves `dist/`, checks that Chrome reports the app as installable, waits for the service
worker, switches the browser offline, reloads and checks the app still opens. Screenshots (390px
wide) go to `docs/screenshots/`.

### App icons

Icons are drawn in `public/favicon.svg`. After editing it run `npm run icons` to regenerate the
PNG and ICO files (committed in `public/`).

## Deploy

Every push to `main` runs lint, tests and build, then deploys `dist/` to GitHub Pages with
[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). Pull requests run the same checks
without deploying.

**One-time setup (repo owner):** GitHub → **Settings → Pages → Build and deployment → Source:
GitHub Actions**.

The app is built for the project-page path `/dnd5.5-CheatSheet/`. For a custom domain or a
`<user>.github.io` repo, build with `BASE_PATH=/ npm run build`.

## Tech

- [Vite](https://vite.dev/) + [Preact](https://preactjs.com/) + TypeScript — small (≈9 kB gzip JS)
  component framework that later card, tab and IndexedDB screens can build on.
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) (Workbox `generateSW`) — web manifest and a
  service worker that precaches the whole build.
- Hash routes (`#/library`, `#/about`) so every screen works on GitHub Pages and offline without
  server rewrites.
- No web fonts or runtime network calls.

## Licence & credits

Rules text comes from the System Reference Document 5.2.1 and 5.1 by Wizards of the Coast LLC,
licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode). Full
attribution is on the app’s About screen. Circle of the Moon and Fount of Moonlight are not in the SRD;
their cards (`data/extra/`) are our own short summaries of the 2024 rules, not the book’s text.
Not affiliated with or endorsed by Wizards of the Coast.
