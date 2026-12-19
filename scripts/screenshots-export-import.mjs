// Visual + behaviour check of character export / import (#13) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-export-import.mjs
//   - imports a character file on Home, then the same file again (name clash), then a broken file
//   - opens the character and exports it (download fallback in desktop Chrome), then re-reads
//     the downloaded file and checks it matches what was imported
//   - checks every screen has no sideways scroll at 360px
//   - saves compressed PNGs to docs/screenshots/issue-13/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const outDir = new URL('../docs/screenshots/issue-13/', import.meta.url).pathname;
await mkdir(outDir, { recursive: true });

const at = '2026-12-19T10:00:00.000Z';
const character = {
  schemaVersion: 1,
  id: 'b5a3c0de-0000-4000-8000-000000000013',
  name: 'Mira Thornbloom',
  nameKey: 'mira thornbloom',
  createdAt: at,
  updatedAt: at,
  rulesVersion: 1,
  classId: 'druid',
  subclassId: 'circle-of-the-land',
  speciesId: 'elf',
  backgroundId: 'sage',
  level: 3,
  choices: {
    species: { 'species-elf-elven-lineage': 'Wood Elf' },
    abilityBoosts: { mode: 'two-one', bonuses: { wis: 2, con: 1 } },
    classOrders: { 'feature-druid-primal-order': 'Magician' },
    classOptions: {},
    speciesFeats: {},
  },
  spells: { cantrips: ['spell-druidcraft', 'spell-produce-flame', 'spell-guidance'], prepared: ['spell-cure-wounds', 'spell-moonbeam'], extra: [] },
  features: [
    'feature-druid-spellcasting',
    'feature-druid-druidic',
    'feature-druid-primal-order',
    'feature-druid-wild-shape',
    'feature-druid-wild-companion',
    'feature-druid-subclass',
    'feature-circle-of-the-land-spells',
    'feature-circle-of-the-land-lands-aid',
  ],
  pin: { algorithm: 'PBKDF2-SHA256', salt: 'c2FsdA==', iterations: 600000, hash: 'aGFzaA==' },
  resources: { 'feature-druid-wild-shape': { spent: 1 } },
  levelHistory: [{ level: 3, at, gained: [] }],
  inventory: [{ id: 'inv-1', name: 'Healing potion', quantity: 2, notes: '', equipped: false }],
  customCards: [],
};
const goodFile = {
  name: 'Mira Thornbloom.dnd55.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ format: 'dnd55-character', formatVersion: 1, exportedAt: at, character })),
};
const brokenFile = { name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"hp": 12, "name": "Mira"') };

const server = await preview({ preview: { port: 4183, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ executablePath });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

async function save(page, file) {
  const buf = await page.screenshot({ animations: 'disabled' });
  await sharp(buf).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}.png`);
}

async function noSideScroll(page, label) {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(100);
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= 360, `${label}: no sideways scroll at 360px (scrollWidth ${w})`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);
}

const fileInput = (page) => page.getByLabel('Character backup file');

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`page error: ${e.message}`));

  await page.goto(`${base}#/`);
  await page.getByText('No characters on this phone yet.').waitFor();
  check(await page.getByRole('button', { name: /Import character/ }).isVisible(), 'Home shows Import character');

  // 1. Import.
  await fileInput(page).setInputFiles(goodFile);
  await page.getByRole('heading', { name: /Mira Thornbloom imported/ }).waitFor();
  await page.getByRole('link', { name: /Mira Thornbloom\s*Level 3 Druid/ }).waitFor();
  check(true, 'import adds the character to the Home list');
  await noSideScroll(page, 'Import success');
  await page.locator('.import-done').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -140));
  await save(page, 'import-success');
  await page.getByRole('button', { name: 'Close' }).click();

  // 2. Same file again → name clash.
  await fileInput(page).setInputFiles(goodFile);
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  check((await dialog.getByLabel('New name for the imported character').inputValue()) === 'Mira Thornbloom (2)', 'clash suggests "Mira Thornbloom (2)"');
  await noSideScroll(page, 'Name clash');
  await dialog.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await page.evaluate(() => window.scrollBy(0, 24));
  await save(page, 'import-name-clash');
  await dialog.getByRole('button', { name: 'Replace…' }).click();
  await dialog.getByText(/can’t be undone/).waitFor();
  await dialog.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await page.evaluate(() => window.scrollBy(0, 24));
  await save(page, 'import-name-clash-replace-confirm');
  await dialog.getByRole('button', { name: 'Back' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  check((await page.locator('.char-list li').count()) === 1, 'Cancel keeps one character');

  // 3. Broken file.
  await fileInput(page).setInputFiles(brokenFile);
  const alert = page.locator('.import-error');
  await alert.waitFor();
  check((await alert.textContent()).includes('Nothing was changed'), 'broken file shows an error');
  check((await page.locator('.char-list li').count()) === 1, 'broken file changes nothing');
  await noSideScroll(page, 'Import error');
  await alert.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -140));
  await save(page, 'import-error');

  // 4. Character page → Export.
  await page.reload();
  await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
  await page.getByRole('heading', { level: 1, name: 'Mira Thornbloom' }).waitFor();
  const exportBtn = page.getByRole('button', { name: /Export character/ });
  await exportBtn.waitFor();
  await noSideScroll(page, 'Character page');
  const [download] = await Promise.all([page.waitForEvent('download'), exportBtn.click()]);
  check(download.suggestedFilename() === 'Mira Thornbloom.dnd55.json', `download named ${download.suggestedFilename()}`);
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  check(exported.format === 'dnd55-character' && exported.formatVersion === 1, 'export file has format + version');
  check(JSON.stringify(exported.character) === JSON.stringify(character), 'exported character equals the imported one (incl. PIN, counters, inventory)');
  await page.getByText(/Saved Mira Thornbloom\.dnd55\.json/).waitFor();
  await exportBtn.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -260));
  await save(page, 'export-button');
  await context.close();
} catch (e) {
  failures.push(String(e));
  console.error(e);
} finally {
  await browser.close();
  await server.close();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nAll checks passed. Screenshots in docs/screenshots/issue-13/');
