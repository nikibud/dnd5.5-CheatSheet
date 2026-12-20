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

## Party play (Firebase)

Party play (a live, shared party table — [spec](ideas/firebase-live-sync.md)) uses the Firebase
project **`dnd-cheetsheet`**: Cloud Firestore for the data and Anonymous sign-in (nobody makes an
account). Code: [`src/party/`](src/party/). Security rules: [`firestore.rules`](firestore.rules).

- **Config.** The project's web config is committed in
  [`src/party/config.ts`](src/party/config.ts). It is public by design (it only names the
  project); the security rules protect the data. `measurementId` is left out: no analytics.
  To use another project, set these at build time (e.g. as GitHub Actions *variables* used in the
  build step): `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
  `VITE_FIREBASE_APP_ID` (optional `VITE_FIREBASE_STORAGE_BUCKET`,
  `VITE_FIREBASE_MESSAGING_SENDER_ID`).
- **Off switch.** Build with `VITE_PARTY=off` (or with no config): no party feature is shown, the
  Firebase SDK is never loaded, and the app is exactly as before.
- **Nothing connects on app start.** The SDK is a separate chunk loaded with `import()` the first
  time a party feature is used; the device signs in anonymously then, and stays signed in.
  Firestore keeps its cache in IndexedDB, so changes made with no signal sync later.
- **Live sync (#34).** While a character is in a party, its HP, temp HP, death saves,
  conditions, Exhaustion, spent slots and uses go to its card at the table, and the DM's changes
  come back to the phone (saved in its record). Only changed fields are written, so a player and
  the DM changing different things never undo each other; for the same field the last write
  wins. Changes made with no signal sync when it returns, even if the app was closed. PIN,
  features, spells, inventory and notes never go online. How it works:
  [`src/party/sync.ts`](src/party/sync.ts).
- **Check the setup:** Home › **Parties** › **Party play (online)** (at the bottom) ›
  **Test connection**. It says what is missing (anonymous sign-in off, rules not published,
  no database…).

### Publish the security rules (one time, and after every change to `firestore.rules`)

Works from a phone browser too:

1. Open [the rules file](https://github.com/nikibud/dnd5.5-CheatSheet/blob/main/firestore.rules),
   tap **Raw**, then select all the text and **Copy**.
2. Open [console.firebase.google.com](https://console.firebase.google.com) › project
   **dnd-cheetsheet**.
3. Menu (☰) › **Build** › **Firestore Database** › tab **Rules**.
4. Select everything in the editor, delete it, **paste** the copied rules.
5. Tap **Publish**. (It takes about a minute to apply.)
6. In the app: Home › Parties › Party play › **Test connection** → "✓ Connected".

Also needed once (already done for `dnd-cheetsheet`): **Authentication › Sign-in method ›
Anonymous › Enable** (automatic clean-up of anonymous accounts off), and a Firestore database
(Standard edition).

Recommended: Google Cloud console › APIs & Services › Credentials › the "Browser key" › restrict
it to the website `https://nikibud.github.io/*` (plus `http://localhost:*` for development).

### Rules tests

`npm run test:rules` starts the Firestore emulator (firebase-tools, needs Java 21+, no login: it
uses the demo project `demo-dnd55`) and runs
[`src/party/rules.emulator-test.ts`](src/party/rules.emulator-test.ts): every rule for parties,
DM code, join/leave, live numbers, DM changes and the fight's turn order. CI runs it in the
`rules` job. `npm test` does not need the emulator.

To try the app against local emulators: `npm run emulators`, then in another terminal
`VITE_FIREBASE_EMULATOR=127.0.0.1:8080 VITE_FIREBASE_PROJECT_ID=demo-dnd55
VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo-dnd55.firebaseapp.com
VITE_FIREBASE_APP_ID=1:1:web:1 npm run dev`. Screenshots and checks:
`npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-party.mjs"`.
Parties (create, list, join code, DM code, delete) on two emulated devices:
`npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-parties.mjs"`.
Live sync between a player's phone and the DM (incl. no signal, app closed, signal back):
`npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-party-sync.mjs"`.
The party table (2, 4 and 8 cards at 360px, 390px and landscape, 0 HP, details for DM and player):
`npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-party-table.mjs"`.
The DM tools (damage, conditions, Exhaustion, slots, uses, remove a player) seen on the player's phone:
`npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-dm-controls.mjs"`.
Fight mode (Start fight, turn order, Next turn / End my turn, round 2, late joiner, End fight) on two phones:
`npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-fight.mjs"`.

## Tech

- [Vite](https://vite.dev/) + [Preact](https://preactjs.com/) + TypeScript — small (≈9 kB gzip JS)
  component framework that later card, tab and IndexedDB screens can build on.
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) (Workbox `generateSW`) — web manifest and a
  service worker that precaches the whole build.
- Hash routes (`#/library`, `#/about`) so every screen works on GitHub Pages and offline without
  server rewrites.
- No web fonts or runtime network calls, except party play (Firebase), which connects only when
  a party feature is used.

## Licence & credits

Rules text comes from the System Reference Document 5.2.1 and 5.1 by Wizards of the Coast LLC,
licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode). Full
attribution is on the app’s About screen. Circle of the Moon and Fount of Moonlight are not in the SRD;
their cards (`data/extra/`) are our own short summaries of the 2024 rules, not the book’s text.
Not affiliated with or endorsed by Wizards of the Coast.
