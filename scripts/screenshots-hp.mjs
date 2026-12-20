// Visual + behaviour check of the HP block (#30) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-hp.mjs
//   - stores a level 5 Druid saved before #30 (no HP) on the phone, opens it with its PIN
//   - "Set max HP" state, then full, damaged (with temp HP), 0 HP with death saves, conditions
//     picker, Exhaustion, Long Rest
//   - checks no sideways scroll at 360px in every state, 44px touch targets
//   - saves compressed PNGs to docs/screenshots/issue-30/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-30/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData } = await import(`${root}src/character/rules.ts`);
const { druid5 } = await import(`${root}src/character/testCharacters.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const record = { ...druid5(data), pin: await hashPin(PIN) };

const server = await preview({ preview: { port: 4181, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/opt/pw-browsers/chromium');
const browser = await chromium.launch({ executablePath });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

const hpPanel = (page) => page.getByRole('region', { name: 'Hit Points' });

async function save(page, file, width = 390) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 780 });
  await page.waitForTimeout(150);
  const panel = await hpPanel(page).boundingBox();
  await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, panel.y + (await page.evaluate(() => window.scrollY)) - 70));
  await page.waitForTimeout(150);
  const buf = await page.screenshot({ animations: 'disabled' });
  await sharp(buf).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}.png`);
  await page.setViewportSize({ width: 390, height: 844 });
}

async function noSideScroll(page, label) {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(100);
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= 360, `${label}: no sideways scroll at 360px (scrollWidth ${w})`);
  const small = await hpPanel(page)
    .locator('button, input')
    .evaluateAll((els) =>
      els
        .filter((e) => !e.classList.contains('link-button'))
        .map((e) => [e.textContent || e.getAttribute('aria-label'), e.getBoundingClientRect()])
        .filter(([, r]) => r.width < 44 || r.height < 40)
        .map(([t, r]) => `${t} ${Math.round(r.width)}×${Math.round(r.height)}`),
    );
  check(small.length === 0, `${label}: touch targets ≥44px wide at 360px ${small.join(', ')}`);
  await page.setViewportSize({ width: 390, height: 844 });
}

const amount = (page, v) => hpPanel(page).getByRole('textbox', { name: 'Amount of HP' }).fill(v);
const btn = (page, name) => hpPanel(page).getByRole('button', { name, exact: true });
const hpText = (page) => hpPanel(page).locator('.hp-numbers .visually-hidden').textContent();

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
  page.on('console', (m) => m.type() === 'error' && failures.push(`console error: ${m.text()}`));

  await page.goto(`${base}#/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.evaluate(
    (r) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('dnd55', 1);
        req.onupgradeneeded = () => {
          const store = req.result.createObjectStore('characters', { keyPath: 'id' });
          store.createIndex('nameKey', 'nameKey', { unique: true });
        };
        req.onsuccess = () => {
          const tx = req.result.transaction('characters', 'readwrite');
          tx.objectStore('characters').put(r);
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    record,
  );
  await page.reload();
  await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();

  // Old character: no HP saved.
  check(await hpPanel(page).getByLabel(/^Max HP/).isVisible(), 'old character opens with "Set max HP"');
  check(await hpPanel(page).evaluate((el) => getComputedStyle(el).borderTopStyle !== 'none'), 'HP panel is styled (stylesheet loaded)');
  await noSideScroll(page, 'set max HP');
  await save(page, 'hp-set-max');

  await hpPanel(page).getByLabel(/^Max HP/).fill('38');
  await btn(page, 'Set max HP').click();
  check((await hpText(page)) === '38 of 38 HP', 'max HP set: 38 of 38');
  await noSideScroll(page, 'full HP');
  await save(page, 'hp-full');

  await amount(page, '6');
  await btn(page, 'Temp HP').click();
  await amount(page, '15');
  await btn(page, 'Damage').click();
  check((await hpText(page)) === '29 of 38 HP', 'damage 15 with 6 temp HP → 29/38');
  await amount(page, '12');
  await btn(page, 'Damage').click();
  await amount(page, '5');
  await btn(page, 'Temp HP').click();
  await page.locator('.use-toast-close').click();
  check((await hpText(page)) === '17 of 38 HP', 'Bloodied at 17/38');
  await noSideScroll(page, 'damaged');
  await save(page, 'hp-damaged');

  await amount(page, '15'); // 5 temp HP left from earlier, then 17 → 7
  await btn(page, 'Damage').click();
  check((await hpText(page)) === '7 of 38 HP, low', 'low at 7/38 (8 HP or less)');
  check(await hpPanel(page).locator('.hp-ring--low').count() === 1, 'HP ring is in its flickering red low state');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await save(page, 'hp-low');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  await amount(page, '30');
  await btn(page, 'Damage').click();
  check((await hpText(page)) === '0 of 38 HP, low', 'down to 0 HP');
  const ds = hpPanel(page).getByRole('group', { name: 'Death Saving Throws' });
  check(await ds.isVisible(), 'death saves shown at 0 HP');
  await ds.getByRole('button', { name: 'Success 1' }).click();
  await ds.getByRole('button', { name: 'Failure 1' }).click();
  await ds.getByRole('button', { name: 'Failure 2' }).click();
  await page.locator('.use-toast-close').click();
  await noSideScroll(page, '0 HP');
  await save(page, 'hp-zero-death-saves');
  await save(page, 'hp-zero-death-saves-360', 360);

  await amount(page, '1');
  await btn(page, 'Heal').click();
  check((await ds.count()) === 0, 'healing at 0 HP clears and hides death saves');

  await btn(page, 'Add').click();
  await btn(page, 'Poisoned').click();
  await btn(page, 'Prone').click();
  await btn(page, 'Exhaustion: one level more').click();
  await btn(page, 'Exhaustion: one level more').click();
  await page.locator('.use-toast-close').click();
  await noSideScroll(page, 'conditions picker');
  await save(page, 'conditions-picker');
  await hpPanel(page).locator('#cond-picker').scrollIntoViewIfNeeded();
  await save(page, 'conditions-picker-360', 360);

  await btn(page, 'Done').click();
  await save(page, 'conditions-active');

  const rests = page.getByRole('region', { name: /Uses & rests/ });
  await rests.getByRole('button', { name: /Long Rest/ }).click();
  await rests.getByRole('button', { name: 'Take Long Rest' }).click();
  check((await hpText(page)) === '38 of 38 HP', 'Long Rest: HP back to max');
  check((await hpPanel(page).locator('.cond-list').textContent()).includes('Exhaustion 1'), 'Long Rest: Exhaustion 2 → 1');
  await save(page, 'hp-after-long-rest');

  await page.reload();
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check((await hpText(page)) === '38 of 38 HP', 'HP kept after reload');
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
