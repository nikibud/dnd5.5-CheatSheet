// Visual + behaviour check of the character page with tabs (#8) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-character-tabs.mjs
//   - stores a level 5 Druid and a level 5 Monk (src/character/testCharacters.ts) on the phone,
//     opens each from Home with its PIN, and visits every tab at 390px
//   - checks: PIN asked first, tab bar fixed at the bottom with big touch targets, arrow keys,
//     deep link ?tab=, no sideways scroll at 360px on every tab
//   - saves compressed PNGs to docs/screenshots/issue-8/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-8/`;
await mkdir(outDir, { recursive: true });

// Build the two characters with the app's own code (Node strips the TypeScript types).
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

const server = await preview({ preview: { port: 4180, strictPort: true } });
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

const tab = (page, id) => page.locator(`#char-tab-${id}`);

async function showTab(page, id, file) {
  await tab(page, id).click();
  await page.locator(`#char-panel-${id}`).waitFor({ state: 'visible' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await noSideScroll(page, `${file ?? id}`);
  if (file) await save(page, file);
}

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

  // ---------- Druid 5 ----------
  await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
  const pinBox = page.getByLabel(/^Enter .*PIN$/);
  await pinBox.waitFor();
  check((await page.getByRole('tablist').count()) === 0, 'PIN asked before the tabs show');
  await pinBox.fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check(await page.getByRole('button', { name: /Lock/ }).isVisible(), 'Lock button shown');
  check(await page.getByRole('button', { name: /Export/ }).isVisible(), 'Export button shown');

  const bar = await page.locator('.char-tabbar').boundingBox();
  check(bar && Math.abs(bar.y + bar.height - 844) < 1, `tab bar sits at the bottom of the screen (bottom ${bar && bar.y + bar.height})`);
  const sizes = await page.getByRole('tab').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [Math.round(r.width), Math.round(r.height)]));
  check(sizes.every(([w, h]) => w >= 44 && h >= 44), `every tab is at least 44×44px at 390px (${JSON.stringify(sizes)})`);
  await page.setViewportSize({ width: 360, height: 780 });
  const sizes360 = await page.getByRole('tab').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  const clipped = await page.locator('.char-tab-label').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
  check(sizes360.every((w) => w >= 44), `tabs still ≥44px wide at 360px (${sizes360})`);
  check(clipped.length === 0, `no tab label cut off at 360px (${clipped})`);
  await page.setViewportSize({ width: 390, height: 844 });

  await showTab(page, 'actions', 'druid5-actions');
  await showTab(page, 'bonus', 'druid5-bonus');
  await showTab(page, 'reactions', 'empty-tab');
  await showTab(page, 'spells', 'druid5-spells');
  const slotRows = await page.locator('#char-panel-spells .slot-row').allTextContents();
  check(slotRows.length === 3, `Druid 5 shows 3 slot levels (${slotRows.join(' | ')})`);
  await showTab(page, 'features', 'druid5-features');
  await showTab(page, 'inventory', 'inventory-placeholder');
  check(await page.getByText('Inventory is coming soon').isVisible(), 'Inventory placeholder text');

  // A long tab, scrolled to the end: the bar stays on screen and the last card clears it.
  await tab(page, 'spells').click();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(150);
  const lastCard = await page.locator('#char-panel-spells article').last().boundingBox();
  const barNow = await page.locator('.char-tabbar').boundingBox();
  check(lastCard.y + lastCard.height <= barNow.y, 'last spell card is not hidden behind the tab bar');
  await save(page, 'druid5-spells-end');

  // Keyboard (APG): arrows move focus and selection.
  await tab(page, 'actions').focus();
  await page.keyboard.press('ArrowRight');
  check(await page.evaluate(() => document.activeElement?.id === 'char-tab-bonus'), 'ArrowRight moves to Bonus Actions');
  await page.keyboard.press('End');
  check(await page.evaluate(() => document.activeElement?.id === 'char-tab-inventory'), 'End moves to Inventory');

  // Deep link + remembered tab.
  await page.goto(`${base}#/character/druid5?tab=spells`);
  await page.locator('#char-panel-spells').waitFor({ state: 'visible' });
  check((await tab(page, 'spells').getAttribute('aria-selected')) === 'true', 'deep link ?tab=spells opens Spells');

  // ---------- Monk 5 ----------
  await page.goto(`${base}#/`);
  await page.getByRole('link', { name: /Kestrel/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check((await tab(page, 'spells').count()) === 0, 'Monk has no Spells tab');
  await showTab(page, 'actions', 'monk5-actions');
  await showTab(page, 'bonus', 'monk5-bonus');
  await showTab(page, 'reactions', 'monk5-reactions');
  await showTab(page, 'features', 'monk5-features');
  check(
    (await page.locator('#char-panel-features article', { hasText: "Monk's Focus" }).textContent()).includes('5 times per Short or Long Rest'),
    "Monk's Focus shows 5 uses at level 5",
  );
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
