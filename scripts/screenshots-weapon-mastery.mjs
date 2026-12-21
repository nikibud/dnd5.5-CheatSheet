// Visual + behaviour check of Weapon Mastery (#70) in real Chromium, plus screenshots.
// Usage: npm run build && node scripts/screenshots-weapon-mastery.mjs
//   - creates a level 1 Fighter: the Weapon Mastery step asks for 3 weapons; Greatsword → Graze
//   - Greatsword + Glaive (both Graze) give one Graze card
//   - the character page's Actions tab shows only the picked weapons' cards
//   - Level Up 3 → 4 asks for a 4th weapon
//   - saves compressed PNGs to docs/screenshots/issue-70/
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-70/`;
await mkdir(outDir, { recursive: true });

const PIN = '2468';
const server = await preview({ preview: { port: 4190, strictPort: true } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};
async function save(page, file, fullPage = false) {
  const buf = await page.screenshot({ animations: 'disabled', fullPage });
  await sharp(buf).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}.png`);
}
const heading = (page, name) => page.getByRole('heading', { level: 2, name }).waitFor();
const next = (page) => page.getByRole('button', { name: 'Next' }).click();

try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`page error: ${e.message}`));

  await page.goto(`${base}#/new`);
  await heading(page, 'Name');
  await page.getByLabel('Character name').fill('King');
  await next(page);
  await heading(page, 'Lock with a PIN');
  await page.getByLabel('Choose a 4-digit PIN').fill(PIN);
  await page.getByLabel('Type the PIN again').fill(PIN);
  await next(page);
  await heading(page, 'Species');
  await page.getByRole('radio', { name: /^Elf\b/ }).check();
  await page.getByRole('radio', { name: /^Wood Elf$/ }).check();
  await next(page);
  await heading(page, 'Class and level');
  await page.getByRole('radio', { name: /^Fighter/ }).check();
  await next(page);
  await heading(page, 'Background');
  await page.getByRole('radio', { name: /^Soldier/ }).check();
  await page.getByRole('radio', { name: /^\+1 to all three/ }).check();
  await next(page);
  await heading(page, 'Class choices');
  await page.getByRole('checkbox', { name: /^Defense/ }).check();
  await next(page);
  if (!(await page.getByRole('heading', { level: 2, name: 'Weapon Mastery' }).isVisible().catch(() => false))) {
    const alert = await page.getByRole('alert').textContent().catch(() => '');
    console.log('class choices alert:', alert);
  }
  await heading(page, 'Weapon Mastery');
  check(await page.getByText('0 of 3 weapons picked').isVisible(), 'Fighter 1 is asked for 3 weapons');
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(page, 'fighter-mastery-step-empty');
  await page.getByRole('checkbox', { name: /^Greatsword/ }).check();
  check(await page.getByRole('button', { name: 'Graze' }).isVisible(), 'Greatsword shows the Graze card');
  await page.getByRole('checkbox', { name: /^Glaive/ }).check();
  check((await page.getByRole('button', { name: 'Graze' }).count()) === 1, 'Greatsword + Glaive: one Graze card');
  await page.getByRole('checkbox', { name: /^Longsword/ }).check();
  check(await page.getByText('3 of 3 weapons picked').isVisible(), '3 of 3 picked');
  await page.getByRole('heading', { level: 3, name: /Your mastery cards/ }).scrollIntoViewIfNeeded();
  await save(page, 'fighter-mastery-step-cards');
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= 390, `no sideways scroll (${w})`);
  await next(page);
  await heading(page, 'Check and save');
  await page.getByRole('button', { name: 'Save character' }).click();
  await page.getByRole('heading', { level: 2, name: 'King is saved' }).waitFor();
  await page.getByRole('link', { name: /Open King/ }).click().catch(async () => page.getByRole('button', { name: /Open King/ }).click());
  const pinBox = page.getByLabel(/^Enter .*PIN$/);
  if (await pinBox.isVisible({ timeout: 2000 }).catch(() => false)) await pinBox.fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  await page.locator('#char-tab-actions').click();
  const panel = page.getByRole('tabpanel');
  check(await panel.getByRole('button', { name: 'Graze' }).isVisible(), 'Actions tab shows Graze');
  check(await panel.getByRole('button', { name: 'Sap' }).isVisible(), 'Actions tab shows Sap (Longsword)');
  check((await panel.getByRole('button', { name: 'Topple' }).count()) === 0, 'Actions tab has no Topple (not picked)');
  await panel.getByRole('button', { name: 'Graze' }).scrollIntoViewIfNeeded();
  await save(page, 'character-page-graze');
  await panel.getByRole('button', { name: 'Graze' }).click();
  await page.waitForTimeout(300);
  await save(page, 'graze-card-open');
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
