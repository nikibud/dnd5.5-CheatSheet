// Visual check of #67 (PHB 2024 Paladin, Ranger and Rogue subclasses) in real Chrome.
// Usage: npm run build && node scripts/screenshots-subclasses-67.mjs
//   - seeds level 2 Paladin, Ranger and Rogue characters and opens Level Up → the subclass picker
//   - seeds a level 3 Beast Master (Beast of the Land), a level 3 Arcane Trickster, a level 3
//     Soulknife and a level 7 Oath of Vengeance Paladin and opens their pages
//   - saves compressed PNGs (390x844, deviceScaleFactor 2) to docs/screenshots/issue-67/
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-67/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData, buildRecord, emptyDraft, spellOptions, optionGroups, casting } = await import(`${root}src/character/rules.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats', 'weapon-mastery'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const pin = await hashPin(PIN);
const NOW = new Date('2026-12-21T10:00:00.000Z');

const BOOSTS = { paladin: { str: 2, cha: 1 }, ranger: { dex: 2, wis: 1 }, rogue: { dex: 2, int: 1 } };
const MASTERY = { paladin: ['longsword', 'javelin'], ranger: ['longbow', 'shortsword'], rogue: ['rapier', 'shortbow'] };
function make(id, name, classId, level, over = {}) {
  const base = emptyDraft();
  const d = {
    ...base,
    name,
    classId,
    level,
    speciesId: 'human',
    backgroundId: 'soldier',
    ...over,
    choices: { ...base.choices, abilityBoosts: { mode: 'two-one', bonuses: BOOSTS[classId] }, weaponMasteries: MASTERY[classId], ...over.choices },
  };
  const cast = casting(data.rules, classId, level, d.choices, d.subclassId);
  if (cast && !over.spells) {
    const o = spellOptions(data.spells, cast.list, cast.maxSpellLevel, false);
    d.spells = { cantrips: o.cantrips.filter((s) => s.id !== 'spell-mage-hand').slice(0, cast.cantrips).map((s) => s.id), prepared: o.spells.slice(0, cast.prepared).map((s) => s.id), extra: [] };
  }
  for (const g of optionGroups(data, d, false))
    if (!d.choices.classOptions[g.feature]) d.choices.classOptions = { ...d.choices.classOptions, [g.feature]: g.options.slice(0, g.count).map((o) => o.id) };
  return { ...buildRecord(data, d, { id, now: NOW }), pin };
}

const records = [
  make('paladin2', 'Aldric Dawnward', 'paladin', 2),
  make('ranger2', 'Wren Thornfield', 'ranger', 2),
  make('rogue2', 'Pip Lightfingers', 'rogue', 2),
  make('beast3', 'Tamsin Wildcall', 'ranger', 3, { subclassId: 'beast-master', choices: { classOptions: { 'feature-beast-master-primal-companion': ['feature-beast-master-beast-of-the-land'] } } }),
  make('at3', 'Vex Shadowhand', 'rogue', 3, { subclassId: 'arcane-trickster', spells: { cantrips: ['spell-minor-illusion', 'spell-fire-bolt'], prepared: ['spell-sleep', 'spell-disguise-self', 'spell-silent-image'], extra: [] } }),
  make('sk3', 'Nyx Mindedge', 'rogue', 3, { subclassId: 'soulknife' }),
  make('vengeance7', 'Kael Oathsworn', 'paladin', 7, { subclassId: 'oath-of-vengeance' }),
];

const server = await preview({ preview: { port: 4193, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath = process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/opt/pw-browsers/chromium');
const browser = await chromium.launch({ executablePath });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};
async function save(page, file, opts = {}) {
  const buf = await page.screenshot({ animations: 'disabled', ...opts });
  await sharp(buf).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}.png`);
}
const card = (page, name) => page.locator('article', { has: page.getByRole('heading', { name, exact: true }) });
const top = async (page, locator, above = 70) => {
  await locator.scrollIntoViewIfNeeded();
  const y = await locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  await page.evaluate((t) => window.scrollTo(0, t), y - above);
  await page.waitForTimeout(250);
};
async function open(page, record, tab) {
  await page.goto(`${base}#/character/${record.id}${tab ? `?tab=${tab}` : ''}`);
  await page.reload();
  const tabs = page.getByRole('tablist', { name: 'Character sections' });
  const pinBox = page.getByLabel(/^Enter .*PIN$/);
  await pinBox.or(tabs).first().waitFor();
  if (await pinBox.isVisible()) await pinBox.fill(PIN); // once per character in a session
  await tabs.waitFor();
  if (tab) await page.evaluate((t) => window.scrollTo(0, document.getElementById(`char-panel-${t}`).getBoundingClientRect().top + window.scrollY - 8), tab);
  await page.waitForTimeout(200);
}

