// Visual check of #66 (PHB 2024 Druid, Fighter and Monk subclasses) in real Chrome.
// Usage: npm run build && node scripts/screenshots-subclasses-66.mjs
//   - seeds level 2 Druid, Fighter and Monk characters and opens Level Up → the subclass picker
//   - seeds a level 3 Warrior of Shadow (Tiefling), a level 7 Battle Master, a level 3 Eldritch
//     Knight, a level 3 Psi Warrior and a level 3 Circle of the Stars Druid and opens their pages
//   - saves compressed PNGs (390x844, deviceScaleFactor 2) to docs/screenshots/issue-66/
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-66/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData, buildRecord, emptyDraft, spellOptions, optionGroups } = await import(`${root}src/character/rules.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats', 'weapon-mastery'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const pin = await hashPin(PIN);
const NOW = new Date('2026-12-21T10:00:00.000Z');

const BOOSTS = { druid: { wis: 2, con: 1 }, fighter: { str: 2, con: 1 }, monk: { dex: 2, wis: 1 } };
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
    choices: { ...base.choices, abilityBoosts: { mode: 'two-one', bonuses: BOOSTS[classId] }, weaponMasteries: classId === 'fighter' ? ['longsword', 'shortbow', 'javelin', 'greatsword'].slice(0, level >= 4 ? 4 : 3) : classId === 'monk' ? ['shortsword', 'dagger'] : undefined, ...over.choices },
  };
  if (classId === 'druid') {
    const o = spellOptions(data.spells, 'druid', level >= 3 ? 2 : 1, false);
    d.choices.classOrders = { 'feature-druid-primal-order': 'Warden' };
    d.spells = { cantrips: o.cantrips.slice(0, 2).map((s) => s.id), prepared: ['spell-cure-wounds', 'spell-entangle', 'spell-goodberry', 'spell-faerie-fire', 'spell-moonbeam'].slice(0, level === 2 ? 5 : 6), extra: [] };
  }
  for (const g of optionGroups(data, d, false))
    if (!d.choices.classOptions[g.feature]) d.choices.classOptions = { ...d.choices.classOptions, [g.feature]: g.options.slice(0, g.count).map((o) => o.id) };
  return { ...buildRecord(data, d, { id, now: NOW }), pin };
}

const ekSpells = spellOptions(data.spells, 'wizard', 1, false);
const records = [
  make('druid2', 'Ilsa Tidecaller', 'druid', 2),
  make('fighter2', 'Brann Steel', 'fighter', 2),
  make('monk2', 'Kesh Quietstep', 'monk', 2),
  make('shadow3', 'Nefariousol', 'monk', 3, { subclassId: 'warrior-of-shadow', speciesId: 'tiefling' }),
  make('bm7', 'Captain Vey', 'fighter', 7, {
    subclassId: 'battle-master',
    choices: { classOptions: { 'feature-battle-master-combat-superiority': ['parry', 'riposte', 'trip-attack', 'precision-attack', 'rally'].map((m) => `feature-battle-master-maneuver-${m}`) } },
  }),
  make('ek3', 'Sera Spellblade', 'fighter', 3, {
    subclassId: 'eldritch-knight',
    spells: { cantrips: ['spell-fire-bolt', 'spell-shocking-grasp'].filter((id) => ekSpells.cantrips.some((s) => s.id === id)), prepared: ['spell-shield', 'spell-magic-missile', 'spell-burning-hands'], extra: [] },
  }),
  make('psi3', 'Orin Mindblade', 'fighter', 3, { subclassId: 'psi-warrior' }),
  make('stars3', 'Vela Starwise', 'druid', 3, { subclassId: 'circle-of-the-stars' }),
];

const server = await preview({ preview: { port: 4191, strictPort: true } });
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
    ['druid2', 'druid', ['Circle of the Land', 'Circle of the Moon', 'Circle of the Sea', 'Circle of the Stars']],
    ['fighter2', 'fighter', ['Champion', 'Battle Master', 'Eldritch Knight', 'Psi Warrior']],
    ['monk2', 'monk', ['Warrior of the Open Hand', 'Warrior of Mercy', 'Warrior of Shadow', 'Warrior of the Elements']],
  ]) {
    await open(page, records.find((r) => r.id === id));
    await page.getByRole('button', { name: /Level Up to 3/ }).click();
    await page.getByRole('heading', { level: 2, name: 'Pick your subclass' }).waitFor();
    for (const n of names) check((await page.getByText(n, { exact: true }).count()) > 0, `${cls}: picker offers ${n}`);
    await save(page, `${cls}-subclass-picker`, { fullPage: true });
  }

  // Character pages.
  const shadow = records.find((r) => r.id === 'shadow3');
  await open(page, shadow, 'features');
  check((await page.getByRole('heading', { name: 'Shadow Arts: Darkvision' }).count()) > 0, 'Shadow monk: Darkvision card on the page');
  await page.getByRole('heading', { name: 'Shadow Arts', exact: true }).first().evaluate((h) => window.scrollTo(0, h.closest('article, li, section, div').getBoundingClientRect().top + window.scrollY - 60));
  await save(page, 'shadow-monk-features');
  await open(page, shadow, 'spells');
  check((await page.getByRole('heading', { name: 'Darkness' }).count()) > 0, 'Shadow monk: Darkness on the Spells tab');
  await save(page, 'shadow-monk-spells');
  await open(page, shadow, 'actions');
  await save(page, 'shadow-monk-actions');

  const bm = records.find((r) => r.id === 'bm7');
  await open(page, bm, 'features');
  check((await page.getByText(/Superiority Dice/).count()) > 0, 'Battle Master: Superiority Dice shown');
  await page.getByRole('heading', { name: 'Combat Superiority', exact: true }).first().evaluate((h) => window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - 160));
  await save(page, 'battle-master-features');
  await open(page, bm, 'reactions');
  await save(page, 'battle-master-reactions');

  await open(page, records.find((r) => r.id === 'ek3'), 'spells');
  check((await page.getByText(/Level 1/).count()) > 0, 'Eldritch Knight: spell slots / level 1 spells shown');
  await save(page, 'eldritch-knight-spells');

  await open(page, records.find((r) => r.id === 'psi3'), 'features');
  check((await page.getByText(/Psionic Energy Dice/).count()) > 0, 'Psi Warrior: Psionic Energy Dice shown');
  await page.getByRole('heading', { name: 'Psionic Power', exact: true }).first().evaluate((h) => window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - 160));
  await save(page, 'psi-warrior-features');

  await open(page, records.find((r) => r.id === 'stars3'), 'bonus');
  await save(page, 'circle-of-the-stars-bonus');
} finally {
  await browser.close();
  server.httpServer.close();
}
if (failures.length) {
  console.log(`\n${failures.length} failure(s):\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('\nAll checks passed.');
