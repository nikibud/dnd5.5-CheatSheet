// Visual + behaviour check of the Tactics tab (#49) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-tactics.mjs
//   - stores Boris (Moon Druid 5, the user's character) with and without Entangle prepared and a
//     level 1 Druid, opens each with its PIN and shows the Tactics tab at 390px and 360px
//   - checks: tips start collapsed to their summary phrase (rows ≥ 44px tall), a tap on a summary
//     opens the full text without opening a card, the Entangle + Wild Shape tip shows only with
//     Entangle, no Wild Shape tips at level 1, the empty Opening move group shows a general tip,
//     a tip link opens the card in a sheet,
//     the 7-tab bar keeps 44px targets and unclipped labels, no sideways scroll at 360px
//   - saves compressed PNGs to docs/screenshots/issue-49/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-49/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData } = await import(`${root}src/character/rules.ts`);
const { boris, borisWithEntangle } = await import(`${root}src/tactics/testBoris.ts`);
const { druid1 } = await import(`${root}src/tactics/testDruid1.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const pin = await hashPin(PIN);
const withEntangle = { ...borisWithEntangle(), id: 'boris-entangle', name: 'Boris', nameKey: 'boris' };
const without = { ...boris(), id: 'boris-plain', name: 'Boris (no Entangle)', nameKey: 'boris (no entangle)' };
const level1 = { ...druid1(data), pin };
const records = [
  { ...withEntangle, pin },
  { ...without, pin },
  level1,
];

const server = await preview({ preview: { port: 4183, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/opt/pw-browsers/chromium');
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

async function width360(page, label) {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(150);
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= 360, `${label}: no sideways scroll at 360px (scrollWidth ${w})`);
}

const tipTexts = (page) => page.locator('#char-panel-tactics li.tactics-tip').allTextContents();
const toTop = (page) =>
  page.evaluate(() => {
    const top = document.getElementById('char-panel-tactics').getBoundingClientRect().top + window.scrollY - 8;
    window.scrollTo(0, top);
  });

async function openTactics(page, record) {
  await page.goto(`${base}#/character/${record.id}?tab=tactics`);
  await page.reload();
  const pinBox = page.getByLabel(/^Enter .*PIN$/);
  await pinBox.waitFor();
  await pinBox.fill(PIN);
  await page.locator('#char-panel-tactics .tactics-group').first().waitFor();
  await page.evaluate(() => {
    const top = document.getElementById('char-panel-tactics').getBoundingClientRect().top + window.scrollY - 8;
    window.scrollTo(0, top);
  });
  await page.waitForTimeout(150);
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
  page.on('console', (m) => m.type() === 'error' && failures.push(`console error: ${m.text()}`));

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

  // ---------- Boris with Entangle ----------
  await openTactics(page, withEntangle);
  let tips = await tipTexts(page);
  check(/^Entangle, then Wild ShapeOpen with Entangle, then use Wild Shape/.test(tips[0] ?? ''), `Boris + Entangle: first tip is "${(tips[0] ?? '').slice(0, 60)}…"`);
  // The tab bar with 7 tabs.
  const sizes = await page.getByRole('tab').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [Math.round(r.width), Math.round(r.height)]));
  check(sizes.length === 7 && sizes.every(([w, h]) => w >= 44 && h >= 44), `7 tabs, each at least 44×44px at 390px (${JSON.stringify(sizes)})`);
  const groupsTitles = await page.locator('#char-panel-tactics .tactics-group-title').allTextContents();
  check(groupsTitles.join('|') === 'Opening move|Every turn|When things go wrong|Out of combat', `groups: ${groupsTitles.join(' · ')}`);
  // Collapsed by default: only summary rows, no card links visible.
  const openCount = await page.locator('#char-panel-tactics details[open]').count();
  const linksVisible = await page.locator('#char-panel-tactics .tactics-card-link').evaluateAll((els) => els.filter((e) => e.checkVisibility()).length);
  check(openCount === 0 && linksVisible === 0, `all tips start collapsed (${openCount} open, ${linksVisible} card links visible)`);
  const rows = await page.locator('#char-panel-tactics .tactics-tip-summary').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  check(rows.length > 8 && rows.every((h) => h >= 44), `${rows.length} summary rows, each ≥ 44px tall (${Math.min(...rows)}–${Math.max(...rows)}px)`);
  await save(page, 'boris-collapsed-390');
  await page.evaluate(() => window.scrollBy(0, 640));
  await page.waitForTimeout(100);
  await save(page, 'boris-collapsed-390-more');

  // Tap the first summary: it opens, and no card sheet opens.
  await toTop(page);
  const first = page.locator('#char-panel-tactics li.tactics-tip').first();
  await first.locator('summary').tap();
  await page.waitForTimeout(250);
  check(await first.locator('details').evaluate((d) => d.open), 'tapping the summary opens the full tip');
  check((await page.getByRole('dialog').count()) === 0, 'tapping the summary does not open a card');
  check(await first.locator('.tactics-card-link', { hasText: 'Entangle' }).isVisible(), 'the opened tip shows its card links');
  await save(page, 'boris-expanded-390');
  await width360(page, 'Boris tactics, one tip open');
  await toTop(page);
  await page.waitForTimeout(100);
  await save(page, 'boris-expanded-360');
  await page.setViewportSize({ width: 390, height: 844 });
  await toTop(page);

  // A card opened from a tip link.
  await first.locator('.tactics-card-link', { hasText: 'Entangle' }).click();
  const sheet = page.getByRole('dialog', { name: 'Entangle' });
  await sheet.waitFor();
  await page.waitForTimeout(250);
  check(await sheet.locator('article.card').isVisible(), 'tapping "Entangle" opens the Entangle card in a sheet');
  check((await sheet.locator('.card-use-btn').count()) > 0, 'the sheet has the same Use/Cast buttons as the Spells tab');
  const closeBox = await sheet.getByRole('button', { name: 'Close' }).boundingBox();
  check(closeBox && closeBox.height >= 44, `Close button is ${closeBox && Math.round(closeBox.height)}px tall`);
  await save(page, 'card-from-tip-390');
  // Flip to the full rules inside the sheet.
  await sheet.locator('.card-flip').click();
  await page.waitForTimeout(400);
  await save(page, 'card-from-tip-390-back');
  await width360(page, 'card sheet');
  await save(page, 'card-from-tip-360');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await page.getByRole('dialog').count()) === 0, 'Esc closes the sheet');
  check(await page.evaluate(() => document.activeElement?.classList.contains('tactics-card-link')), 'focus goes back to the tapped card name');
  check(await first.locator('details').evaluate((d) => d.open), 'the tip stays open after the card sheet closes');
  await first.locator('summary').tap();
  await page.waitForTimeout(150);

  // 360px: the panel and the 7-tab bar.
  await width360(page, 'Boris tactics');
  const sizes360 = await page.getByRole('tab').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  const clipped = await page.locator('.char-tab-label').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
  check(sizes360.every((w) => w >= 44), `tabs at 360px are ≥44px wide (${sizes360.join(', ')})`);
  check(clipped.length === 0, `no tab label cut off at 360px (${clipped.join(', ') || 'none'})`);
  await toTop(page);
  await page.waitForTimeout(100);
  await save(page, 'boris-collapsed-360');
  await page.setViewportSize({ width: 390, height: 844 });

  // ---------- Boris without Entangle ----------
  await openTactics(page, without);
  tips = await tipTexts(page);
  check(!tips.some((t) => t.includes('Entangle')), 'Boris without Entangle: no tip mentions Entangle');
  check(tips.some((t) => t.includes('Moonbeam')), 'Boris without Entangle: Moonbeam tips still show');
  await save(page, 'boris-no-entangle-390');
  await width360(page, 'Boris without Entangle');
  await page.setViewportSize({ width: 390, height: 844 });

  // ---------- Level 1 Druid ----------
  await openTactics(page, level1);
  tips = await tipTexts(page);
  check(tips.length > 0 && !tips.some((t) => t.includes('Wild Shape')), `level 1 Druid: ${tips.length} tips, none about Wild Shape`);
  const opening = page.locator('.tactics-group--opening');
  check((await opening.locator('.tactics-fallback').count()) === 1, 'level 1 Druid: Opening move shows a general tip');
  await opening.locator('.tactics-fallback summary').tap();
  await page.waitForTimeout(200);
  check(await opening.locator('.tactics-fallback').evaluate((d) => d.open), 'the general tip opens like a tip');
  await save(page, 'druid1-fallback-390');
  await width360(page, 'level 1 Druid');
  await save(page, 'druid1-fallback-360');
} finally {
  await browser.close();
  await server.httpServer.close();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
