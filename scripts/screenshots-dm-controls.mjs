// Visual check of #36 (F7, DM controls) in Chrome against the Firestore + Auth emulators, plus
// screenshots. Usage (Java 21+, no Firebase login):
//   npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-dm-controls.mjs"
// Two browser contexts are two devices: the DM's phone creates a party; the player's phone joins
// with a level 5 Druid (Mira, 24/31 HP, 1 Wild Shape and 2 level 1 slots spent) and then stays on
// Mira's character page. Boris (another phone) is written as the emulator's admin. Then:
//   - the DM's details for Mira: DM tools (HP, conditions, Exhaustion, slots, uses, Remove) at
//     390px and 360px: no sideways scroll, every tap target ≥ 44px;
//   - the DM deals 10 damage, adds Poisoned, Exhaustion 1, uses a level 1 slot and a Wild Shape:
//     each shows on the player's character page within 2 s and is saved in its IndexedDB record;
//   - Remove: the confirmation dialog (focus on Cancel, Esc cancels only the dialog), then the
//     player's page says "Removed from Friday group" and the phone is off the party.
// Saves compressed PNGs to docs/screenshots/issue-36/.
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const EMU = process.env.FIRESTORE_EMULATOR_HOST;
if (!EMU) {
  console.error('Run under: npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-dm-controls.mjs"');
  process.exit(1);
}
const PROJECT = 'demo-dnd55';
const root = new URL('../', import.meta.url).pathname;
const outDir = process.env.SCREENSHOT_DIR ?? `${root}docs/screenshots/issue-36/`;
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
const health = { maxHp: 31, hp: 24, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0 };
const record = { ...druid5(data), pin: await hashPin(PIN), health, resources: { 'feature-druid-wild-shape': { spent: 1 }, 'slots:1': { spent: 2 } } };

const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

