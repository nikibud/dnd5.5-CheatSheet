// Real-flow check of #34 (live sync of HP, conditions, slots and uses) in Chrome against the
// Firestore + Auth emulators, plus screenshots. Usage (Java 21+, no Firebase login):
//   npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-party-sync.mjs"
// Two browser contexts are two devices (each its own anonymous user): the DM's phone creates a
// party and watches it; the player's phone joins with a level 5 Druid. Then:
//   1. the player takes 7 damage, adds Poisoned and spends Wild Shape → the DM's screen updates;
//   2. the DM changes HP and conditions (as the emulator's admin: the DM's buttons are #36) →
//      the player's page updates and the change is saved in the phone's IndexedDB record;
//   3. no signal: the player takes damage, closes the app, opens it again (still no signal,
//      served by the service worker), then the signal returns → the change reaches the server.
// Saves compressed PNGs (390px wide) to docs/screenshots/issue-34/ and checks 360px for
// sideways scroll. Set CHROME_PATH for another browser.
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const EMU = process.env.FIRESTORE_EMULATOR_HOST;
if (!EMU) {
  console.error('Run under: npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-party-sync.mjs"');
  process.exit(1);
}
const PROJECT = 'demo-dnd55';
const root = new URL('../', import.meta.url).pathname;
const outDir = process.env.SCREENSHOT_DIR ?? `${root}docs/screenshots/issue-34/`;
await mkdir(outDir, { recursive: true });
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/opt/pw-browsers/chromium');

const { makeRulesData } = await import(`${root}src/character/rules.ts`);
const { druid5 } = await import(`${root}src/character/testCharacters.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const health = { maxHp: 31, hp: 31, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0 };
const record = { ...druid5(data), pin: await hashPin(PIN), health, resources: {} };
const WS = 'feature-druid-wild-shape';

const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};
const hpPanel = (page) => page.getByRole('region', { name: 'Hit Points' });
const hpText = (page) => hpPanel(page).locator('.hp-numbers .visually-hidden').textContent();
const partyPanel = (page) => page.getByRole('region', { name: 'Party' });
// #35: the DM's screen is a card table now; a card's accessible name says its HP and conditions.
const dmCard = (page) => page.locator('.ptable-card').first();
const dmLine = (page) => ({
  waitFor: (o) => dmCard(page).waitFor(o),
  textContent: async () => (await dmCard(page).getAttribute('aria-label')).replace(/^.*? level \d+, /, ''),
});

async function shot(page, file, locator) {
  await page.waitForTimeout(200);
  if (locator) {
    const box = await locator.boundingBox();
    const y = box.y + (await page.evaluate(() => window.scrollY));
    await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, y - 90));
    await page.waitForTimeout(150);
  }
  const buf = await page.screenshot({ animations: 'disabled' });
  await sharp(buf).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}.png`);
}
async function noSideScroll(page, label) {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(100);
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= 360, `${label}: no sideways scroll at 360px (scrollWidth ${w})`);
  await page.setViewportSize({ width: 390, height: 844 });
}

