// Visual + behaviour check of the name + PIN lock (#7) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-pin.mjs
//   - creates two characters with PINs in the wizard, then opens them from Home
//   - checks: wrong PIN refused, right PIN opens, master PIN opens any character, Forgot PIN
//     deletes only after the name is typed, no plain PIN in storage, no sideways scroll at 360px
//   - saves compressed PNGs (390px wide) to docs/screenshots/issue-7/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const outDir = new URL('../docs/screenshots/issue-7/', import.meta.url).pathname;
await mkdir(outDir, { recursive: true });

const server = await preview({ preview: { port: 4177, strictPort: true } });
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

const step = (page, name) => page.getByRole('heading', { level: 2, name, exact: true }).waitFor();
const next = (page) => page.getByRole('button', { name: 'Next' }).click();
const radio = (page, name) => page.getByRole('radio', { name, exact: true }).check();

async function createMonk(page, name, pin, shoot) {
  await page.goto(`${base}#/new`);
  await step(page, 'Name');
  await page.getByLabel('Character name').fill(name);
  await next(page);
  await step(page, 'Lock with a PIN');
  await page.getByLabel('Choose a 4-digit PIN').fill(pin);
  await page.getByLabel('Type the PIN again').fill(pin);
  if (shoot) {
    await noSideScroll(page, 'Wizard PIN step');
    await save(page, 'set-pin-in-wizard');
  }
  await next(page);
  await step(page, 'Species');
  await radio(page, 'Human');
  await radio(page, 'Skilled');
  await next(page);
  await step(page, 'Class and level');
  await radio(page, 'Monk');
  await next(page);
  await step(page, 'Background');
  await radio(page, 'Soldier');
  await radio(page, /^\+1 to all three/);
  await next(page);
  await step(page, 'Check and save');
  await page.getByRole('button', { name: 'Save character' }).click();
  await step(page, `${name} is saved`);
}

const pinBox = (page) => page.getByLabel(/^Enter .*PIN$/);
const lockedHeading = (page, name) => page.getByRole('heading', { name: `${name} is locked` });
const openedHeading = (page) => page.getByRole('heading', { level: 2, name: /^Features/ });

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`page error: ${e.message}`));

  await createMonk(page, 'Mira Thornbloom', '1357', true);
  // Just created: opens without asking in this session.
  await page.getByRole('link', { name: 'Open Mira Thornbloom' }).click();
  await openedHeading(page).waitFor();
  check(true, 'new character opens straight after saving');
  await createMonk(page, 'Bram Ironfoot', '2468', false);

  const stored = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open('dnd55');
        req.onsuccess = () => {
          const all = req.result.transaction('characters').objectStore('characters').getAll();
          all.onsuccess = () => resolve(JSON.stringify(all.result));
        };
      }),
  );
  check(!stored.includes('1357') && !stored.includes('2468') && stored.includes('PBKDF2-SHA-256'), 'IndexedDB has only PIN hashes');

  // A new session (closing the app) locks everything again.
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(`${base}#/`);
  await page.getByRole('link', { name: /Mira Thornbloom/ }).waitFor();
  await noSideScroll(page, 'Home');
  await page.locator('#chars-heading').scrollIntoViewIfNeeded();
  await save(page, 'home-list');

  await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
  await lockedHeading(page, 'Mira Thornbloom').waitFor();
  check((await openedHeading(page).count()) === 0, 'locked character shows no cards');
  await noSideScroll(page, 'PIN prompt');
  await save(page, 'pin-prompt');

  await pinBox(page).fill('9999');
  await page.getByRole('alert').waitFor();
  check((await page.getByRole('alert').textContent()).includes('Wrong PIN'), 'wrong PIN shows an error');
  check((await openedHeading(page).count()) === 0, 'wrong PIN does not open the character');
  await save(page, 'wrong-pin');

  await page.getByRole('button', { name: 'Forgot PIN?' }).click();
  await page.getByRole('heading', { name: 'Forgot the PIN?' }).waitFor();
  const del = page.getByRole('button', { name: 'Delete Mira Thornbloom' });
  check(await del.isDisabled(), 'delete disabled until the name is typed');
  await page.getByLabel(/To delete, type the name/).fill('Mira');
  check(await del.isDisabled(), 'partial name does not enable delete');
  await noSideScroll(page, 'Forgot PIN');
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(page, 'forgot-pin-warning');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await pinBox(page).fill('1357');
  await openedHeading(page).waitFor();
  check(true, 'right PIN opens the character');
  await page.reload();
  await openedHeading(page).waitFor();
  check(true, 'reload in the same session stays unlocked');
  await page.getByRole('button', { name: /Lock$/ }).click();
  await page.getByRole('heading', { level: 1, name: /D&D 5.5/ }).waitFor();
  await page.goto(`${base}#/`);

  // DM master PIN.
  await page.getByRole('link', { name: 'DM master PIN' }).click();
  await page.getByRole('heading', { level: 1, name: 'DM master PIN' }).waitFor();
  await page.getByLabel('Choose a 4-digit master PIN').fill('8080');
  await page.getByLabel('Type the new PIN again').fill('8080');
  await noSideScroll(page, 'Master PIN settings');
  await save(page, 'master-pin-settings');
  await page.getByRole('button', { name: 'Save master PIN' }).click();
  await page.getByRole('status').filter({ hasText: 'Master PIN saved' }).waitFor();
  const master = await page.evaluate(() => localStorage.getItem('dnd55.masterPin'));
  check(!!master && !master.includes('8080'), 'master PIN stored hashed');
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(page, 'master-pin-saved');

  for (const name of ['Mira Thornbloom', 'Bram Ironfoot']) {
    await page.goto(`${base}#/`);
    await page.getByRole('link', { name: new RegExp(name) }).click();
    await lockedHeading(page, name).waitFor();
    await pinBox(page).fill('8080');
    await openedHeading(page).waitFor();
    check(true, `master PIN opens ${name}`);
    await page.getByRole('button', { name: /Lock$/ }).click();
  }

  // Forgot PIN → delete.
  await page.goto(`${base}#/`);
  await page.getByRole('link', { name: /Bram Ironfoot/ }).click();
  await page.getByRole('button', { name: 'Forgot PIN?' }).click();
  await page.getByLabel(/To delete, type the name/).fill('bram ironfoot');
  await page.getByRole('button', { name: 'Delete Bram Ironfoot' }).click();
  await page.getByRole('link', { name: /Mira Thornbloom/ }).waitFor();
  check((await page.getByRole('link', { name: /Bram Ironfoot/ }).count()) === 0, 'Forgot PIN deleted the character');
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
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log('\nAll checks passed. Screenshots in docs/screenshots/issue-7/');
