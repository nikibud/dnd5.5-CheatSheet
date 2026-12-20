// Visual check of #38 (F9, fight mode and turn order) in Chrome against the Firestore + Auth
// emulators, plus screenshots. Usage (Java 21+, no Firebase login):
//   npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-fight.mjs"
// Devices: the DM's phone creates a party; the player's phone joins with Mira (a level 5 Druid)
// and keeps two tabs open: Mira's character page and the party table. Boris (another phone) is
// written as the emulator's admin. Then: the Start fight dialog (a duplicate number blocks it),
// the fight on both phones (order, round, glow, the DM's own card), Next turn and End my turn
// (on the table and on the character page) each showing on the other phone within 2 s, the wrap
// to round 2, a late joiner going last and a removed player dropping out, and End fight.
// Saves compressed PNGs to docs/screenshots/issue-38/.
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const EMU = process.env.FIRESTORE_EMULATOR_HOST;
if (!EMU) {
  console.error('Run under: npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-fight.mjs"');
  process.exit(1);
}
const PROJECT = 'demo-dnd55';
const root = new URL('../', import.meta.url).pathname;
const outDir = process.env.SCREENSHOT_DIR ?? `${root}docs/screenshots/issue-38/`;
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
const outBuild = `${root}.cache/fight-emulator`;
await rm(outBuild, { recursive: true, force: true });
await build({ root, logLevel: 'warn', build: { outDir: outBuild, emptyOutDir: true } });
const server = await preview({ root, build: { outDir: outBuild }, preview: { port: 4199, strictPort: true } });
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

async function adminGet(path) {
  const r = await fetch(docUrl(path), { headers: { Authorization: 'Bearer owner' } });
  return r.status === 404 ? null : r.json();
}
const within2s = async (what, fn) => {
  const t0 = Date.now();
  await fn();
  const ms = Date.now() - t0;
  check(ms <= 2000, `${what} in ${ms} ms (≤ 2 s)`);
};
async function adminDelete(path) {
  const r = await fetch(docUrl(path), { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  if (!r.ok) throw new Error(`admin delete ${path}: ${r.status}`);
}
const fightOf = async (partyId) => {
  const f = (await adminGet(`parties/${partyId}`)).fields.fight;
  if (!f.mapValue) return null;
  const m = f.mapValue.fields;
  return {
    round: Number(m.round.integerValue),
    currentIndex: Number(m.currentIndex.integerValue),
    turn: Number(m.turn.integerValue),
    order: (m.order.arrayValue.values ?? []).map((v) => [v.mapValue.fields.id.stringValue, Number(v.mapValue.fields.position.integerValue)]),
  };
};
/** No sideways scroll; every visible button / input inside `sel` is ≥ 44px and on screen. */
async function fits(page, sel, label) {
  const r = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const taps = [...root.querySelectorAll('button, input')]
      .filter((el) => el.getClientRects().length)
      .map((el) => ({ t: el.textContent.trim() || el.getAttribute('aria-label') || el.id, ...el.getBoundingClientRect().toJSON() }));
    return {
      scroll: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      small: taps.filter((t) => t.width < 44 || t.height < 44).map((t) => `${t.t} ${Math.round(t.width)}×${Math.round(t.height)}`),
      out: taps.filter((t) => t.right > window.innerWidth + 0.5 || t.left < 0).map((t) => t.t),
      n: taps.length,
    };
  }, sel);
  check(r.scroll <= r.vw, `${label}: no sideways scroll (${r.scroll} ≤ ${r.vw})`);
  check(r.small.length === 0, `${label}: all ${r.n} tap targets ≥ 44px ${r.small.join(', ')}`);
  check(r.out.length === 0, `${label}: nothing outside the screen ${r.out.join(', ')}`);
}
const glowing = (page) => page.locator('.ptable-card--turn').getAttribute('data-seat');


