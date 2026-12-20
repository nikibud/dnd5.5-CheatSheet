// Visual + behaviour check of the spell card Use button (#48) in real Chrome.
// Usage: npm run build && node scripts/screenshots-spell-use.mjs
//   - stores the level 5 Druid and a level 5 Warlock, opens each with its PIN, Spells tab
//   - Druid: Use on Entangle (level 1 slot, toast with Undo), the "Higher" upcast row, Undo,
//     level 1 used up (Use takes level 2, Higher stays: PR 54 review), every slot spent (grey,
//     not tappable, Long Rest text), cantrip Cast
//   - Warlock: Use on Hex spends a Pact slot
//   - 44px tap targets, no sideways scroll at 360px; screenshots at 390px and 360px
//   - saves compressed PNGs to docs/screenshots/issue-48/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-48/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData } = await import(`${root}src/character/rules.ts`);
const { druid5 } = await import(`${root}src/character/testCharacters.ts`);
const { featuresUpTo } = await import(`${root}src/data/rules.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const pin = await hashPin(PIN);
const d5 = druid5(data);
// + Detect Magic, to show that a ritual spell keeps its "no slot" note.
const druid = { ...d5, spells: { ...d5.spells, prepared: [...d5.spells.prepared, 'spell-detect-magic'] }, pin };
const warlock = {
  ...druid5(data),
  name: 'Vex Ashgrave',
  id: 'warlock5',
  nameKey: 'vex ashgrave',
  classId: 'warlock',
  subclassId: null,
  features: featuresUpTo(data.rules, 'warlock', 5),
  spells: { cantrips: ['spell-eldritch-blast'], prepared: ['spell-hex', 'spell-hellish-rebuke'], extra: [] },
  resources: {},
  pin,
};

const server = await preview({ preview: { port: 4182, strictPort: true } });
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

/** Screenshot with `locator` near the top of the screen, at 390px and at 360px. */
async function shot(page, locator, file, above = 70) {
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 780 });
    await page.waitForTimeout(100);
    await locator.scrollIntoViewIfNeeded();
    const y = await locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    await page.evaluate((top) => window.scrollTo(0, top), y - above);
    await page.waitForTimeout(150);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    check(w <= width, `${file}: no sideways scroll at ${width}px (scrollWidth ${w})`);
    await save(page, `${file}-${width}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

async function sizes(locator, label) {
  const s = await locator.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [Math.round(r.width), Math.round(r.height)]));
  check(s.length > 0 && s.every(([w, h]) => w >= 44 && h >= 44), `${label}: tap targets at least 44×44px (${JSON.stringify(s)})`);
}

