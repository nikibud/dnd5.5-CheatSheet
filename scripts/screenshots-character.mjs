// Visual + behaviour check of the new character wizard (#6) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-character.mjs
//   - serves dist/ with `vite preview`, creates a level 3 Druid step by step at 390px
//   - checks every step has no sideways scroll at 360px
//   - checks the duplicate-name message, the Home list and that the character survives a reload
//   - saves compressed PNGs to docs/screenshots/issue-6/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const outDir = new URL('../docs/screenshots/issue-6/', import.meta.url).pathname;
await mkdir(outDir, { recursive: true });

const server = await preview({ preview: { port: 4176, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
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
const tick = (page, name) => page.getByRole('checkbox', { name, exact: true }).check();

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

  await page.goto(`${base}#/new`);
  await step(page, 'Name');
  await page.getByLabel('Character name').fill('Mira Thornbloom');
  await noSideScroll(page, 'Name');
  await save(page, '01-name');
  await next(page);

  await step(page, 'Lock with a PIN'); // #7
  await page.getByLabel('Choose a 4-digit PIN').fill('1357');
  await page.getByLabel('Type the PIN again').fill('1357');
  await next(page);

  await step(page, 'Species');
  await radio(page, 'Elf');
  await radio(page, 'Wood Elf');
  await noSideScroll(page, 'Species');
  await page.getByRole('heading', { level: 2 }).scrollIntoViewIfNeeded();
  await save(page, '02-species');
  await page.getByRole('radiogroup', { name: /Elven Lineage/ }).or(page.locator('fieldset', { hasText: 'Choose your Elven Lineage' })).first().scrollIntoViewIfNeeded();
  await save(page, '02b-species-lineage');
  await next(page);

  await step(page, 'Class and level');
  await page.getByRole('button', { name: 'Raise level' }).click();
  await page.getByRole('button', { name: 'Raise level' }).click();
  await radio(page, 'Druid');
  await noSideScroll(page, 'Class');
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(page, '03-class-level');
  await next(page);

  await step(page, 'Subclass');
  await radio(page, 'Circle of the Land');
  await noSideScroll(page, 'Subclass');
  await save(page, '04-subclass');
  await next(page);

  await step(page, 'Background');
  await radio(page, 'Sage');
  await page.getByRole('combobox', { name: '+2 to' }).selectOption('wis');
  await page.getByRole('combobox', { name: '+1 to' }).selectOption('con');
  await noSideScroll(page, 'Background');
  await page.locator('fieldset', { hasText: 'Ability score increases' }).scrollIntoViewIfNeeded();
  await save(page, '05-background');
  await next(page);

  await step(page, 'Class choices');
  await radio(page, 'Magician');
  await noSideScroll(page, 'Class choices');
  await save(page, '06-class-choices');
  await next(page);

  await step(page, 'Spells');
  check((await page.getByRole('checkbox', { name: 'Fireball' }).count()) === 0, 'Druid list has no Fireball');
  check((await page.getByRole('checkbox', { name: 'Call Lightning' }).count()) === 0, 'level 3 Druid spell not offered at level 3');
  const group = (name) => page.getByRole('group', { name, exact: true });
  const cantrips = group('Druid cantrips');
  const prepared = group('Prepared spells (level 1–2)');
  for (const s of ['Druidcraft', 'Produce Flame', 'Guidance']) await tick(cantrips, s);
  for (const s of ['Cure Wounds', 'Faerie Fire', 'Thunderwave', 'Goodberry', 'Moonbeam', 'Barkskin']) await tick(prepared, s);
  const other = prepared.getByRole('checkbox', { name: 'Entangle', exact: true });
  check(await other.isDisabled(), 'spell limit reached: other spells disabled');
  check(await cantrips.getByRole('checkbox', { name: 'Shillelagh', exact: true }).isDisabled(), 'cantrip limit reached (3 with Magician)');
  check((await group('Wizard level 1 spell').getByRole('checkbox', { name: 'Cure Wounds', exact: true }).count()) === 0, 'Magic Initiate (Wizard) offers only Wizard spells');
  for (const s of ['Fire Bolt', 'Mage Hand']) await tick(group('Wizard cantrips'), s);
  await tick(group('Wizard level 1 spell'), 'Shield');
  await noSideScroll(page, 'Spells');
  await other.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -120));
  await save(page, '07-spells-limit-reached');
  // Search filter view.
  await page.getByLabel('Find a spell').fill('moon');
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(page, '07b-spells-search');
  await page.getByLabel('Find a spell').fill('');
  await next(page);

  await step(page, 'Check and save');
  for (const n of ['Wild Shape', 'Wild Companion', 'Druid Subclass', "Land's Aid"])
    check((await page.getByRole('button', { name: n, exact: true }).count()) === 1, `review shows ${n}`);
  await noSideScroll(page, 'Review');
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(page, '08-review');
  await page.getByRole('button', { name: 'Wild Shape', exact: true }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -200));
  await save(page, '08b-review-cards');
  await page.getByRole('button', { name: 'Save character' }).click();

  await step(page, 'Mira Thornbloom is saved');
  await noSideScroll(page, 'Saved');
  await save(page, '09-saved-backup-reminder');

  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('link', { name: /Mira Thornbloom/ }).waitFor();
  check(true, 'Home lists the saved character');
  await noSideScroll(page, 'Home');
  await page.locator('#chars-heading').scrollIntoViewIfNeeded();
  await save(page, '10-home-list');

  // App restart: reload the whole page, then open the character.
  await page.reload();
  await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
  await page.getByRole('heading', { level: 1, name: 'Mira Thornbloom' }).waitFor();
  check((await page.getByRole('button', { name: 'Wild Shape', exact: true }).count()) === 1, 'after reload: character opens with its cards');
  await noSideScroll(page, 'Character view');
  await save(page, '11-character-after-reload');

  // Duplicate name.
  await page.goto(`${base}#/new`);
  await step(page, 'Name');
  await page.getByLabel('Character name').fill('mira  thornbloom');
  await next(page);
  const alert = page.getByRole('alert');
  await alert.waitFor();
  check((await alert.textContent()).includes('There is already a character called'), 'duplicate name refused with a message');
  await noSideScroll(page, 'Duplicate name');
  await save(page, '12-duplicate-name');

  // Level 2 Monk review (Focus Points 2).
  await page.getByLabel('Character name').fill('Kai');
  await next(page);
  await step(page, 'Lock with a PIN');
  await page.getByLabel('Choose a 4-digit PIN').fill('2468');
  await page.getByLabel('Type the PIN again').fill('2468');
  await next(page);
  await step(page, 'Species');
  await radio(page, 'Human');
  await radio(page, 'Skilled');
  await next(page);
  await step(page, 'Class and level');
  await page.getByRole('button', { name: 'Raise level' }).click();
  await radio(page, 'Monk');
  await next(page);
  await step(page, 'Background');
  await radio(page, 'Soldier');
  await radio(page, /^\+1 to all three/);
  await next(page);
  await step(page, 'Check and save');
  await page.locator('.numbers').scrollIntoViewIfNeeded();
  await save(page, '13-monk-level-2-review');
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
console.log('\nAll checks passed. Screenshots in docs/screenshots/issue-6/');
