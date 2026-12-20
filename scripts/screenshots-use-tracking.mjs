// Visual + behaviour check of use tracking with Short and Long Rests (#9) in real Chrome.
// Usage: npm run build && node scripts/screenshots-use-tracking.mjs
//   - stores the level 5 Monk and Druid (src/character/testCharacters.ts), opens each with its PIN
//   - Monk: spends Focus Points from the panel and from Flurry of Blows, blocked at 0 with a hint
//   - Druid: spends Wild Shape and spell slots, Short Rest (Wild Shape +1, slots stay spent),
//     Long Rest after confirming (everything back)
//   - closes the tab and opens the app again: counters still spent
//   - checks 44px touch targets and no sideways scroll at 360px
//   - saves compressed PNGs to docs/screenshots/issue-9/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-9/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData } = await import(`${root}src/character/rules.ts`);
const { druid5, monk5 } = await import(`${root}src/character/testCharacters.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const pin = await hashPin(PIN);
const records = [{ ...druid5(data), pin }, { ...monk5(data), pin }];

const server = await preview({ preview: { port: 4181, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ executablePath });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

async function save(page, file, clip) {
  const buf = await page.screenshot({ animations: 'disabled', ...(clip && { clip }) });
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

const panelRow = (page, key) => page.locator(`.res-panel [data-pool="${key}"]`);
const useIn = (page, key) => panelRow(page, key).getByRole('button', { name: /^Use / });
const label = (loc) => loc.getAttribute('aria-label');

async function openCharacter(page, name) {
  await page.goto(`${base}#/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.getByRole('link', { name: new RegExp(name) }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
}