async function openCharacter(page, name) {
  await page.goto(`${base}#/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.getByRole('link', { name: new RegExp(name) }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  await page.locator('#char-tab-spells').click();
}

const card = (page, name) => page.locator('article', { has: page.getByRole('heading', { name, exact: true }) });
const toastText = async (page) => (await page.locator('.use-toast-msg').textContent()).trim();

try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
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
    [druid, warlock],
  );
  await page.reload();

  // ---------- Druid ----------
  await openCharacter(page, 'Mira Thornbloom');
  const css = await page.evaluate(() => getComputedStyle(document.querySelector('.card-use-main')).backgroundColor);
  check(css !== 'rgba(0, 0, 0, 0)', `stylesheet applied (Use background ${css})`);
  const ent = card(page, 'Entangle');
  const use = ent.getByRole('button', { name: /^Use Entangle/ });
  const more = ent.getByRole('button', { name: 'Cast Entangle at a higher level' });
  check((await use.textContent()) === 'Use (Lv 1 · 4 left)', 'Entangle: "Use (Lv 1 · 4 left)"');
  await sizes(ent.locator('.card-use .res-btn'), 'Use + Higher');
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const [a, b] = await Promise.all([use.boundingBox(), more.boundingBox()]);
    check(Math.abs(a.y - b.y) < 2, `${width}px: Use and Higher sit on one row`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, ent, 'use-and-higher');

  await more.click();
  check((await more.getAttribute('aria-expanded')) === 'true', 'Higher opens the upcast row');
  const levels = await ent.locator('.card-use-levels .res-btn').allTextContents();
  check(JSON.stringify(levels) === JSON.stringify(['Lv 1 (4)', 'Lv 2 (3)', 'Lv 3 (2)']), `upcast row lists the free levels (${levels.join(', ')})`);
  await sizes(ent.locator('.card-use-levels .res-btn'), 'upcast level buttons');
  await shot(page, ent.locator('.card-use'), 'upcast-open', 420);

  await ent.getByRole('button', { name: /^Cast Entangle with a level 2 slot/ }).click();
  check((await toastText(page)) === 'Cast Entangle · level 2 slot · 2 left', `upcast spends level 2 ("${await toastText(page)}")`);
  await use.click();
  check((await toastText(page)) === 'Cast Entangle · level 1 slot · 3 left', `Use spends level 1 ("${await toastText(page)}")`);
  await sizes(page.locator('.use-toast-btn'), 'toast Undo / close');
  await shot(page, ent.locator('.card-use'), 'toast-undo', 420);
  await page.locator('.use-toast').getByRole('button', { name: 'Undo' }).click();
  check((await use.textContent()) === 'Use (Lv 1 · 4 left)', 'Undo gives back the level 1 slot');
  const slots = page.getByRole('region', { name: 'Spell slots' });
  check((await slots.getByRole('button', { name: /^Use a level 2 slot/ }).getAttribute('aria-label')).includes('2 of 3 left'), 'Undo leaves the earlier level 2 cast spent');

  // Cantrip
  const dc = card(page, 'Druidcraft');
  await dc.getByRole('button', { name: /^Cast Druidcraft/ }).click();
  check((await toastText(page)) === 'Cast Druidcraft · cantrip, no slot used', 'cantrip Cast: short toast, nothing counted');
  check((await slots.getByRole('button', { name: /^Use a level 1 slot/ }).getAttribute('aria-label')).includes('4 of 4 left'), 'cantrip Cast changes no counters');
  await sizes(dc.locator('.card-use .res-btn'), 'Cast');
  await shot(page, dc, 'cantrip-cast');

  // Level 1 used up, higher slots free → Use takes level 2 and Higher stays (PR 54 review)
  const spend = async (lvl, n) => {
    for (let i = 0; i < n; i++) await slots.getByRole('button', { name: new RegExp(`^Use a level ${lvl} slot`) }).click();
  };
  await spend(1, 4);
  await page.locator('.use-toast-close').click();
  check((await use.textContent()) === 'Use (Lv 2 · 2 left)', `level 1 used up: Use takes level 2 ("${await use.textContent()}")`);
  check(await more.isVisible(), 'level 1 used up: Higher stays available');
  await more.click();
  const up = await ent.locator('.card-use-levels .res-btn').allTextContents();
  check(JSON.stringify(up) === JSON.stringify(['Lv 2 (2)', 'Lv 3 (2)']), `level 1 used up: upcast row lists Lv 2 and Lv 3 (${up.join(', ')})`);
  check((await ent.getByText(/No slots left/).count()) === 0, 'level 1 used up: no "No slots left" text');
  await shot(page, ent, 'no-lv1-higher-open');
  await more.click();
  // Only level 3 left: Higher still offers it.
  await spend(2, 2);
  await page.locator('.use-toast-close').click();
  check(await more.isVisible(), 'only level 3 left: Higher still shows');

  // Every slot spent → grey
  await spend(3, 2);
  await page.locator('.use-toast-close').click();
  check(!(await more.isVisible()), 'no free slot at any level: Higher is gone');
  check(await use.isDisabled(), 'no free slot: Use is disabled (not tappable)');
  const bg = await use.evaluate((el) => getComputedStyle(el).backgroundColor);
  check(bg === 'rgb(217, 212, 203)', `no free slot: Use is grey (${bg})`);
  check(await ent.getByText('No slots left: they come back on a Long Rest').isVisible(), 'card shows the Long Rest message');
  await shot(page, ent, 'no-slots-grey');
  // A ritual spell keeps its note.
  const dm = card(page, 'Detect Magic');
  check(await dm.getByText('or as a Ritual (+10 minutes): no slot').isVisible(), 'ritual note stays (also with no slots)');
  await shot(page, dm, 'ritual-no-slots');

  // ---------- Warlock ----------
  await openCharacter(page, 'Vex Ashgrave');
  const hex = card(page, 'Hex');
  const hexUse = hex.getByRole('button', { name: /^Use Hex/ });
  check((await hexUse.textContent()) === 'Use (Pact · 2 left)', `Warlock Hex: "${await hexUse.textContent()}"`);
  check((await hex.getByRole('button', { name: /higher level/ }).count()) === 0, 'Warlock: no Higher control (Pact slots are all one level)');
  await hexUse.click();
  check((await toastText(page)) === 'Cast Hex · Pact slot (level 3) · 1 left', `Warlock spends a Pact slot ("${await toastText(page)}")`);
  await shot(page, hex, 'warlock-pact');
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
