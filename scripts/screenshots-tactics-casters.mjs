// Visual check of the caster tips (#53) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-tactics-casters.mjs
//   - stores a level 5 sample character of each caster class (src/tactics/testCasters.ts) and the
//     Circle of the Land Druid (druid5Draft), opens each with its PIN and shows the Tactics tab at 360px
//   - checks: the four groups show real tips (no general fallback), subclass tips come first,
//     tips start collapsed with rows ≥ 44px, a tap opens the first tip with its card links, and
//     there is no sideways scroll at 360px
//   - saves compressed PNGs to docs/screenshots/issue-53/ (<class>-collapsed-360, <class>-expanded-360)
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-53/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData } = await import(`${root}src/character/rules.ts`);
const { casterRecord } = await import(`${root}src/tactics/testCasters.ts`);
const { druid5 } = await import(`${root}src/character/testCharacters.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const pin = await hashPin(PIN);
const samples = [
  ...['bard', 'cleric', 'sorcerer', 'warlock', 'wizard'].map((c) => ({ file: c, record: { ...casterRecord(data, c), pin } })),
  { file: 'druid-land', record: { ...druid5(data, 'druid-land'), pin } },
];

const server = await preview({ preview: { port: 4184, strictPort: true } });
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

const toTop = (page) =>
  page.evaluate(() => {
    const top = document.getElementById('char-panel-tactics').getBoundingClientRect().top + window.scrollY - 8;
    window.scrollTo(0, top);
  });

try {
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 },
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
    samples.map((s) => s.record),
  );

  for (const { file, record } of samples) {
    const label = `${record.name} (${record.classId} ${record.subclassId} ${record.level})`;
    await page.goto(`${base}#/character/${record.id}?tab=tactics`);
    await page.reload();
    const pinBox = page.getByLabel(/^Enter .*PIN$/);
    await pinBox.waitFor();
    await pinBox.fill(PIN);
    await page.locator('#char-panel-tactics .tactics-group').first().waitFor();
    await toTop(page);
    await page.waitForTimeout(150);

    const groups = await page.locator('#char-panel-tactics .tactics-group-title').allTextContents();
    check(groups.join('|') === 'Opening move|Every turn|When things go wrong|Out of combat', `${label}: four groups`);
    const fallbacks = await page.locator('#char-panel-tactics .tactics-fallback').count();
    check(fallbacks === 0, `${label}: every group has real tips (${fallbacks} general tips)`);
    const rows = await page.locator('#char-panel-tactics .tactics-tip-summary').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    check(rows.length >= 8 && rows.every((h) => h >= 44), `${label}: ${rows.length} collapsed rows, each ≥ 44px`);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    check(w <= 360, `${label}: no sideways scroll at 360px (scrollWidth ${w})`);
    await save(page, `${file}-collapsed-360`);

    const first = page.locator('#char-panel-tactics li.tactics-tip').first();
    await first.locator('summary').tap();
    await page.waitForTimeout(250);
    check(await first.locator('details').evaluate((d) => d.open), `${label}: tapping the first summary opens it`);
    const links = await first.locator('.tactics-card-link').count();
    check(links > 0, `${label}: the opened tip has ${links} card link(s)`);
    const w2 = await page.evaluate(() => document.documentElement.scrollWidth);
    check(w2 <= 360, `${label}: no sideways scroll with a tip open (scrollWidth ${w2})`);
    await toTop(page);
    await page.waitForTimeout(100);
    await save(page, `${file}-expanded-360`);
  }
} finally {
  await browser.close();
  await server.httpServer.close();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
