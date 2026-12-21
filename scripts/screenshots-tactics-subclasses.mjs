// Visual check of the Tactics tab for the PHB 2024 Druid, Fighter and Monk subclasses (#73) in
// real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-tactics-subclasses.mjs
//   - stores one sample character of each new subclass (src/tactics/testSubclasses.ts) at level 6,
//     plus the Warrior of Shadow at levels 3 and 11, opens each with its PIN
//   - checks: four groups, subclass tips in every group, every tip collapsed to its summary, a tap
//     opens the full text with card links, no sideways scroll at 390px, no console errors
//   - saves compressed PNGs of the whole Tactics panel to docs/screenshots/issue-73/ (collapsed for
//     each, plus the level 6 Warrior of Shadow with its first tip open)
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-73/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData } = await import(`${root}src/character/rules.ts`);
const { SUBCLASS_SAMPLES, subclassSample } = await import(`${root}src/tactics/testSubclasses.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const pin = await hashPin(PIN);
const WIDTH = 390;
const shadow = SUBCLASS_SAMPLES.find((s) => s.subclassId === 'warrior-of-shadow');
const records = [
  ...SUBCLASS_SAMPLES.map((s) => ({ ...subclassSample(data, s, 6), pin })),
  ...[3, 11].map((level) => ({ ...subclassSample(data, shadow, level, { name: `Umbra ${level}` }), pin })),
];

const server = await preview({ preview: { port: 4187, strictPort: true } });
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
  const buf = await page.locator('#char-panel-tactics').screenshot({ animations: 'disabled' });
  await sharp(buf).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}.png`);
}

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
  await toTop(page);
  await page.waitForTimeout(150);
}

try {
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: 844 },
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

  for (const record of records) {
    const label = `${record.name} (${record.classId} ${record.level}, ${record.subclassId})`;
    await openTactics(page, record);
    const titles = await page.locator('#char-panel-tactics .tactics-group-title').allTextContents();
    check(titles.join('|') === 'Opening move|Every turn|When things go wrong|Out of combat', `${label}: four groups`);
    const tips = await page.locator('#char-panel-tactics li.tactics-tip').count();
    const general = await page.locator('#char-panel-tactics .tactics-fallback').count();
    check(tips >= 8 && general === 0, `${label}: ${tips} tips, ${general} general ideas`);
    const open = await page.locator('#char-panel-tactics details[open]').count();
    check(open === 0, `${label}: all tips start collapsed`);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    check(w <= WIDTH, `${label}: no sideways scroll at ${WIDTH}px (scrollWidth ${w})`);
    const file = `${record.subclassId}-${record.level}`;
    await save(page, `${file}-collapsed`);

    const first = page.locator('#char-panel-tactics li.tactics-tip').first();
    await first.locator('summary').tap();
    await page.waitForTimeout(250);
    check(await first.locator('details').evaluate((d) => d.open), `${label}: tapping the first summary opens it`);
    const links = await first.locator('.tactics-card-link').count();
    check(links > 0, `${label}: the open tip shows ${links} card link(s)`);
    if (record.subclassId === 'warrior-of-shadow' && record.level === 6) {
      await page.waitForTimeout(100);
      await save(page, `${file}-first-open`);
    }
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