const png = (buf, file) => sharp(buf).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}.png`);
/** The screen from the top down to the end of the table. */
async function tableShot(page, file) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  const box = await page.locator('.party-table-section').boundingBox();
  const vw = page.viewportSize().width;
  await png(await page.screenshot({ animations: 'disabled', fullPage: true, clip: { x: 0, y: 0, width: vw, height: Math.ceil(box.y + box.height + 12) } }), file);
}
async function viewShot(page, file) {
  await page.waitForTimeout(300);
  await png(await page.screenshot({ animations: 'disabled' }), file);
}

// ---- Firestore REST as the emulator's admin ("Bearer owner" bypasses the rules) --------------
const docUrl = (path) => `http://${EMU}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`;
const toValue = (v) => {
  if (v === null) return { nullValue: null };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'number') return { integerValue: String(v) };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
};
async function adminPatch(path, obj) {
  const mask = Object.keys(obj).map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join('&');
  const r = await fetch(`${docUrl(path)}?${mask}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, toValue(v)])) }),
  });
  if (!r.ok) throw new Error(`admin patch ${path}: ${r.status} ${await r.text()}`);
}
const member = (name, classId, level, over = {}) => ({
  ownerUid: `npc-${name}`,
  name,
  speciesId: 'human',
  classId,
  subclassId: null,
  level,
  hp: { current: 30, max: 30, temp: 0 },
  deathSaves: { successes: 0, failures: 0 },
  conditions: [],
  exhaustion: 0,
  slotsSpent: {},
  resourcesSpent: {},
  updatedAt: new Date(),
  updatedBy: 'dm',
  ...over,
});

// ---- build pointed at the emulator ---------------------------------------------------------
Object.assign(process.env, {
  VITE_FIREBASE_EMULATOR: EMU,
  VITE_FIREBASE_API_KEY: 'demo-key',
  VITE_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
  VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1',
});
const outBuild = `${root}.cache/dm-controls-emulator`;
await rm(outBuild, { recursive: true, force: true });
await build({ root, logLevel: 'warn', build: { outDir: outBuild, emptyOutDir: true } });
const server = await preview({ root, build: { outDir: outBuild }, preview: { port: 4198, strictPort: true } });
const base = server.resolvedUrls.local[0];

const browser = await chromium.launch({ executablePath });
async function device(name) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`${name}: page error: ${e.message}`));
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
          tx.oncomplete = () => (req.result.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    r,
  );
}

const sheet = (page) => page.getByRole('dialog', { name: /Mira Thornbloom/ });
const tools = (page) => sheet(page).getByRole('region', { name: 'DM tools' });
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
async function adminGet(path) {
  const r = await fetch(docUrl(path), { headers: { Authorization: 'Bearer owner' } });
  return r.status === 404 ? null : r.json();
}
/** No sideways scroll on the page or inside the sheet; every tap target in the DM tools ≥ 44px. */
async function dmFits(page, label) {
  const r = await page.evaluate(() => {
    const body = document.querySelector('.ptable-sheet-body');
    const tools = document.querySelector('[data-dm-controls]');
    const taps = [...tools.querySelectorAll('button, input')]
      .filter((el) => !el.classList.contains('ptable-hpctl-undo') && el.getClientRects().length)
      .map((el) => ({ t: el.textContent.trim() || el.getAttribute('aria-label') || el.tagName, ...el.getBoundingClientRect().toJSON() }));
    return {
      scroll: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      sheetOver: body.scrollWidth - body.clientWidth,
      small: taps.filter((t) => t.width < 44 || t.height < 44).map((t) => `${t.t} ${Math.round(t.width)}×${Math.round(t.height)}`),
      out: taps.filter((t) => t.right > window.innerWidth || t.left < 0).map((t) => t.t),
      n: taps.length,
    };
  });
  check(r.scroll <= r.vw && r.sheetOver <= 0, `${label}: no sideways scroll (page ${r.scroll} ≤ ${r.vw}, sheet overflow ${r.sheetOver})`);
  check(r.small.length === 0, `${label}: all ${r.n} tap targets in the DM tools ≥ 44px ${r.small.join(', ')}`);
  check(r.out.length === 0, `${label}: nothing outside the screen ${r.out.join(', ')}`);
}
async function scrollTo(page, locator, file) {
  await locator.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await viewShot(page, file);
}
const within2s = async (what, fn) => {
  const t0 = Date.now();
  await fn();
  const ms = Date.now() - t0;
  check(ms <= 2000, `${what} on the player's phone in ${ms} ms (≤ 2 s)`);
};

try {
  const dm = await device('dm');
  await dm.page.goto(`${base}#/parties`);
  await dm.page.getByLabel('Party name').fill('Friday group');
  await dm.page.getByRole('button', { name: 'Create party' }).click();
  await dm.page.getByText('Party created').waitFor({ timeout: 20000 });
  const joinCode = (await dm.page.locator('.party-code', { has: dm.page.getByText('Join code', { exact: true }) }).locator('code').textContent()).trim();
  const partyId = decodeURIComponent(dm.page.url().split('#/party/')[1]);

  // The player joins with Mira, then stays on Mira's character page.
  const player = await device('player');
  const page = player.page;
  await page.goto(`${base}#/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await storeCharacter(page, record);
  await page.reload();
  await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  const partyPanel = page.getByRole('region', { name: 'Party' });
  await partyPanel.getByRole('button', { name: 'Join party' }).click();
  await partyPanel.getByLabel('Join code').fill(joinCode);
  await partyPanel.getByRole('button', { name: 'Join', exact: true }).click();
  await partyPanel.getByRole('link', { name: 'Party table' }).waitFor({ timeout: 20000 });
  await adminPatch(`parties/${partyId}/members/c-boris`, member('Boris', 'fighter', 5, { speciesId: 'dwarf', hp: { current: 40, max: 44, temp: 0 } }));
  const playerUid = (await adminGet(`parties/${partyId}`)).fields.memberUids.arrayValue.values[0].stringValue;

  // The DM opens Mira's details.
  const miraCard = dm.page.getByRole('button', { name: /^Mira Thornbloom,/ });
  await miraCard.waitFor({ timeout: 10000 });
  await miraCard.click();
  await tools(dm.page).waitFor();
  check(true, "DM: Mira's details have the DM tools");
  for (const [w, h] of [[390, 844], [360, 780]]) {
    await dm.page.setViewportSize({ width: w, height: h });
    await dm.page.waitForTimeout(200);
    await dmFits(dm.page, `DM tools ${w}px`);
    await scrollTo(dm.page, tools(dm.page), `dm-tools-hp-${w}`);
    await scrollTo(dm.page, tools(dm.page).getByRole('group', { name: 'Conditions' }), `dm-tools-conditions-${w}`);
    await scrollTo(dm.page, tools(dm.page).getByRole('group', { name: 'Spell slots' }), `dm-tools-slots-uses-${w}`);
  }
  await dm.page.setViewportSize({ width: 390, height: 844 });
  const t = tools(dm.page);
  check((await t.getByRole('group', { name: 'Spell slots' }).textContent()).includes('2 of 4 left'), 'DM: Level 1 slots 2 of 4 left (Druid 5, 2 spent)');
  check((await t.getByRole('group', { name: 'Uses' }).textContent()).includes('1 of 2 left'), 'DM: Wild Shape 1 of 2 left (max from the class table)');

  // The DM's changes, each checked on the player's character page.
  const hpPanel = page.getByRole('region', { name: 'Hit Points' });
  await t.getByLabel('Amount of HP').fill('10');
  await t.getByRole('button', { name: 'Damage', exact: true }).click();
  await t.getByText('Took 10 damage. 14/31 HP.').waitFor();
  await within2s('Damage 10 → 14 HP', () => page.locator('.hp-current').getByText('14', { exact: true }).waitFor({ timeout: 5000 }));
  await scrollTo(dm.page, t, 'dm-damage-390');

  await t.getByRole('button', { name: /Poisoned/ }).click();
  await within2s('Poisoned', () => hpPanel.locator('.cond-item', { hasText: 'Poisoned' }).waitFor({ timeout: 5000 }));
  await t.getByRole('button', { name: 'Exhaustion: one level more' }).click();
  await within2s('Exhaustion 1', () => hpPanel.locator('.cond-item', { hasText: 'Exhaustion 1' }).waitFor({ timeout: 5000 }));
  await t.getByRole('button', { name: 'Use a level 1 slot (2 of 4 left)' }).click();
  await t.getByRole('button', { name: 'Use one of Wild Shape (1 of 2 left)' }).click();
    // Slots are on the Spells tab (not mounted now): checked in the saved record below, then on that tab.
  await within2s('Wild Shape used (0/2 left)', () => page.locator('.res-row[data-pool="feature-druid-wild-shape"] .res-left').getByText('0/2').waitFor({ state: 'attached', timeout: 5000 }));
  await scrollTo(dm.page, t.getByRole('group', { name: 'Conditions' }), 'dm-conditions-set-390');

  await page.waitForTimeout(600);
  const saved = await savedRecord(page, record.id);
  check(saved.health.hp === 14 && saved.health.conditions.includes('poisoned') && saved.health.exhaustion === 1, `saved on the player's phone: ${saved.health.hp} HP, ${saved.health.conditions}, Exhaustion ${saved.health.exhaustion}`);
  check(saved.resources['slots:1']?.spent === 3 && saved.resources['feature-druid-wild-shape']?.spent === 2, `saved on the player's phone: slots:1 spent ${saved.resources['slots:1']?.spent}, Wild Shape spent ${saved.resources['feature-druid-wild-shape']?.spent}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await hpPanel.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await viewShot(page, 'player-page-after-dm-390');
  await page.locator('.res-row[data-pool="feature-druid-wild-shape"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await viewShot(page, 'player-page-uses-after-dm-390');
  await page.getByRole('tab', { name: /Spells/ }).click();
  const slotLeft = page.locator('.slot-row[data-level="1"] .slot-left');
  await slotLeft.waitFor({ timeout: 5000 });
  check((await slotLeft.textContent()).startsWith('1 of 4'), `Spells tab: ${(await slotLeft.textContent()).trim()}`);
  await page.locator('.slot-row[data-level="1"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await viewShot(page, 'player-page-slots-after-dm-390');
  await page.getByRole('tab', { name: /Features|Actions/ }).first().click();
  await page.setViewportSize({ width: 360, height: 780 });
  check((await page.evaluate(() => document.documentElement.scrollWidth)) <= 360, "player's page at 360px: no sideways scroll");
  await page.setViewportSize({ width: 390, height: 844 });

  // Remove Mira: confirmation first.
  const removeBtn = t.getByRole('button', { name: 'Remove Mira Thornbloom from the party' });
  await removeBtn.click();
  const confirm = dm.page.getByRole('alertdialog', { name: 'Remove Mira Thornbloom?' });
  await confirm.waitFor();
  check(await confirm.getByRole('button', { name: 'Cancel' }).evaluate((el) => el === document.activeElement), 'confirm: focus starts on Cancel');
  await viewShot(dm.page, 'remove-confirm-390');
  await dm.page.setViewportSize({ width: 360, height: 780 });
  await viewShot(dm.page, 'remove-confirm-360');
  check((await dm.page.evaluate(() => document.documentElement.scrollWidth)) <= 360, 'confirm at 360px: no sideways scroll');
  const cb = await confirm.getByRole('button', { name: 'Yes, remove' }).boundingBox();
  check(cb.height >= 44 && cb.x + cb.width <= 360, `confirm buttons fit and are ≥ 44px (${Math.round(cb.height)})`);
  await dm.page.setViewportSize({ width: 390, height: 844 });
  await dm.page.keyboard.press('Escape');
  await confirm.waitFor({ state: 'detached' });
  check(await tools(dm.page).isVisible(), 'Esc closes only the confirmation; the details stay open');
  check((await adminGet(`parties/${partyId}/members/${record.id}`)) !== null, 'cancelled: nothing deleted');
  await removeBtn.click();
  await confirm.getByRole('button', { name: 'Yes, remove' }).click();
  await sheet(dm.page).getByText('Mira Thornbloom has left the table.').waitFor({ timeout: 10000 });
  check(true, "DM: the details say Mira has left the table");
  await partyPanel.getByText('Removed from Friday group.').waitFor({ timeout: 10000 });
  check(true, 'player: "Removed from Friday group" on the character page');
  const uids = ((await adminGet(`parties/${partyId}`)).fields.memberUids.arrayValue.values ?? []).map((v) => v.stringValue);
  check(!uids.includes(playerUid), "removed: the player's phone is off the party (memberUids)");
  check((await adminGet(`parties/${partyId}/members/${record.id}`)) === null, "removed: Mira's online card is deleted");
  check((await savedRecord(page, record.id)).health.hp === 14, 'player: the character stays on the phone with its numbers');
  await partyPanel.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await viewShot(page, 'player-removed-390');
  await sheet(dm.page).getByRole('button', { name: 'Close details' }).click();
  await tableShot(dm.page, 'dm-table-after-remove-390');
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