try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`page error: ${e.message}`));
  await page.goto(`${base}#/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.evaluate(
    (list) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('dnd55', 1);
        req.onupgradeneeded = () => {
          const store = req.result.createObjectStore('characters', { keyPath: 'id' });
          store.createIndex('nameKey', 'nameKey', { unique: true });
        };
        req.onsuccess = () => {
          const tx = req.result.transaction('characters', 'readwrite');
          for (const r of list) tx.objectStore('characters').put(r);
          tx.oncomplete = () => (req.result.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    records,
  );

  // Subclass pickers (Level Up 2 → 3).
  for (const [id, cls, names] of [
    ['paladin2', 'paladin', ['Oath of Devotion', 'Oath of Glory', 'Oath of the Ancients', 'Oath of Vengeance']],
    ['ranger2', 'ranger', ['Hunter', 'Beast Master', 'Fey Wanderer', 'Gloom Stalker']],
    ['rogue2', 'rogue', ['Thief', 'Arcane Trickster', 'Assassin', 'Soulknife']],
  ]) {
    await open(page, records.find((r) => r.id === id));
    await page.getByRole('button', { name: /Level Up to 3/ }).click();
    await page.getByRole('heading', { level: 2, name: 'Pick your subclass' }).waitFor();
    for (const n of names) check((await page.getByText(n, { exact: true }).count()) > 0, `${cls}: picker offers ${n}`);
    await save(page, `01-${cls}-subclass-picker`, { fullPage: true });
  }

  // Beast Master: the companion stat block card on the Bonus Actions tab, front and back.
  await open(page, records.find((r) => r.id === 'beast3'), 'bonus');
  const beast = card(page, 'Beast of the Land');
  check((await beast.count()) === 1, 'Beast Master: Beast of the Land card on the Bonus Actions tab');
  await top(page, beast);
  await save(page, '02-beast-master-companion-front');
  await beast.getByRole('button', { name: 'Beast of the Land' }).click();
  await page.waitForTimeout(700);
  check((await beast.locator('table').count()) >= 2, 'Beast Master: the card back shows the stat block tables');
  await top(page, beast);
  await save(page, '03-beast-master-companion-back');
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= 390, `no sideways scroll on the stat block (scrollWidth ${w})`);

  // Arcane Trickster: spell slots and Mage Hand on the Spells tab.
  await open(page, records.find((r) => r.id === 'at3'), 'spells');
  check((await card(page, 'Mage Hand').count()) > 0, 'Arcane Trickster: Mage Hand on the Spells tab');
  await save(page, '04-arcane-trickster-spells');

  // Soulknife: Psionic Energy Dice.
  await open(page, records.find((r) => r.id === 'sk3'), 'features');
  check((await page.getByText(/Psionic Energy Dice/).count()) > 0, 'Soulknife: Psionic Energy Dice shown');
  await top(page, card(page, 'Psionic Power'), 160);
  await save(page, '05-soulknife-features');

  // Oath of Vengeance 7: Vow of Enmity (Channel Divinity) and Relentless Avenger.
  await open(page, records.find((r) => r.id === 'vengeance7'), 'features');
  check((await card(page, 'Vow of Enmity').count()) === 1, 'Vengeance: Vow of Enmity on the page');
  check((await card(page, 'Relentless Avenger').count()) === 1, 'Vengeance 7: Relentless Avenger on the page');
  await top(page, card(page, 'Vow of Enmity'));
  await save(page, '06-oath-of-vengeance-features');
} finally {
  await browser.close();
  server.httpServer.close();
}
if (failures.length) {
  console.log(`\n${failures.length} failure(s):\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('\nAll checks passed.');
