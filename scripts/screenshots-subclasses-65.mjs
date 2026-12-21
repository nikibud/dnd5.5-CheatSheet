// Visual check of #65 (PHB 2024 Barbarian, Bard and Cleric subclasses) in real Chrome.
// Usage: npm run build && node scripts/screenshots-subclasses-65.mjs
//   - seeds level 2 Barbarian, Bard and Cleric characters and opens Level Up → the subclass picker
//   - seeds a level 14 Zealot, a level 3 Wild Heart, a level 6 Glamour Bard, a level 6 Light
//     Cleric and a level 9 War Cleric and opens their pages
//   - saves compressed PNGs (390x844, deviceScaleFactor 2) to docs/screenshots/issue-65/
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-65/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData, buildRecord, emptyDraft, spellOptions, casting } = await import(`${root}src/character/rules.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats', 'weapon-mastery'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const pin = await hashPin(PIN);
const NOW = new Date('2026-12-21T10:00:00.000Z');

const BOOSTS = { barbarian: { str: 2, con: 1 }, bard: { cha: 2, dex: 1 }, cleric: { wis: 2, con: 1 } };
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
    choices: {
      ...base.choices,
      abilityBoosts: { mode: 'two-one', bonuses: BOOSTS[classId] },
      weaponMasteries: classId === 'barbarian' ? ['greataxe', 'handaxe', 'javelin', 'greatsword'].slice(0, level >= 10 ? 4 : level >= 4 ? 3 : 2) : undefined,
      ...(classId === 'cleric' ? { classOrders: { 'feature-cleric-divine-order': 'Protector' } } : {}),
    },
  };
  const cast = casting(data.rules, classId, level, d.choices);
  if (cast) {
    const o = spellOptions(data.spells, cast.list, cast.maxSpellLevel, false);
    d.spells = { cantrips: o.cantrips.slice(0, cast.cantrips).map((s) => s.id), prepared: o.spells.slice(0, cast.prepared).map((s) => s.id), extra: [] };
  }
  return { ...buildRecord(data, d, { id, now: NOW }), pin };
}

const records = [
  make('barbarian2', 'Grusk Ironhide', 'barbarian', 2),
  make('bard2', 'Lyra Quickstep', 'bard', 2),
  make('cleric2', 'Brother Aldo', 'cleric', 2),
  make('zealot14', 'Hakon the Devout', 'barbarian', 14, { subclassId: 'path-of-the-zealot' }),
  make('wild3', 'Tamsin Wolfsong', 'barbarian', 3, { subclassId: 'path-of-the-wild-heart' }),
  make('glamour6', 'Seraphine Vale', 'bard', 6, { subclassId: 'college-of-glamour' }),
  make('light6', 'Mother Solenne', 'cleric', 6, { subclassId: 'light-domain' }),
  make('war9', 'Sir Corwin', 'cleric', 9, { subclassId: 'war-domain' }),
];

const server = await preview({ preview: { port: 4192, strictPort: true } });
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
    ['barbarian2', 'barbarian', ['Path of the Berserker', 'Path of the Wild Heart', 'Path of the World Tree', 'Path of the Zealot']],
    ['bard2', 'bard', ['College of Lore', 'College of Dance', 'College of Glamour', 'College of Valor']],
    ['cleric2', 'cleric', ['Life Domain', 'Light Domain', 'Trickery Domain', 'War Domain']],
  ]) {
    await open(page, records.find((r) => r.id === id));
    await page.getByRole('button', { name: /Level Up to 3/ }).click();
    await page.getByRole('heading', { level: 2, name: 'Pick your subclass' }).waitFor();
    for (const n of names) check((await page.getByText(n, { exact: true }).count()) > 0, `${cls}: picker offers ${n}`);
    await save(page, `01-${cls}-subclass-picker`, { fullPage: true });
  }

  const scrollTo = (name, offset = 160) =>
    page.getByRole('heading', { name, exact: true }).first().evaluate((h, o) => window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - o), offset);

  // Character pages.
  const zealot = records.find((r) => r.id === 'zealot14');
  await open(page, zealot, 'features');
  check((await page.getByText(/Healing dice \(d12\)/).count()) > 0, 'Zealot: Warrior of the Gods pool shown');
  await page.getByText(/Healing dice \(d12\)/).first().evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 300));
  await save(page, '02-zealot-resources');
  await open(page, zealot, 'bonus');
  await scrollTo('Warrior of the Gods', 60);
  await save(page, '03-zealot-bonus-actions');

  await open(page, records.find((r) => r.id === 'wild3'), 'spells');
  check((await page.getByRole('heading', { name: 'Beast Sense' }).count()) > 0, 'Wild Heart: Beast Sense on the Spells tab');
  await save(page, '04-wild-heart-spells');

  await open(page, records.find((r) => r.id === 'glamour6'), 'bonus');
  check((await page.getByRole('heading', { name: 'Mantle of Inspiration' }).count()) > 0, 'Glamour: Mantle of Inspiration on Bonus Actions');
  await scrollTo('Mantle of Inspiration', 60);
  await save(page, '05-glamour-bonus-actions');

  const light = records.find((r) => r.id === 'light6');
  await open(page, light, 'reactions');
  check((await page.getByRole('heading', { name: 'Warding Flare' }).count()) > 0, 'Light: Warding Flare on Reactions');
  await scrollTo('Warding Flare', 60);
  await save(page, '06-light-warding-flare');
  await open(page, light, 'actions');
  await scrollTo('Radiance of the Dawn', 60);
  await save(page, '07-light-radiance-of-the-dawn');

  await open(page, records.find((r) => r.id === 'war9'), 'spells');
  check((await page.getByRole('heading', { name: 'Steel Wind Strike' }).count()) > 0, 'War: Steel Wind Strike among domain spells');
  await scrollTo('Steel Wind Strike', 120);
  await save(page, '08-war-domain-spells');
} finally {
  await browser.close();
  server.httpServer.close();
}
if (failures.length) {
  console.log(`\n${failures.length} failure(s):\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('\nAll checks passed.');