try {
  const dm = await device('dm');
  await dm.page.goto(`${base}#/parties`);
  await dm.page.getByLabel('Party name').fill('Friday group');
  await dm.page.getByRole('button', { name: 'Create party' }).click();
  await dm.page.getByText('Party created').waitFor({ timeout: 20000 });
  const joinCode = (await dm.page.locator('.party-code', { has: dm.page.getByText('Join code', { exact: true }) }).locator('code').textContent()).trim();
  const partyId = decodeURIComponent(dm.page.url().split('#/party/')[1]);

  // The player joins with Mira on the character page, then opens the table in a second tab.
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
  const table = await player.context.newPage();
  table.on('pageerror', (e) => failures.push(`player table: page error: ${e.message}`));
  await table.goto(`${base}#/party/${encodeURIComponent(partyId)}`);
  await table.getByRole('button', { name: /^Boris,/ }).waitFor({ timeout: 15000 });
  check(!(await table.getByRole('button', { name: /Start fight/ }).count()), 'player: no Start fight button');

  // ---- Start fight dialog --------------------------------------------------------------------
  await dm.page.getByRole('button', { name: /^Boris,/ }).waitFor({ timeout: 10000 });
  await dm.page.getByRole('button', { name: /Start fight/ }).click();
  const dlg = dm.page.getByRole('dialog', { name: 'Start fight' });
  await dlg.waitFor();
  const start = dlg.getByRole('button', { name: 'Start fight' });
  check(await start.isDisabled(), 'Start fight is off until everyone has a number');
  await viewShot(dm.page, 'dm-start-dialog-empty-390');
  await dlg.getByLabel(/^DM/).fill('1');
  await dlg.getByLabel('Mira Thornbloom').fill('2');
  await dlg.getByLabel('Boris').fill('2');
  const err = dlg.getByRole('alert');
  check((await err.textContent()) === 'Two have number 2. Give each a different number.', `duplicate error: "${await err.textContent()}"`);
  check(await start.isDisabled(), 'a duplicate keeps Start fight off');
  await viewShot(dm.page, 'dm-start-dialog-duplicate-390');
  await dm.page.setViewportSize({ width: 360, height: 780 });
  await fits(dm.page, '.fight-dialog', 'Start fight dialog 360px');
  await viewShot(dm.page, 'dm-start-dialog-duplicate-360');
  await dm.page.setViewportSize({ width: 390, height: 844 });
  await dlg.getByLabel('Boris').fill('3');
  check(await start.isEnabled(), 'all different: Start fight is on');
  await viewShot(dm.page, 'dm-start-dialog-ready-390');
  await start.click();
  await dlg.waitFor({ state: 'detached' });

  // ---- the fight on both phones --------------------------------------------------------------
  await within2s("fight shows on the player's table", () => table.getByText('Round 1').waitFor({ timeout: 5000 }));
  check((await table.locator('.fight-now').textContent()) === 'DM’s turn', `player table: "${await table.locator('.fight-now').textContent()}"`);
  check((await table.locator('.fight-entry').allTextContents()).join(' | ') === '1DM | 2Mira Thornbloom | 3Boris', `order: ${(await table.locator('.fight-entry').allTextContents()).join(' | ')}`);
  check((await glowing(table)) === 'dm', 'the DM card glows on the DM’s turn');
  check(!(await table.getByRole('button', { name: 'End my turn' }).count()), 'player: no End my turn on the DM’s turn');
  check(!(await table.getByRole('button', { name: 'Next turn' }).count()), 'player: no Next turn');
  await tableShot(dm.page, 'dm-table-fight-dm-turn-390');
  await tableShot(table, 'player-table-fight-dm-turn-390');
  await page.bringToFront();
  await within2s('character page shows the fight', () => partyPanel.getByText(/Round 1/).waitFor({ timeout: 5000 }));
  check((await partyPanel.locator('.fight-notice-now').textContent()) === 'DM’s turn (number 1).', `character page: ${await partyPanel.locator('.fight-notice-now').textContent()}`);

  await dm.page.getByRole('button', { name: 'Next turn' }).click();
  await within2s("Next turn → Mira's card glows on the player's table", async () => {
    await table.locator('.ptable-card--turn.ptable-card--mine').waitFor({ timeout: 5000 });
  });
  check((await table.locator('.fight-now').textContent()) === 'Your turn', 'player table says "Your turn"');
  check((await table.locator('.ptable-card--mine .ptable-turn-label').textContent()) === 'Your turn', 'own card says "Your turn"');
  await table.setViewportSize({ width: 360, height: 780 });
  await fits(table, '.fight-bar', 'player fight bar 360px');
  await tableShot(table, 'player-table-my-turn-360');
  await table.setViewportSize({ width: 390, height: 844 });
  await tableShot(table, 'player-table-my-turn-390');
  await tableShot(dm.page, 'dm-table-mira-turn-390');

  // End my turn on the table → Boris; DM sees it.
  await table.getByRole('button', { name: 'End my turn' }).click();
  await within2s("End my turn → Boris's turn on the DM's table", () => dm.page.locator('.ptable-card--turn[data-seat="c-boris"]').waitFor({ timeout: 5000 }));
  check(!(await table.getByRole('button', { name: 'End my turn' }).count()), 'End my turn is gone after the turn');
  await tableShot(dm.page, 'dm-table-boris-turn-390');

  // Next turn after the last: back to 1, round 2.
  await dm.page.getByRole('button', { name: 'Next turn' }).click();
  await within2s('wrap to round 2 on the player\'s table', () => table.getByText('Round 2').waitFor({ timeout: 5000 }));
  check((await glowing(table)) === 'dm', 'round 2 starts with number 1 (the DM)');
  check((await fightOf(partyId)).round === 2, 'stored: round 2');
  await tableShot(dm.page, 'dm-table-round2-390');
  await dm.page.setViewportSize({ width: 360, height: 780 });
  await fits(dm.page, '.fight-bar', 'DM fight bar 360px');
  await tableShot(dm.page, 'dm-table-round2-360');
  await dm.page.setViewportSize({ width: 390, height: 844 });

  // On the character page: Mira's turn and End my turn there.
  await dm.page.getByRole('button', { name: 'Next turn' }).click();
  await within2s('"Your turn!" on the character page', () => partyPanel.getByText('Your turn!').waitFor({ timeout: 5000 }));
  await partyPanel.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await viewShot(page, 'player-page-my-turn-390');
  await page.setViewportSize({ width: 360, height: 780 });
  await fits(page, '.fight-notice', 'character page turn notice 360px');
  await page.setViewportSize({ width: 390, height: 844 });
  // DM and player end the same turn at once: it moves on only once.
  const before = await fightOf(partyId);
  await Promise.all([partyPanel.getByRole('button', { name: 'End my turn' }).click(), dm.page.getByRole('button', { name: 'Next turn' }).click()]);
  await dm.page.waitForTimeout(1500);
  const after = await fightOf(partyId);
  check(after.turn === before.turn + 1 && after.currentIndex === 2, `DM + player at once: moved once (turn ${before.turn} → ${after.turn}, index ${after.currentIndex})`);
  check(!(await page.getByRole('alert').count()) && !(await dm.page.locator('.fight-bar [role="alert"]').count()), 'no error shown for the refused second tap');
  await partyPanel.getByText(/Number 3 is playing/).waitFor({ timeout: 5000 });
  await viewShot(page, 'player-page-not-my-turn-390');

  // Late joiner goes last; removed player drops out.
  await adminPatch(`parties/${partyId}/members/c-kael`, member('Kael', 'rogue', 4, { hp: { current: 25, max: 27, temp: 0 } }));
  await within2s('late joiner added at the end', async () => {
    for (let i = 0; i < 50; i++) {
      if ((await fightOf(partyId)).order.some(([id]) => id === 'c-kael')) return;
      await dm.page.waitForTimeout(100);
    }
  });
  check(JSON.stringify((await fightOf(partyId)).order) === JSON.stringify([['dm', 1], [record.id, 2], ['c-boris', 3], ['c-kael', 4]]), `order with Kael: ${JSON.stringify((await fightOf(partyId)).order)}`);
  await table.locator('.ptable-card[data-seat="c-kael"] .ptable-turn-no').waitFor({ timeout: 5000 });
  await tableShot(table, 'player-table-late-joiner-390');
  await adminDelete(`parties/${partyId}/members/c-boris`); // it is Boris's turn
  await within2s('removed player drops out; the next one plays', async () => {
    for (let i = 0; i < 50; i++) {
      if (!(await fightOf(partyId)).order.some(([id]) => id === 'c-boris')) return;
      await dm.page.waitForTimeout(100);
    }
  });
  const f = await fightOf(partyId);
  check(JSON.stringify(f.order) === JSON.stringify([['dm', 1], [record.id, 2], ['c-kael', 3]]) && f.currentIndex === 2, `after Boris left: ${JSON.stringify(f.order)}, current ${f.currentIndex} (Kael)`);
  await table.locator('.ptable-card--turn[data-seat="c-kael"]').waitFor({ timeout: 5000 });
  await tableShot(dm.page, 'dm-table-after-remove-390');

  // End fight (confirmation first) clears it everywhere.
  await dm.page.getByRole('button', { name: 'End fight' }).click();
  await dm.page.locator('.fight-confirm').scrollIntoViewIfNeeded();
  await viewShot(dm.page, 'dm-end-fight-confirm-390');
  await dm.page.getByRole('button', { name: 'Yes, end fight' }).click();
  await within2s("End fight clears the player's table", () => table.locator('.fight-bar').waitFor({ state: 'detached', timeout: 5000 }));
  check((await table.locator('.ptable-card--turn, .ptable-turn-no, .ptable-card--dm').count()) === 0, 'no glow, numbers or DM card after End fight');
  await partyPanel.locator('.fight-notice').waitFor({ state: 'detached', timeout: 5000 });
  check(true, 'character page: the fight notice is gone');
  check((await fightOf(partyId)) === null, 'stored: fight is null');
  await tableShot(dm.page, 'dm-table-after-end-390');
  await tableShot(table, 'player-table-after-end-390');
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