/** Screenshot from the top of an element (panel / section) down one phone screen. */
async function shotFrom(page, locator, file) {
  await locator.scrollIntoViewIfNeeded();
  await page.evaluate((y) => window.scrollTo(0, y), await locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY - 8));
  await page.waitForTimeout(150);
  await save(page, file);
}

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  let page = await context.newPage();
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
    records,
  );
  await page.reload();

  // ---------- Monk: Focus Points ----------
  await openCharacter(page, 'Kestrel');
  const panel = page.locator('.res-panel');
  const FOCUS = 'feature-monk-monks-focus';
  check((await label(useIn(page, FOCUS))).includes('Focus Points: 5 of 5 left'), 'Monk 5 starts with 5 of 5 Focus Points');
  const sizes = await page.locator('.res-panel .res-btn, .res-rest').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [Math.round(r.width), Math.round(r.height)]));
  check(sizes.every(([w, h]) => w >= 44 && h >= 44), `every Use / + / rest button is at least 44×44px (${JSON.stringify(sizes)})`);
  await shotFrom(page, panel, 'before-spend');
  await noSideScroll(page, 'Uses panel');

  await useIn(page, FOCUS).click();
  // Flurry of Blows (Bonus Actions tab) spends 1 Focus Point from its card.
  await page.locator('#char-tab-bonus').click();
  const flurry = page.locator('article', { has: page.getByRole('heading', { name: 'Flurry of Blows' }) });
  const flurryUse = flurry.getByRole('button', { name: /^Use Flurry of Blows/ });
  check((await flurryUse.textContent()) === 'Use (–1 Focus Point)', 'Flurry of Blows card offers "Use (–1 Focus Point)"');
  const box = await flurryUse.boundingBox();
  check(box && box.height >= 44, `card Use button is at least 44px tall (${box && Math.round(box.height)})`);
  await flurryUse.click();
  check((await flurry.getAttribute('data-face')) === 'front', 'tapping Use does not flip the card');
  check((await label(useIn(page, FOCUS))).includes('3 of 5 left'), 'two Focus Points spent (panel + card): 3 of 5 left');
  check(/Used 1 Focus Point/.test(await page.locator('.use-toast').textContent()), 'toast says what was used, with Undo');
  await page.locator('#char-tab-actions').click();
  await shotFrom(page, panel, 'after-spend');
  await shotFrom(page, flurry, 'card-use-button').catch(() => undefined);

  // Spend the rest, then try again: blocked with a hint.
  for (let i = 0; i < 3; i++) await useIn(page, FOCUS).click();
  check((await label(useIn(page, FOCUS))).includes('0 of 5 left'), '0 of 5 Focus Points left');
  // aria-disabled (still focusable and tappable): Playwright needs force for it.
  await useIn(page, FOCUS).click({ force: true });
  const hint = await page.locator('.use-toast--hint').textContent();
  check(/No Focus Points left/.test(hint), `tapping Use at 0 is blocked with a hint ("${hint.trim()}")`);
  check((await label(useIn(page, FOCUS))).includes('0 of 5 left'), 'still 0 after the blocked tap (not negative)');
  await shotFrom(page, panel, 'blocked-at-zero');
  await noSideScroll(page, 'Hint toast');

  // ---------- Close the tab and open the app again ----------
  await page.waitForTimeout(300);
  await page.close();
  page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`page error: ${e.message}`));
  await openCharacter(page, 'Kestrel');
  check((await label(useIn(page, FOCUS))).includes('0 of 5 left'), 'after closing and reopening the app: still 0 of 5 Focus Points');
  await shotFrom(page, page.locator('.res-panel'), 'after-reopen');
  await page.getByRole('button', { name: /Short Rest/ }).click();
  check((await label(useIn(page, FOCUS))).includes('5 of 5 left'), 'Monk Short Rest: all 5 Focus Points back');
  await page.reload();
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check((await label(useIn(page, FOCUS))).includes('5 of 5 left'), 'after a reload: still 5 of 5 (the rest was saved)');

  // ---------- Druid: Wild Shape + spell slots ----------
  await openCharacter(page, 'Mira Thornbloom');
  const WS = 'feature-druid-wild-shape';
  await useIn(page, WS).click();
  await useIn(page, WS).click();
  await page.locator('#char-tab-spells').click();
  const slots = page.getByRole('region', { name: 'Spell slots' });
  await slots.getByRole('button', { name: /Use a level 1 slot/ }).click();
  await slots.getByRole('button', { name: /Use a level 1 slot/ }).click();
  const moon = page.locator('article', { has: page.getByRole('heading', { name: 'Moonbeam' }) });
  // #48: the card's "Higher" control opens the upcast row.
  await moon.getByRole('button', { name: 'Cast Moonbeam at a higher level' }).click();
  await moon.getByRole('button', { name: /^Cast Moonbeam with a level 3 slot/ }).click();
  check((await label(slots.getByRole('button', { name: /Use a level 3 slot/ }))).includes('1 of 2 left'), 'Moonbeam cast from its card with a level 3 slot');
  const slotSizes = await slots.locator('.res-btn').evaluateAll((els) => els.map((e) => Math.round(Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height))));
  check(slotSizes.every((s) => s >= 44), `slot buttons at least 44px (${slotSizes.join(',')})`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shotFrom(page, slots, 'spell-slots');
  await noSideScroll(page, 'Spells tab with slot buttons');
  await shotFrom(page, moon, 'cast-with-slot');

  await page.getByRole('button', { name: /Short Rest/ }).click();
  check((await label(useIn(page, WS))).includes('1 of 2 left'), 'Druid Short Rest: Wild Shape regains one use (0 → 1 of 2)');
  check((await label(slots.getByRole('button', { name: /Use a level 1 slot/ }))).includes('2 of 4 left'), 'Druid Short Rest: spell slots stay spent (2 of 4)');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shotFrom(page, page.locator('.res-panel'), 'after-short-rest');

  await page.getByRole('button', { name: /Long Rest/ }).click();
  check(await page.getByRole('button', { name: 'Take Long Rest' }).isVisible(), 'Long Rest asks for confirmation');
  await shotFrom(page, page.locator('.res-panel'), 'long-rest-confirm');
  await page.getByRole('button', { name: 'Take Long Rest' }).click();
  check((await label(useIn(page, WS))).includes('2 of 2 left'), 'Long Rest: Wild Shape full');
  check((await label(slots.getByRole('button', { name: /Use a level 1 slot/ }))).includes('4 of 4 left'), 'Long Rest: level 1 slots full');
  check((await label(slots.getByRole('button', { name: /Use a level 3 slot/ }))).includes('2 of 2 left'), 'Long Rest: level 3 slots full');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shotFrom(page, page.locator('.res-panel'), 'after-long-rest');

  const css = await page.evaluate(() => getComputedStyle(document.querySelector('.res-btn.res-use')).backgroundColor);
  check(css !== 'rgba(0, 0, 0, 0)', `stylesheet applied (Use button background ${css})`);
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
