// Real-flow check of #33 (join and leave a party with a character) in Chrome against the
// Firestore + Auth emulators, plus screenshots. Usage (Java 21+, no Firebase login):
//   npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-party-join.mjs"
// Two browser contexts are two devices (each its own anonymous user): the DM's phone creates a
// party in the app; the player's phone stores a level 5 Druid, unlocks it with its PIN and joins
// from the character page. The DM removing the player is done as the emulator's admin (the
// Remove button is #36), which is what the player's phone sees either way: its card is gone.
// Saves compressed PNGs (390px wide) to docs/screenshots/issue-33/ and checks 360px for
// sideways scroll. Set CHROME_PATH for another browser.
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const EMU = process.env.FIRESTORE_EMULATOR_HOST;
if (!EMU) {
  console.error('Run under: npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-party-join.mjs"');
  process.exit(1);
}
const PROJECT = 'demo-dnd55';
const root = new URL('../', import.meta.url).pathname;
const outDir = process.env.SCREENSHOT_DIR ?? `${root}docs/screenshots/issue-33/`;
await mkdir(outDir, { recursive: true });
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/opt/pw-browsers/chromium');

// The character, built with the app's own code (Node strips the TypeScript types).
const { makeRulesData } = await import(`${root}src/character/rules.ts`);
const { druid5 } = await import(`${root}src/character/testCharacters.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const health = { maxHp: 31, hp: 24, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: ['poisoned'], exhaustion: 0 };
const record = { ...druid5(data), pin: await hashPin(PIN), health };

const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};
const panel = (page) => page.getByRole('region', { name: 'Party' });

/** Screenshot with the Party block near the top of the screen. */
async function save(page, file) {
  await page.waitForTimeout(150);
  const box = await panel(page).boundingBox();
  await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, box.y + (await page.evaluate(() => window.scrollY)) - 260));
  await page.waitForTimeout(150);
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
async function admin(method, path) {
  const r = await fetch(`http://${EMU}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, {
    method,
    headers: { Authorization: 'Bearer owner' },
  });
  return r.status === 404 ? null : r.json();
}

// ---- build pointed at the emulator ---------------------------------------------------------
Object.assign(process.env, {
  VITE_FIREBASE_EMULATOR: EMU,
  VITE_FIREBASE_API_KEY: 'demo-key',
  VITE_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
  VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1',
});
const outBuild = `${root}.cache/party-join-emulator`;
await rm(outBuild, { recursive: true, force: true });
await build({ root, logLevel: 'warn', build: { outDir: outBuild, emptyOutDir: true } });
const server = await preview({ root, build: { outDir: outBuild }, preview: { port: 4195, strictPort: true } });
const base = server.resolvedUrls.local[0];