/** Firestore REST as the emulator's admin ("Bearer owner" bypasses the rules). */
const docUrl = (path) => `http://${EMU}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`;
async function adminGet(path) {
  const r = await fetch(docUrl(path), { headers: { Authorization: 'Bearer owner' } });
  return r.status === 404 ? null : r.json();
}
async function adminPatch(path, fields) {
  const mask = Object.keys(fields).map((f) => `updateMask.fieldPaths=${f}`).join('&');
  const r = await fetch(`${docUrl(path)}?${mask}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (!r.ok) throw new Error(`admin patch: ${r.status} ${await r.text()}`);
}
const int = (n) => ({ integerValue: String(n) });
const serverHp = async (path) => Number((await adminGet(path))?.fields?.hp?.mapValue?.fields?.current?.integerValue);

/** Waits until fn() is truthy; returns the milliseconds it took (or Infinity). */
async function timeUntil(fn, max = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < max) {
    if (await fn().catch(() => false)) return Date.now() - t0;
    await new Promise((r) => setTimeout(r, 50));
  }
  return Infinity;
}

// ---- build pointed at the emulator ---------------------------------------------------------
Object.assign(process.env, {
  VITE_FIREBASE_EMULATOR: EMU,
  VITE_FIREBASE_API_KEY: 'demo-key',
  VITE_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
  VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1',
});
const outBuild = `${root}.cache/party-sync-emulator`;
await rm(outBuild, { recursive: true, force: true });
await build({ root, logLevel: 'warn', build: { outDir: outBuild, emptyOutDir: true } });
const server = await preview({ root, build: { outDir: outBuild }, preview: { port: 4196, strictPort: true } });
const base = server.resolvedUrls.local[0];

const browser = await chromium.launch({ executablePath });
async function device(name, serviceWorkers = 'block') {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers });
  const watch = (page) => {
    page.on('pageerror', (e) => failures.push(`${name}: page error: ${e.message}`));
  };
  const page = await context.newPage();
  watch(page);
  return { context, page, watch };
}

async function storeCharacter(page, r) {
  await page.evaluate(
    (r) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('dnd55', 1);
        req.onupgradeneeded = () => {
          const store = req.result.createObjectStore('characters', { keyPath: 'id' });
          store.createIndex('nameKey', 'nameKey', { unique: true });
        };
        req.onsuccess = () => {
          const tx = req.result.transaction('characters', 'readwrite');
          tx.objectStore('characters').put(r);
          tx.oncomplete = () => (req.result.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    r,
  );
}
const savedRecord = (page, id) =>
  page.evaluate(
    (id) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('dnd55');
        req.onsuccess = () => {
          const get = req.result.transaction('characters').objectStore('characters').get(id);
          get.onsuccess = () => (req.result.close(), resolve(get.result ?? null));
          get.onerror = () => reject(get.error);
        };
        req.onerror = () => reject(req.error);
      }),
    id,
  );
async function openCharacter(page) {
  await page.goto(`${base}#/`);
  await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
}

try {
  // DM's phone: create the party and stay on it.
  const dm = await device('dm');
  await dm.page.goto(`${base}#/parties`);
  await dm.page.getByLabel('Party name').fill('Friday group');
  await dm.page.getByRole('button', { name: 'Create party' }).click();
  await dm.page.getByText('Party created').waitFor({ timeout: 20000 });
  const joinCode = (await dm.page.locator('.party-code', { has: dm.page.getByText('Join code', { exact: true }) }).locator('code').textContent()).trim();
  const partyId = decodeURIComponent(dm.page.url().split('#/party/')[1]);
  const memberPath = `parties/${partyId}/members/${record.id}`;

  // Player's phone (service worker on, so the app opens with no signal later).
  const player = await device('player', 'allow');
  let page = player.page;
  await page.goto(`${base}#/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await storeCharacter(page, record);
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.controller !== null || new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r)));
  await openCharacter(page);
  await partyPanel(page).getByRole('button', { name: 'Join party' }).click();
  await partyPanel(page).getByLabel('Join code').fill(joinCode);
  await partyPanel(page).getByRole('button', { name: 'Join', exact: true }).click();
  await partyPanel(page).getByRole('link', { name: 'Party table' }).waitFor({ timeout: 20000 });
  check((await savedRecord(page, record.id))?.party?.synced?.hp?.current === 31, 'joined: the synced base is saved on the phone');

  await dmLine(dm.page).waitFor({ timeout: 10000 });
  check((await dmLine(dm.page).textContent()) === '31 of 31 HP', 'DM sees 31 of 31 HP');
  await shot(dm.page, 'dm-before', dm.page.locator('.ptable'));
  await shot(page, 'player-before', hpPanel(page));

  // 1. Player → DM
  await hpPanel(page).getByRole('textbox', { name: 'Amount of HP' }).fill('7');
  await hpPanel(page).getByRole('button', { name: 'Damage', exact: true }).click();
  const tDamage = await timeUntil(async () => (await dmLine(dm.page).textContent()).startsWith('24 of 31 HP'));
  check(tDamage < 2000, `player's 7 damage shows on the DM's screen in ${tDamage} ms (< 2 s)`);
  await hpPanel(page).locator('.cond-toggle').click();
  await hpPanel(page).locator('.cond-chip', { hasText: 'Poisoned' }).click();
  await hpPanel(page).locator('.cond-toggle').click();
  await page.locator(`.res-panel [data-pool="${WS}"]`).getByRole('button', { name: /^Use / }).click();
  const tMore = await timeUntil(async () => (await dmLine(dm.page).textContent()) === '24 of 31 HP, Poisoned');
  check(tMore < 2000, `Poisoned shows on the DM's table in ${tMore} ms`);
  check((await timeUntil(async () => (await adminGet(memberPath))?.fields?.resourcesSpent?.mapValue?.fields?.[WS]?.integerValue === '1')) < 2000, 'the Wild Shape use reached the party');
  const online = await adminGet(memberPath);
  check(!/pin|inventory|notes|spells|features|salt|hash/i.test(JSON.stringify(Object.keys(online.fields))), 'online card holds only the listed fields');
  check(Object.keys(online.fields).length === 14, `online card has exactly the 14 member fields (${Object.keys(online.fields).length})`);
  await shot(page, 'player-changed', hpPanel(page));
  await shot(dm.page, 'dm-sees-player-change', dm.page.locator('.ptable'));
  await noSideScroll(page, 'player page in a party');
  await noSideScroll(dm.page, 'DM party screen');

  // 2. DM → player (admin write = what #36's buttons will send)
  await page.locator('.use-toast-close').click().catch(() => undefined);
  await adminPatch(memberPath, {
    hp: { mapValue: { fields: { current: int(17), max: int(31), temp: int(5) } } },
    conditions: { arrayValue: { values: [{ stringValue: 'poisoned' }, { stringValue: 'prone' }] } },
    updatedBy: { stringValue: 'dm' },
  });
  const tDm = await timeUntil(async () => (await hpText(page)).startsWith('17 of 31 HP'));
  check(tDm < 2000, `DM's change (17 HP, +5 temp, Prone) shows on the player's page in ${tDm} ms (< 2 s)`);
  check(await hpPanel(page).getByText('+5 temp').isVisible(), "player's page shows the DM's +5 temp HP");
  await page.waitForTimeout(300);
  const saved = await savedRecord(page, record.id);
  check(saved?.health?.hp === 17 && saved.health.tempHp === 5 && saved.health.conditions.join() === 'poisoned,prone', "DM's change is saved in the player's IndexedDB record");
  check(saved?.resources?.[WS]?.spent === 1, 'the Wild Shape use is still there (only changed fields applied)');
  check((await serverHp(memberPath)) === 17, 'no echo: the server still has the DM value');
  await shot(page, 'player-sees-dm-change', hpPanel(page));
  await shot(dm.page, 'dm-after-dm-change', dm.page.locator('.ptable'));

  // 3. No signal → change → app closed → opened again with no signal → signal back
  await player.context.setOffline(true);
  await page.waitForTimeout(300);
  await hpPanel(page).getByRole('textbox', { name: 'Amount of HP' }).fill('10');
  await hpPanel(page).getByRole('button', { name: 'Damage', exact: true }).click(); // 5 temp first, then 17 → 12
  check((await hpText(page)).startsWith('12 of 31 HP'), 'offline: damage works on the phone (12/31)');
  await page.waitForTimeout(500);
  await page.close();
  check((await serverHp(memberPath)) === 17, 'app closed with no signal: the server still has 17');
  page = await player.context.newPage();
  player.watch(page);
  await openCharacter(page);
  check((await hpText(page)).startsWith('12 of 31 HP'), 'opened again with no signal: the phone still shows 12/31');
  await shot(page, 'offline-reopened', hpPanel(page));
  await player.context.setOffline(false);
  const tBack = await timeUntil(async () => (await serverHp(memberPath)) === 12, 20000);
  check(tBack < 20000, `signal back: the offline change reached the party in ${tBack} ms`);
  const tDmBack = await timeUntil(async () => (await dmLine(dm.page).textContent()).startsWith('12 of 31 HP'));
  check(tDmBack < 5000, "the DM's screen shows 12/31 after the signal returns");
  await shot(dm.page, 'dm-after-reconnect', dm.page.locator('.ptable'));

  // Side by side (player left, DM right), for the PR.
  for (const [file, left, right] of [
    ['side-by-side-1-before', 'player-before', 'dm-before'],
    ['side-by-side-2-player-change', 'player-changed', 'dm-sees-player-change'],
    ['side-by-side-3-dm-change', 'player-sees-dm-change', 'dm-after-dm-change'],
    ['side-by-side-4-offline-synced', 'offline-reopened', 'dm-after-reconnect'],
  ]) {
    const [a, b] = await Promise.all([left, right].map((f) => sharp(`${outDir}${f}.png`).resize(390).toBuffer()));
    await sharp({ create: { width: 796, height: 844, channels: 3, background: '#3b2a1a' } })
      .composite([{ input: a, left: 0, top: 0 }, { input: b, left: 406, top: 0 }])
      .png({ palette: true, quality: 85, compressionLevel: 9 })
      .toFile(`${outDir}${file}.png`);
  }
} catch (e) {
  failures.push(String(e?.stack ?? e));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (failures.length) {
  console.error(`\n${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nScreenshots in ${outDir}`);
