// Visual check of the Tabaxi and Githzerai species (#64).
// Usage: npm run build && node scripts/screenshots-species-2022.mjs
//   - Creation: the species list with the "2022" tags, the Tabaxi size and Githzerai ability choices
//   - A level 5 Githzerai Wizard: Mage Hand, Shield and Detect Thoughts with their free-cast
//     counters; Cat's Claws on a Tabaxi Fighter's Actions tab
// Set CHROME_PATH to use a specific Chromium/Chrome binary. Saves PNGs to docs/screenshots/issue-64/.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-64/`;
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
const make = (id, over) => ({ ...buildRecord(data, { ...emptyDraft(), ...over }, { id, now }), pin });
const gith = make('gith5', {
  name: 'Barbengal',
  classId: 'wizard',
  level: 5,
  speciesId: 'githzerai',
  backgroundId: 'sage',
  choices: { ...emptyDraft().choices, species: { 'species-githzerai-githzerai-psionics': 'Intelligence' } },
  spells: { cantrips: ['spell-fire-bolt', 'spell-light', 'spell-prestidigitation'], prepared: ['spell-magic-missile', 'spell-sleep', 'spell-misty-step', 'spell-fireball'], extra: [] },
});
const tabaxi = make('tabaxi3', {
  name: 'King',
  classId: 'fighter',
  level: 3,
  subclassId: 'champion',
  speciesId: 'tabaxi',
  backgroundId: 'soldier',
  choices: { ...emptyDraft().choices, species: { 'species-tabaxi-size': 'Medium' }, weaponMasteries: ['greatsword', 'longbow', 'handaxe'] },
});

const server = await preview({ preview: { port: 4189, strictPort: true } });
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

  // ---------- Creation: species list ----------
  await page.goto(`${base}#/new`);
  await page.getByLabel('Character name').fill('Kit');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Choose a 4-digit PIN').fill('1357');
  await page.getByLabel('Type the PIN again').fill('1357');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { level: 2, name: 'Species', exact: true }).waitFor();
  for (const n of ['Githzerai', 'Tabaxi']) {
    const r = page.getByRole('radio', { name: new RegExp(`^${n}`) });
    check((await r.count()) === 1, `species list has ${n}`);
  }
  const gRow = page.locator('label', { has: page.getByRole('radio', { name: /^Githzerai/ }) });
  check((await gRow.getByText('2022', { exact: true }).count()) === 1, 'Githzerai row has a "2022" tag');
  await top(page, gRow, 260);
  await save(page, '01-species-list');
  await page.getByRole('radio', { name: /^Tabaxi/ }).check();
  await page.getByRole('radio', { name: 'Small', exact: true }).check();
  await top(page, page.getByText('Medium', { exact: true }).first(), 300);
  await save(page, '02-tabaxi-size');
  await page.getByRole('radio', { name: /^Githzerai/ }).check();
  await page.getByRole('radio', { name: 'Intelligence', exact: true }).check();
  await top(page, page.getByRole('radio', { name: 'Intelligence', exact: true }), 300);
  await save(page, '03-githzerai-ability');

  // ---------- Seed characters ----------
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
    [gith, tabaxi],
  );
  await page.reload();

  const open = async (name, tab) => {
    await page.goto(`${base}#/`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.getByRole('link', { name: new RegExp(name) }).click();
    await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
    await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
    await page.locator(`#char-tab-${tab}`).click();
  };

  // ---------- Githzerai Wizard 5: spells ----------
  await open('Barbengal', 'spells');
  for (const n of ['Mage Hand', 'Shield', 'Detect Thoughts']) check((await card(page, n).count()) === 1, `Githzerai 5 has ${n}`);
  const shield = card(page, 'Shield');
  const free = shield.getByRole('button', { name: /^Cast Shield for free/ });
  check((await free.count()) === 1, 'Shield has a Free cast button');
  check((await shield.getByRole('button', { name: /^Use Shield with a level 1 slot/ }).count()) === 1, 'Shield can also use a slot');
  await top(page, shield);
  await save(page, '04-githzerai-shield');
  await top(page, card(page, 'Detect Thoughts'));
  await save(page, '05-githzerai-detect-thoughts');
  await free.click();
  await page.waitForTimeout(400);
  check((await shield.getByText('(0 of 1 left)').count()) === 1, 'after a free cast: 0 of 1 left');
  await top(page, shield);
  await save(page, '06-shield-free-cast-used');

  // ---------- Tabaxi Fighter: Cat's Claws ----------
  await open('King', 'actions');
  const claws = card(page, "Cat's Claws");
  check((await claws.count()) === 1, "Tabaxi has Cat's Claws on the Actions tab");
  await top(page, claws);
  await save(page, '07-tabaxi-cats-claws');
  await page.locator('#char-tab-features').click();
  const agility = card(page, 'Feline Agility');
  check((await agility.getByText(/Recharge: move 0 feet/).count()) === 1, 'Feline Agility shows its recharge rule');
  await top(page, agility);
  await save(page, '08-tabaxi-feline-agility');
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
