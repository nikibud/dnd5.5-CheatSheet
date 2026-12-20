// Visual check of #35 (the party table) in Chrome against the Firestore + Auth emulators, plus
// screenshots. Usage (Java 21+, no Firebase login):
//   npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-party-table.mjs"
// Two browser contexts are two devices: the DM's phone creates a party; the player's phone joins
// with a level 5 Druid (Mira). The other characters are written as the emulator's admin. Then:
//   - the table with 2, 4 and 8 cards at 360px and 390px upright and 844×390 landscape (checks
//     that nothing scrolls sideways and that every card is inside the table);
//   - a card at 0 HP (dying, with death saves), one at 8 HP or less, temp HP, conditions;
//   - the details sheet: the DM's view (DM tools), a player's view of another card (no tools),
//     the player's own card (link to the character page); Esc and the close button return
//     focus to the card;
//   - PR 45: the player's own card is first, on its own row and larger, with Damage / Heal /
//     Temp HP right on the card (360/390/landscape, also at low HP, at 0 HP with tappable death
//     saves and with the fight glow; every tap target ≥ 44px, nothing sticks out of the card).
//     A change on the card shows on the DM's table at once and on the character page (saved in
//     the phone's record); the details only point to the card; a locked character gets a small
//     "Unlock on its page" link instead of the controls;
//   - live: an HP change on the server shows on the open table; a fight (#38's data) makes the
//     current card glow.
// Saves compressed PNGs to docs/screenshots/issue-35/. Set CHROME_PATH for another browser.
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const EMU = process.env.FIRESTORE_EMULATOR_HOST;
if (!EMU) {
  console.error('Run under: npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-party-table.mjs"');
  process.exit(1);
}
const PROJECT = 'demo-dnd55';
const root = new URL('../', import.meta.url).pathname;
const outDir = process.env.SCREENSHOT_DIR ?? `${root}docs/screenshots/issue-35/`;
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
const SIZES = { 360: [360, 780], 390: [390, 844], land: [844, 390] };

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
async function fits(page, label) {
  const r = await page.evaluate(() => {
    const table = document.querySelector('.ptable').getBoundingClientRect();
    const cards = [...document.querySelectorAll('.ptable-card')].map((c) => c.getBoundingClientRect());
    return {
      scroll: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      cards: cards.length,
      inside: cards.every((c) => c.left >= table.left && c.right <= table.right),
    };
  });
  check(r.scroll <= r.vw, `${label}: no sideways scroll (scrollWidth ${r.scroll} ≤ ${r.vw})`);
  check(r.inside, `${label}: all ${r.cards} cards inside the table`);
  return r.cards;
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
const OTHERS = [
  ['c-boris', member('Boris', 'fighter', 5, { speciesId: 'dwarf', hp: { current: 0, max: 44, temp: 0 }, deathSaves: { successes: 1, failures: 2 }, conditions: ['unconscious'] })],
  ['c-kael', member('Kael Ashenmoor', 'wizard', 5, { speciesId: 'elf', hp: { current: 6, max: 27, temp: 0 }, conditions: ['poisoned', 'frightened'], slotsSpent: { 1: 3, 2: 1 } })],
  ['c-sera', member('Seraphina', 'cleric', 5, { hp: { current: 38, max: 38, temp: 8 }, slotsSpent: { 3: 1 } })],
  ['c-tok', member('Tok', 'rogue', 4, { speciesId: 'halfling', hp: { current: 17, max: 31, temp: 0 }, conditions: ['invisible'] })],
  ['c-elowen', member('Elowen Brightwater', 'ranger', 5, { speciesId: 'elf', hp: { current: 40, max: 44, temp: 0 }, exhaustion: 2 })],
  ['c-grum', member('Grum', 'barbarian', 5, { speciesId: 'orc', hp: { current: 51, max: 55, temp: 0 }, conditions: ['grappled', 'prone', 'restrained', 'blinded', 'deafened'] })],
  ['c-ys', member('Ys', 'warlock', 5, { speciesId: 'tiefling', hp: { current: 22, max: 38, temp: 0 }, slotsSpent: { pact: 1 } })],
];

// ---- build pointed at the emulator ---------------------------------------------------------
Object.assign(process.env, {
  VITE_FIREBASE_EMULATOR: EMU,
  VITE_FIREBASE_API_KEY: 'demo-key',
  VITE_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
  VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1',
});
const outBuild = `${root}.cache/party-table-emulator`;
await rm(outBuild, { recursive: true, force: true });
await build({ root, logLevel: 'warn', build: { outDir: outBuild, emptyOutDir: true } });
const server = await preview({ root, build: { outDir: outBuild }, preview: { port: 4197, strictPort: true } });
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
const cards = (page) => page.locator('.ptable-card');
const sheet = (page) => page.getByRole('dialog');

async function sizes(page, who, n) {
  for (const [key, [w, h]] of Object.entries(SIZES)) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    const count = await fits(page, `${who}, ${n} cards, ${key}`);
    check(count === n, `${who}, ${key}: ${n} cards on the table (${count})`);
    if (who === 'dm' || n === 8) await tableShot(page, `${who}-${n}-cards-${key}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

try {
  const dm = await device('dm');
  await dm.page.goto(`${base}#/parties`);
  await dm.page.getByLabel('Party name').fill('Friday group');
  await dm.page.getByRole('button', { name: 'Create party' }).click();
  await dm.page.getByText('Party created').waitFor({ timeout: 20000 });
  const joinCode = (await dm.page.locator('.party-code', { has: dm.page.getByText('Join code', { exact: true }) }).locator('code').textContent()).trim();
  const partyId = decodeURIComponent(dm.page.url().split('#/party/')[1]);
  await dm.page.getByText('Nobody has joined yet').waitFor();
  await tableShot(dm.page, 'dm-0-cards-390');

  // The player joins with Mira.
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
  await partyPanel.getByRole('link', { name: 'Party table' }).click();
  await page.locator('.ptable-card').first().waitFor({ timeout: 20000 });

  // 2, 4 and 8 cards.
  const add = async (list) => {
    for (const [id, m] of list) await adminPatch(`parties/${partyId}/members/${id}`, m);
  };
  await add(OTHERS.slice(0, 1));
  await cards(dm.page).nth(1).waitFor();
  await sizes(dm.page, 'dm', 2);
  await add(OTHERS.slice(1, 3));
  await cards(dm.page).nth(3).waitFor();
  await sizes(dm.page, 'dm', 4);
  await add(OTHERS.slice(3));
  await cards(dm.page).nth(7).waitFor();
  await sizes(dm.page, 'dm', 8);
  await cards(page).nth(7).waitFor();
  await sizes(page, 'player', 8);

  // PR 45: the player's own card is first, alone on its row and larger; the DM's table keeps the order.
  const ownLook = async (label) => {
    for (const [key, [w, h]] of Object.entries(SIZES)) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(150);
      await fits(page, `player, own card ${label}, ${key}`);
      const r = await page.evaluate(() => {
        const all = [...document.querySelectorAll('.ptable-card')];
        const own = all[0].getBoundingClientRect();
        const next = all[1].getBoundingClientRect();
        const taps = [...all[0].querySelectorAll('.ptable-card-hp button, .ptable-card-hp input, .ptable-card-hp a, .ptable-card-open')]
          .filter((el) => !el.classList.contains('ptable-hpctl-undo'))
          .map((el) => el.getBoundingClientRect());
        return {
          mine: all[0].classList.contains('ptable-card--mine'),
          controls: all[0].querySelector('.ptable-card-hp button, .ptable-card-hp a') !== null,
          ownW: own.width,
          otherW: next.width,
          alone: next.top >= own.bottom - 2,
          small: taps.filter((t) => t.width < 44 || t.height < 44).length,
          out: taps.filter((t) => t.left < own.left - 1 || t.right > own.right + 1).length,
        };
      });
      check(r.mine && r.ownW > r.otherW + 20 && r.alone, `player, ${key}: own card first, alone on its row and larger (${Math.round(r.ownW)} vs ${Math.round(r.otherW)}px)`);
      check(r.controls && r.small === 0 && r.out === 0, `player, ${key}: HP controls on the own card, all tap targets ≥ 44px and inside the card`);
      if (label === 'hp' || label === '0hp' || key !== '390') await tableShot(page, `own-card-${label}-${key}`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
  };
  await ownLook('hp');
  check((await cards(dm.page).first().getAttribute('class')).includes('ptable-card--mine') === false, 'DM: no own card, no bigger card');

  // 0 HP looks different.
  const boris = dm.page.getByRole('button', { name: /^Boris,/ });
  const look = await boris.evaluate((el) => ({ cls: el.className, filter: getComputedStyle(el).filter, transform: getComputedStyle(el).transform }));
  check(look.cls.includes('ptable-card--down') && look.filter.includes('grayscale') && look.transform !== 'none', `0 HP card is greyed and tilted (${look.filter}, ${look.transform})`);
  check((await boris.textContent()).includes('Dying'), '0 HP card says Dying and shows death saves');
  check((await dm.page.getByRole('button', { name: /^Kael Ashenmoor,/ }).getAttribute('class')).includes('ptable-card--low'), '6 HP card has the low (red, flicker) look');

  const flicker = () => dm.page.getByRole('button', { name: /^Kael Ashenmoor,/ }).locator('.ptable-bar-fill').evaluate((el) => getComputedStyle(el).animationName);
  check((await flicker()) === 'ptable-flicker', 'low HP bar flickers');
  await dm.page.emulateMedia({ reducedMotion: 'reduce' });
  check((await flicker()) === 'none', 'reduced motion: no flicker (steady red), no dealing animation');
  await dm.page.emulateMedia({ reducedMotion: 'no-preference' });

  // Details: the DM's view.
  await dm.page.setViewportSize({ width: 390, height: 844 });
  const kael = dm.page.getByRole('button', { name: /^Kael Ashenmoor,/ });
  await kael.click();
  await sheet(dm.page).waitFor();
  check(await sheet(dm.page).getByRole('region', { name: 'DM tools' }).isVisible(), 'DM: details show the DM tools');
  check((await sheet(dm.page).textContent()).includes('Level 1') && (await sheet(dm.page).textContent()).includes('1 of 4 left'), 'DM: details show the spell slots left (Wizard 5: 1 of 4)');
  await viewShot(dm.page, 'details-dm-390');
  await sheet(dm.page).getByRole('region', { name: 'DM tools' }).scrollIntoViewIfNeeded();
  await viewShot(dm.page, 'details-dm-390-bottom');
  await dm.page.keyboard.press('Escape');
  await sheet(dm.page).waitFor({ state: 'detached' });
  await dm.page.waitForTimeout(100);
  check(await kael.evaluate((el) => el === document.activeElement), 'Esc closes the details and focus is back on the card');
  await boris.click();
  await sheet(dm.page).waitFor();
  await viewShot(dm.page, 'details-0hp-dm-390');
  await dm.page.setViewportSize({ width: 844, height: 390 });
  await viewShot(dm.page, 'details-0hp-dm-landscape');
  await sheet(dm.page).getByRole('button', { name: 'Close details' }).click();
  await sheet(dm.page).waitFor({ state: 'detached' });
  await dm.page.waitForTimeout(100);
  check(await boris.evaluate((el) => el === document.activeElement), 'Close returns to the table, focus on the card');
  await dm.page.setViewportSize({ width: 390, height: 844 });

  // Details: the player's view of another card, and of their own.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /^Kael Ashenmoor,/ }).click();
  await sheet(page).waitFor();
  check((await sheet(page).getByRole('region', { name: 'DM tools' }).count()) === 0, 'player: no DM tools in another character\'s details');
  check((await sheet(page).getByRole('button').count()) === 1, 'player: the only button in another character\'s details is Close');
  await viewShot(page, 'details-player-other-390');
  await sheet(page).getByRole('button', { name: 'Close details' }).click();
  const mira = () => page.getByRole('button', { name: /^Mira Thornbloom \(you\)/ });
  const ownCard = () => page.locator('.ptable-card--mine');
  await mira().click();
  await sheet(page).waitFor();
  check(await sheet(page).getByRole('link', { name: 'Open my character' }).isVisible(), "player: own card's details link to the character page");
  check((await sheet(page).getByRole('button', { name: 'Damage' }).count()) === 0, 'player: own details have no second set of HP controls');
  check(await sheet(page).getByText(/Change your HP on your card at the table/).isVisible(), 'player: own details point to the card for HP');
  await sheet(page).getByRole('link', { name: 'Open my character' }).scrollIntoViewIfNeeded();
  await viewShot(page, 'details-player-own-390');
  await sheet(page).getByRole('button', { name: 'Close details' }).click();
  await sheet(page).waitFor({ state: 'detached' });
  await page.waitForTimeout(100);
  check(await mira().evaluate((el) => el === document.activeElement), 'closing the own details returns focus to the own card');

  // PR 45: the player changes their own HP right on their card.
  const amount = () => ownCard().getByLabel('Amount of HP');
  const hpAct = async (n, name) => {
    await amount().fill(String(n));
    await ownCard().getByRole('button', { name, exact: true }).click();
  };
  await hpAct(5, 'Temp HP');
  await hpAct(25, 'Damage');
  await ownCard().getByText('Took 25 damage (5 from temporary HP). 4/31 HP.').waitFor();
  check(true, 'player: Damage on the card takes temp HP first (24 + 5 temp − 25 → 4)');
  await dm.page.getByRole('button', { name: /^Mira Thornbloom, Druid level 5, 4 of 31 HP/ }).waitFor({ timeout: 5000 });
  check(true, "the player's change shows on the DM's table");
  await mira().getByText('4', { exact: true }).waitFor();
  await tableShot(page, 'own-hp-damage-card-390');
  await tableShot(dm.page, 'own-hp-damage-dm-table-390');
  check((await ownCard().getAttribute('class')).includes('ptable-card--low'), 'own card at 4 HP: low look (red, flicker)');
  await ownLook('low');

  await hpAct(10, 'Damage');
  await ownCard().getByText(/Down to 0 HP/).waitFor();
  await ownCard().getByRole('button', { name: 'Success 1' }).click();
  check(true, 'player: Damage to 0 HP → dying, tappable death save pips on the card');
  check((await ownCard().locator('.ptable-card-open .ptable-saves').isVisible()) === false, '0 HP: the death saves show once on the own card (the tappable pips)');
  const btnFilter = await ownCard().getByRole('button', { name: 'Heal', exact: true }).evaluate((el) => getComputedStyle(el.closest('.ptable-card')).filter);
  check(btnFilter === 'none', `0 HP: the controls are not greyed (${btnFilter})`);
  await dm.page.getByRole('button', { name: /^Mira Thornbloom, Druid level 5, 0 of 31 HP, Dying, death saves 1 successes/ }).waitFor({ timeout: 5000 });
  check(true, "0 HP and the death save show on the DM's table");
  await ownLook('0hp');

  await hpAct(12, 'Heal');
  await ownCard().getByText('Healed 12. 12/31 HP. Death saves cleared.').waitFor();
  await dm.page.getByRole('button', { name: /^Mira Thornbloom, Druid level 5, 12 of 31 HP/ }).waitFor({ timeout: 5000 });
  check(true, "player: Heal on the card; the DM's table shows 12 of 31");
  await ownCard().getByRole('button', { name: 'Undo' }).click();
  await dm.page.getByRole('button', { name: /^Mira Thornbloom, Druid level 5, 0 of 31 HP/ }).waitFor({ timeout: 5000 });
  await hpAct(12, 'Heal');
  await dm.page.getByRole('button', { name: /^Mira Thornbloom, Druid level 5, 12 of 31 HP/ }).waitFor({ timeout: 5000 });
  check(true, "Undo on the card goes back (0 HP on the DM's table), then Heal again");
  await page.waitForTimeout(500); // the phone's record is saved once the server confirms
  await mira().click();
  await sheet(page).waitFor();
  await sheet(page).getByRole('link', { name: 'Open my character' }).click();
  await page.locator('.hp-current').waitFor({ timeout: 10000 });
  const pageHp = (await page.locator('.hp-current').textContent()).trim();
  check(pageHp === '12', `the character page shows the HP changed at the table (${pageHp})`);
  await page.locator('.hp-panel').scrollIntoViewIfNeeded();
  await viewShot(page, 'own-hp-character-page-390');
  await page.waitForTimeout(800);
  check((await dm.page.getByRole('button', { name: /^Mira Thornbloom, Druid level 5, 12 of 31 HP/ }).count()) === 1, 'opening the character page writes nothing back (still 12 on the DM table)');
  await partyPanel.getByRole('link', { name: 'Party table' }).click();
  await mira().waitFor({ timeout: 10000 });

  // Locked (PIN not entered in this session): a small link instead of the controls.
  const tableUrl = page.url();
  await page.evaluate(() => sessionStorage.removeItem('dnd55.unlocked'));
  await page.reload();
  await page.goto(tableUrl);
  const unlock = ownCard().getByRole('link', { name: /^Unlock Mira Thornbloom on its page to change HP/ });
  await unlock.waitFor({ timeout: 10000 });
  check((await ownCard().getByRole('button', { name: 'Damage' }).count()) === 0, 'locked: no HP controls on the own card');
  check((await unlock.getAttribute('href')) === `#/character/${record.id}`, 'locked: the link opens the character page to unlock');
  const ub = await unlock.boundingBox();
  check(ub.height >= 44, `locked: the link is a 44px tap target (${Math.round(ub.height)})`);
  await tableShot(page, 'own-card-locked-390');
  await mira().click();
  await sheet(page).waitFor();
  await sheet(page).getByRole('link', { name: 'Open my character' }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await partyPanel.getByRole('link', { name: 'Party table' }).click();
  await ownCard().getByRole('button', { name: 'Damage' }).waitFor({ timeout: 10000 });
  check(true, 'unlocking on the page brings the controls back on the card');

  // Live: an HP change shows on both tables; a fight makes the current card glow.
  await adminPatch(`parties/${partyId}/members/c-tok`, { hp: { current: 5, max: 31, temp: 0 } });
  await dm.page.getByRole('button', { name: /^Tok, Rogue level 4, 5 of 31 HP/ }).waitFor({ timeout: 3000 });
  await page.getByRole('button', { name: /^Tok, Rogue level 4, 5 of 31 HP/ }).waitFor({ timeout: 3000 });
  check(true, 'a change on the server shows on the DM and player tables');
  await adminPatch(`parties/${partyId}`, {
    fight: { round: 2, currentIndex: 1, turn: 3, order: [{ id: 'c-sera', position: 1 }, { id: record.id, position: 2 }, { id: 'dm', position: 3 }, { id: 'c-tok', position: 4 }] },
  });
  await page.getByRole('button', { name: /^Mira Thornbloom \(you\), Your turn/ }).waitFor({ timeout: 3000 });
  check(true, "fight data (#38): the player's own card says Your turn");
  await tableShot(page, 'fight-turn-player-390');
  await ownLook('fight');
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