const browser = await chromium.launch({ executablePath });
async function device(name) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`${name}: page error: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && console.log(`  [${name} console] ${m.text()}`));
  return { context, page };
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
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    r,
  );
}

const savedParty = (page, id) =>
  page.evaluate(
    (id) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('dnd55');
        req.onsuccess = () => {
          const get = req.result.transaction('characters').objectStore('characters').get(id);
          get.onsuccess = () => {
            req.result.close();
            resolve(get.result?.party ?? null);
          };
          get.onerror = () => reject(get.error);
        };
        req.onerror = () => reject(req.error);
      }),
    id,
  );

try {
  // DM's phone: create a party, read its join code.
  const dm = await device('dm');
  await dm.page.goto(`${base}#/parties`);
  await dm.page.getByLabel('Party name').fill('Friday group');
  await dm.page.getByRole('button', { name: 'Create party' }).click();
  await dm.page.getByText('Party created').waitFor({ timeout: 20000 });
  const joinCode = (
    await dm.page.locator('.party-code', { has: dm.page.getByText('Join code', { exact: true }) }).locator('code').textContent()
  ).trim();
  const partyId = decodeURIComponent(dm.page.url().split('#/party/')[1]);
  check(/^[A-HJ-NP-Z2-9]{6}$/.test(joinCode), `DM created a party (${joinCode})`);

  // Player's phone: open the character with its PIN.
  const player = await device('player');
  const page = player.page;
  await page.goto(`${base}#/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await storeCharacter(page, record);
  await page.reload();
  await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check(await panel(page).getByRole('button', { name: 'Join party' }).isVisible(), 'character page: Join party');
  check(await panel(page).evaluate((el) => getComputedStyle(el).borderTopStyle !== 'none'), 'Party block is styled (stylesheet loaded)');
  await save(page, 'join-party-button');
  await noSideScroll(page, 'Join party');

  // Wrong code
  await panel(page).getByRole('button', { name: 'Join party' }).click();
  await panel(page).getByLabel('Join code').fill('ZZZ222');
  await panel(page).getByRole('button', { name: 'Join', exact: true }).click();
  await panel(page).getByRole('alert').waitFor({ timeout: 20000 });
  check((await panel(page).getByRole('alert').textContent()) === 'No party with that code', 'wrong code: "No party with that code"');
  check((await admin('GET', `parties/${partyId}/members/${record.id}`)) === null, 'wrong code: nothing written');
  check((await savedParty(page, record.id)) === null, 'wrong code: no party link saved');
  await save(page, 'join-wrong-code');
  await noSideScroll(page, 'wrong code');

  // Right code, typed loosely (lower case, a space)
  await panel(page).getByLabel('Join code').fill(`${joinCode.slice(0, 3).toLowerCase()} ${joinCode.slice(3).toLowerCase()}`);
  await panel(page).getByRole('button', { name: 'Join', exact: true }).click();
  await panel(page).getByRole('link', { name: 'Party table' }).waitFor({ timeout: 20000 });
  check(await panel(page).getByText('Friday group').isVisible(), 'joined: party name shown');
  check(await panel(page).getByRole('button', { name: 'Leave party' }).isVisible(), 'joined: Leave party');
  const card = await admin('GET', `parties/${partyId}/members/${record.id}`);
  const f = card?.fields ?? {};
  check(f.name?.stringValue === 'Mira Thornbloom' && f.level?.integerValue === '5', 'joined: summary written online');
  check(f.hp?.mapValue?.fields?.current?.integerValue === '24' && f.hp?.mapValue?.fields?.max?.integerValue === '31', 'joined: HP 24/31 written online');
  check(!JSON.stringify(card).includes('pin'), 'joined: no PIN online');
  check((await savedParty(page, record.id))?.partyId === partyId, 'joined: party link saved on the phone');
  await save(page, 'joined-party');
  await noSideScroll(page, 'joined');

  // DM sees the character at the table
  await dm.page.getByText('Mira Thornbloom').waitFor({ timeout: 10000 });
  check(true, 'DM: the character appears at the table');

  // Party table button opens the table; Back returns
  await panel(page).getByRole('link', { name: 'Party table' }).click();
  await page.getByRole('heading', { name: 'Friday group', level: 1 }).waitFor({ timeout: 20000 });
  check(page.url().includes(`#/party/${partyId}`), 'Party table opens the party');
  await page.goBack();
  await page.getByLabel(/^Enter .*PIN$/).or(page.getByRole('tablist', { name: 'Character sections' })).first().waitFor();
  if (await page.getByLabel(/^Enter .*PIN$/).isVisible()) await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await panel(page).getByRole('link', { name: 'Party table' }).waitFor({ timeout: 20000 });

  // Leave party (confirmed)
  await panel(page).getByRole('button', { name: 'Leave party' }).click();
  await save(page, 'leave-confirm');
  await panel(page).getByRole('button', { name: 'Leave party' }).click();
  await panel(page).getByText(/You left Friday group/).waitFor({ timeout: 20000 });
  check((await admin('GET', `parties/${partyId}/members/${record.id}`)) === null, 'leave: online card deleted');
  check((await savedParty(page, record.id)) === null, 'leave: party link cleared');
  check(await page.getByRole('region', { name: 'Hit Points' }).getByText('24').first().isVisible(), 'leave: HP still on the phone');
  await save(page, 'left-party');
  await noSideScroll(page, 'left');

  // Join again, then the DM removes the character (while the page is open)
  await panel(page).getByRole('button', { name: 'Join party' }).click();
  await panel(page).getByLabel('Join code').fill(joinCode);
  await panel(page).getByRole('button', { name: 'Join', exact: true }).click();
  await panel(page).getByRole('link', { name: 'Party table' }).waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  await admin('DELETE', `parties/${partyId}/members/${record.id}`);
  await panel(page).getByText('Removed from Friday group.').waitFor({ timeout: 10000 });
  check(true, 'DM removed: "Removed from Friday group" shown');
  check(await panel(page).getByRole('button', { name: 'Join party' }).isVisible(), 'DM removed: back to Join party');
  await page.waitForFunction(() => true);
  check((await savedParty(page, record.id)) === null, 'DM removed: party link cleared');
  await save(page, 'removed-by-dm');
  await noSideScroll(page, 'removed');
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
