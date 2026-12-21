// Visual check of the 12 PHB 2024 backgrounds (#62).
// Usage: npm run build && node scripts/screenshots-backgrounds.mjs
//   - Creation: the background list with all 16, sorted by name
//   - Farmer picked: Tough as the origin feat, +2/+1 or +1/+1/+1 over Str/Con/Wis
//   - A saved Farmer Fighter: Tough on the Features tab
// Set CHROME_PATH to use a specific Chromium/Chrome binary. Saves PNGs to docs/screenshots/issue-62/.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-62/`;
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
const farmer = {
  ...buildRecord(
    data,
    {
      ...emptyDraft(),
      name: 'Hobb',
      classId: 'fighter',
      level: 1,
      speciesId: 'dwarf',
      backgroundId: 'farmer',
      choices: { ...emptyDraft().choices, abilityBoosts: { mode: 'two-one', bonuses: { str: 2, con: 1 } }, weaponMasteries: ['greatsword', 'longbow', 'handaxe'] },
    },
    { id: 'farmer1', now: new Date('2026-12-21T10:00:00Z') },
  ),
  pin,
};

const BACKGROUNDS = ['Acolyte', 'Artisan', 'Charlatan', 'Criminal', 'Entertainer', 'Farmer', 'Guard', 'Guide', 'Hermit', 'Merchant', 'Noble', 'Sage', 'Sailor', 'Scribe', 'Soldier', 'Wayfarer'];

const server = await preview({ preview: { port: 4192, strictPort: true } });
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
  await page.waitForTimeout(200);
};
const card = (page, name) => page.locator('article', { has: page.getByRole('heading', { name, exact: true }) });

try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`page error: ${e.message}`));

  // ---------- Creation: background list ----------
  await page.goto(`${base}#/new`);
  await page.getByLabel('Character name').fill('Hobb');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Choose a 4-digit PIN').fill('1357');
  await page.getByLabel('Type the PIN again').fill('1357');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { level: 2, name: 'Species', exact: true }).waitFor();
  await page.getByRole('radio', { name: /^Dwarf/ }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { level: 2, name: 'Class and level', exact: true }).waitFor();
  await page.getByRole('radio', { name: /^Fighter/ }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { level: 2, name: 'Background', exact: true }).waitFor();
  const radios = page.getByRole('radio');
  const names = await radios.evaluateAll((els) => els.map((e) => e.closest('label')?.textContent ?? ''));
  check(names.length === 16, `background list has 16 entries (${names.length})`);
  for (const n of BACKGROUNDS) check(names.some((t) => t.startsWith(n)), `background list has ${n}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(page, '01-background-list-top');
  await top(page, page.getByRole('radio', { name: /^Guide/ }), 120);
  await save(page, '02-background-list-middle');
  await top(page, page.getByRole('radio', { name: /^Wayfarer/ }), 500);
  await save(page, '03-background-list-end');

  // ---------- Farmer ----------
  await page.getByRole('radio', { name: /^Farmer/ }).check();
  check((await page.getByRole('heading', { name: 'Your Origin feat: Tough' }).count()) === 1, 'Farmer shows Tough as its origin feat');
  const opts = await page.locator('#boost-2 option').allTextContents();
  check(opts.join() === 'Choose…,Strength,Constitution,Wisdom', `+2 options are Str/Con/Wis (${opts.join()})`);
  await page.locator('#boost-2').selectOption('str');
  await page.locator('#boost-1').selectOption('con');
  await top(page, page.getByRole('radio', { name: /^\+2 to one/ }), 180);
  await save(page, '04-farmer-two-one');
  await page.getByRole('radio', { name: /^\+1 to all three/ }).check();
  check((await page.getByText('+1 to all three (Strength, Constitution, Wisdom)').count()) === 1, '+1/+1/+1 names Str, Con, Wis');
  await top(page, page.getByRole('radio', { name: /^\+1 to all three/ }), 180);
  await save(page, '05-farmer-one-one-one');
  await top(page, page.getByRole('heading', { name: 'Your Origin feat: Tough' }));
  await save(page, '06-farmer-tough');

  // ---------- Saved Farmer: Tough on the sheet ----------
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
    [farmer],
  );
  await page.reload();
  await page.getByRole('link', { name: /Hobb/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  await page.locator('#char-tab-features').click();
  const tough = card(page, 'Tough');
  check((await tough.count()) === 1, 'saved Farmer has Tough on the Features tab');
  const farmerCard = card(page, 'Farmer');
  if (await farmerCard.count()) {
    await top(page, farmerCard);
    await save(page, '07-sheet-farmer-card');
  }
  await top(page, tough);
  await save(page, '08-sheet-tough');
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= 390, `no sideways scroll (scrollWidth ${w})`);
} finally {
  await browser.close();
  await server.httpServer.close();
}
if (failures.length) {
  console.error(`${failures.length} check(s) failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
