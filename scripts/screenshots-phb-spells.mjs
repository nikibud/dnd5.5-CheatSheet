// Visual + behaviour check of the PHB 2024 spells (#63) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-phb-spells.mjs
//   - Library: search "Thorn Whip" with the Druid filter; Mind Sliver under Sorcerer
//   - New character: a level 3 Druid prepares Thorn Whip and Summon Beast in the wizard
//   - Spells tab: Thorn Whip casts as a cantrip, Summon Beast's Use spends a level 2 slot and
//     offers the higher-level row
//   - saves compressed PNGs at 390px to docs/screenshots/issue-63/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const outDir = new URL('../docs/screenshots/issue-63/', import.meta.url).pathname;
await mkdir(outDir, { recursive: true });
const server = await preview({ preview: { port: 4191, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath = process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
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
const step = (page, name) => page.getByRole('heading', { level: 2, name, exact: true }).waitFor();
const next = (page) => page.getByRole('button', { name: 'Next' }).click();
const radio = (page, name) => page.getByRole('radio', { name, exact: true }).check();
const card = (page, name) => page.locator('article', { has: page.getByRole('heading', { name, exact: true }) });

try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`page error: ${e.message}`));

  // ---------- Library ----------
  await page.goto(`${base}#/library`);
  await page.getByRole('status').waitFor();
  await page.getByRole('combobox', { name: 'Class' }).selectOption('druid');
  await page.getByRole('searchbox').fill('thorn whip');
  const names = await page.locator('article.card .card-flip').allTextContents();
  check(names.length === 1 && names[0].includes('Thorn Whip'), `Library, Druid + "thorn whip": ${names.join(', ')}`);
  await page.getByRole('button', { name: 'Thorn Whip', exact: true }).click();
  await page.waitForTimeout(200);
  await save(page, 'library-thorn-whip');
  await page.getByRole('combobox', { name: 'Class' }).selectOption('sorcerer');
  await page.getByRole('searchbox').fill('mind sliver');
  check((await page.getByRole('status').textContent()) === '1 card', 'Library, Sorcerer + "mind sliver": 1 card');
  await page.getByRole('combobox', { name: 'Class' }).selectOption('');
  await page.getByRole('searchbox').fill('summon');
  const summons = await page.locator('article.card .card-flip').allTextContents();
  check(summons.length === 10, `Library "summon": ${summons.length} cards (9 Summon spells + Instant Summons)`);
  await save(page, 'library-summon-spells');

  // ---------- New Druid prepares Thorn Whip and Summon Beast ----------
  await page.goto(`${base}#/new`);
  await step(page, 'Name');
  await page.getByLabel('Character name').fill('Boris Test');
  await next(page);
  await step(page, 'Lock with a PIN');
  await page.getByLabel('Choose a 4-digit PIN').fill('1357');
  await page.getByLabel('Type the PIN again').fill('1357');
  await next(page);
  await step(page, 'Species');
  await radio(page, 'Elf');
  await radio(page, 'Wood Elf');
  await next(page);
  await step(page, 'Class and level');
  await page.getByRole('button', { name: 'Raise level' }).click();
  await page.getByRole('button', { name: 'Raise level' }).click();
  await radio(page, 'Druid');
  await next(page);
  await step(page, 'Subclass');
  await radio(page, 'Circle of the Land');
  await next(page);
  await step(page, 'Background');
  await radio(page, 'Sage');
  await page.getByRole('combobox', { name: '+2 to' }).selectOption('wis');
  await page.getByRole('combobox', { name: '+1 to' }).selectOption('con');
  await next(page);
  // Any further choice steps before Spells: pick the first option of each.
  for (let i = 0; i < 6; i++) {
    const h = (await page.getByRole('heading', { level: 2 }).first().textContent()).trim();
    if (h === 'Spells') break;
    if (h === 'Class choices') await radio(page, 'Warden');
    await next(page);
  }
  await step(page, 'Spells');
  const group = (name) => page.getByRole('group', { name, exact: true });
  await page.getByLabel('Find a spell').fill('thorn whip');
  await group('Druid cantrips').getByRole('checkbox', { name: 'Thorn Whip', exact: true }).check();
  await page.getByLabel('Find a spell').fill('');
  await group('Druid cantrips').getByRole('checkbox', { name: 'Thunderclap', exact: true }).check();
  const prepared = group('Prepared spells (level 1–2)');
  for (const s of ['Summon Beast', 'Beast Sense', 'Cure Wounds', 'Entangle', 'Goodberry', 'Moonbeam']) await prepared.getByRole('checkbox', { name: s, exact: true }).check();
  // Sage's Magic Initiate (Wizard): two new PHB 2024 spells.
  for (const s of ['Mind Sliver', 'Toll the Dead']) await group('Wizard cantrips').getByRole('checkbox', { name: s, exact: true }).check();
  await group('Wizard level 1 spell').getByRole('checkbox', { name: 'Witch Bolt', exact: true }).check();
  await page.getByLabel('Find a spell').fill('beast');
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(page, 'druid-prepares-summon-beast');
  await page.getByLabel('Find a spell').fill('thorn');
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(page, 'druid-prepares-thorn-whip');
  await page.getByLabel('Find a spell').fill('');
  await next(page);
  await step(page, 'Check and save');
  await page.getByRole('button', { name: 'Save character' }).click();
  await step(page, 'Boris Test is saved');
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('link', { name: /Boris Test/ }).click();
  const pinBox = page.getByLabel(/^Enter .*PIN$/);
  if (await pinBox.isVisible().catch(() => false)) await pinBox.fill('1357');
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  await page.locator('#char-tab-spells').click();

  const tw = card(page, 'Thorn Whip');
  check((await tw.count()) === 1, 'Spells tab shows Thorn Whip');
  const sb = card(page, 'Summon Beast');
  const use = sb.getByRole('button', { name: /^Use Summon Beast/ });
  check((await use.textContent()).startsWith('Use (Lv 2'), `Summon Beast Use: "${await use.textContent()}"`);
  await sb.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -80));
  await save(page, 'druid-spells-tab');
  await use.click();
  await page.locator('.use-toast-msg').waitFor();
  check(/level 2 slot/i.test(await page.locator('.use-toast-msg').textContent()), `toast: ${await page.locator('.use-toast-msg').textContent()}`);
  await save(page, 'druid-used-summon-beast');
  await tw.scrollIntoViewIfNeeded();
  const cast = tw.getByRole('button', { name: /Thorn Whip/ }).filter({ hasText: /Cast|Use/ });
  check((await cast.count()) >= 1, `Thorn Whip has a cast button (${await cast.first().textContent()})`);
  await page.evaluate(() => window.scrollBy(0, -80));
  await save(page, 'druid-thorn-whip-card');
  await context.close();
} catch (e) {
  failures.push(String(e));
} finally {
  await browser.close();
  await server.close();
}
if (failures.length) {
  console.error(`\n${failures.length} failure(s):\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('\nAll checks passed. Screenshots in docs/screenshots/issue-63/');
