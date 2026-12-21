// Visual check of the PHB 2024 Sorcerer, Warlock and Wizard subclasses (#68).
// Usage: npm run build && node scripts/screenshots-subclasses-casters.mjs
//   - Level Up 2 → 3: the subclass picker of each class (4 subclasses each)
//   - A level 6 Wild Magic Sorcerer: Tides of Chaos in Uses & rests, the surge table on the card back
//   - A level 6 Abjurer (Arcane Ward), a level 6 Diviner (Portent), a level 6 Celestial Warlock (Healing Light)
// Set CHROME_PATH to use a specific Chromium/Chrome binary. Saves PNGs to docs/screenshots/issue-68/.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-68/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData, buildRecord, emptyDraft } = await import(`${root}src/character/rules.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats', 'weapon-mastery'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const pin = await hashPin(PIN);
const now = new Date('2026-12-21T10:00:00Z');
const make = (id, name, classId, level, subclassId) => ({
  ...buildRecord(data, { ...emptyDraft(), name, classId, level, subclassId, speciesId: 'human', backgroundId: 'sage' }, { id, now }),
  pin,
});
const chars = [
  make('sor2', 'Sora Two', 'sorcerer', 2),
  make('wlk2', 'Wren Two', 'warlock', 2),
  make('wiz2', 'Wade Two', 'wizard', 2),
  make('wild6', 'Elie Surge', 'sorcerer', 6, 'wild-magic-sorcery'),
  make('abj6', 'Abel Ward', 'wizard', 6, 'abjurer'),
  make('div6', 'Dina Seer', 'wizard', 6, 'diviner'),
  make('cel6', 'Cass Light', 'warlock', 6, 'celestial-patron'),
];

const server = await preview({ preview: { port: 4191, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath = process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ executablePath });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};
const save = async (page, file) => {
  const buf = await page.screenshot({ animations: 'disabled' });
  await sharp(buf).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}.png`);
};
const top = async (page, locator, above = 70) => {
  await locator.scrollIntoViewIfNeeded();
  const y = await locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  await page.evaluate((t) => window.scrollTo(0, t), y - above);
  await page.waitForTimeout(250);
};
const card = (page, name) => page.locator('article', { has: page.getByRole('heading', { name, exact: true }) });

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
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    chars,
  );
  await page.reload();

  const open = async (name) => {
    await page.goto(`${base}#/`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.getByRole('link', { name: new RegExp(name) }).click();
    await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
    await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  };

  // ---------- Level Up 2 → 3: subclass pickers ----------
  const pickers = [
    ['Sora Two', 'sorcerer', ['Draconic Sorcery', 'Aberrant Sorcery', 'Clockwork Sorcery', 'Wild Magic Sorcery']],
    ['Wren Two', 'warlock', ['Fiend Patron', 'Archfey Patron', 'Celestial Patron', 'Great Old One Patron']],
    ['Wade Two', 'wizard', ['Evoker', 'Abjurer', 'Diviner', 'Illusionist']],
  ];
  for (const [name, cls, subs] of pickers) {
    await open(name);
    await page.getByRole('button', { name: /Level Up to 3/ }).click();
    await page.getByRole('heading', { name: 'Pick your subclass' }).waitFor();
    for (const s of subs) check((await page.getByRole('radio', { name: new RegExp(s) }).count()) === 1, `${cls} picker offers ${s}`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await save(page, `01-${cls}-subclass-picker`);
  }

  // ---------- Wild Magic Sorcerer 6 ----------
  await open('Elie Surge');
  const rests = page.getByRole('region', { name: /Uses & rests/ });
  check((await rests.getByText(/Tides of Chaos/).count()) > 0, 'Tides of Chaos in Uses & rests');
  await top(page, rests);
  await save(page, '02-wild-magic-uses');
  await page.locator('#char-tab-features').click();
  for (const n of ['Wild Magic Surge', 'Tides of Chaos']) check((await card(page, n).count()) === 1, `Wild Magic 6 has ${n}`);
  const surge = card(page, 'Wild Magic Surge');
  await top(page, surge);
  await save(page, '03-wild-magic-surge-front');
  await surge.getByRole('button', { name: 'Wild Magic Surge' }).click();
  await page.waitForTimeout(700);
  const rows = await surge.locator('tbody tr').count();
  check(rows >= 25, `surge card back shows the table (${rows} rows)`);
  await top(page, surge);
  await save(page, '04-wild-magic-surge-back');
  await top(page, surge.locator('table').first(), 10);
  await page.evaluate(() => window.scrollBy(0, 600));
  await page.waitForTimeout(250);
  await save(page, '05-wild-magic-surge-back-more');
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= 390, `no sideways scroll on the surge table (scrollWidth ${w})`);
  await page.locator('#char-tab-reactions').click();
  check((await card(page, 'Bend Luck').count()) === 1, 'Bend Luck on the Reactions tab');
  await top(page, card(page, 'Bend Luck'));
  await save(page, '06-bend-luck');

  // ---------- Abjurer, Diviner, Celestial ----------
  for (const [name, pool, file] of [
    ['Abel Ward', 'Arcane Ward', '07-abjurer-arcane-ward'],
    ['Dina Seer', 'Portent', '08-diviner-portent'],
    ['Cass Light', 'Healing Light', '09-celestial-healing-light'],
  ]) {
    await open(name);
    const r = page.getByRole('region', { name: /Uses & rests/ });
    check((await r.getByText(new RegExp(pool)).count()) > 0, `${name}: ${pool} in Uses & rests`);
    await top(page, r.getByText(new RegExp(pool)).first(), 120);
    await save(page, file);
  }
  await page.locator('#char-tab-bonus').click();
  await top(page, card(page, 'Healing Light'));
  await save(page, '10-celestial-healing-light-card');
} finally {
  await browser.close();
  await server.httpServer.close();
}
if (failures.length) {
  console.error(`${failures.length} check(s) failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
