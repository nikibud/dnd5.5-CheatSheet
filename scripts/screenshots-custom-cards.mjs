// Visual + behaviour check of custom cards (#12) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-custom-cards.mjs
//   - stores a level 5 Monk (src/character/testCharacters.ts) on the phone and opens it with its PIN
//   - adds a custom Bonus Action card through the form, checks the live preview, the card in the
//     Bonus Actions tab with its Custom tag, Edit (moves it to Reactions) and Delete (with confirm),
//     plus a custom spell landing in Spells; no sideways scroll at 360px
//   - saves compressed PNGs to docs/screenshots/issue-12/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-12/`;
await mkdir(outDir, { recursive: true });

// Build the two characters with the app's own code (Node strips the TypeScript types).
const { makeRulesData } = await import(`${root}src/character/rules.ts`);
const { monk5 } = await import(`${root}src/character/testCharacters.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const pin = await hashPin(PIN);
const records = [{ ...monk5(data), pin }];

const server = await preview({ preview: { port: 4182, strictPort: true } });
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

async function shot(page, file, locator) {
  if (locator) await locator.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await noSideScroll(page, file);
  if (locator) await locator.scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  await save(page, file);
}

async function scrollTo(page, locator, offset = 70) {
  await page.evaluate(
    ([sel, off]) => {
      const el = document.querySelector(sel);
      window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - off);
    },
    [locator, offset],
  );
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

  await page.getByRole('link', { name: /Kestrel/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  const add = page.getByRole('button', { name: /Add custom card/ });
  check(await add.isVisible(), 'Add custom card button on the character page');
  const addBox = await add.boundingBox();
  check(addBox && addBox.height >= 44, `Add button is a big touch target (${addBox?.height}px)`);

  // ---------- The form ----------
  await add.click();
  await page.getByRole('heading', { name: 'New custom card' }).waitFor();
  check(
    (await page.locator('.custom-editor textarea').first().evaluate((e) => getComputedStyle(e).borderTopWidth)) === '2px',
    'form stylesheet loaded (textarea has its gold border)',
  );
  await page.getByRole('button', { name: 'Add card' }).click();
  check(await page.getByText('Give the card a name.').isVisible(), 'empty form: names the missing field');
  await page.getByLabel('Name', { exact: true }).fill('Moonlit Stride');
  await page.getByLabel('Type').selectOption('bonus-action');
  await page.getByLabel('What is it?').selectOption('subclass-feature');
  await page.getByLabel(/^Range/).fill('30 feet');
  await page.getByLabel(/^Uses/).fill('3');
  await page.getByLabel('Comes back after').selectOption('long-rest');
  await page.getByLabel('Summary').fill('Step through moonlight: teleport to a spot you can see in dim light or darkness.');
  await page.getByLabel(/^Full rules text/).fill(
    '**Moonlit Stride.** As a Bonus Action, teleport up to 30 feet to an unoccupied space you can see that is in dim light or darkness.\n\n- You have Advantage on your next attack roll this turn.',
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'custom-card-form');

  const preview = page.getByRole('region', { name: 'Preview' });
  check((await preview.locator('.card-tag').textContent()) === 'Custom', 'preview card shows the Custom tag');
  check((await preview.textContent()).includes('3 times per Long Rest'), 'preview shows the uses');
  await scrollTo(page, '.custom-preview');
  await shot(page, 'custom-card-preview');
  await preview.getByRole('button', { name: 'Moonlit Stride' }).click();
  check((await preview.locator('.card').getAttribute('data-face')) === 'back', 'preview card flips to the full text');
  check((await preview.locator('strong').first().textContent()) === 'Moonlit Stride.', 'full text Markdown (bold) renders');

  // ---------- On the page ----------
  await page.getByRole('button', { name: 'Add card' }).click();
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check((await tab(page, 'bonus').getAttribute('aria-selected')) === 'true', 'after saving, the Bonus Actions tab is shown');
  const onPage = page.locator('#char-panel-bonus .custom-card', { hasText: 'Moonlit Stride' });
  check((await onPage.locator('.card-tag').textContent()) === 'Custom', 'card on the page has the Custom tag');
  check(await onPage.getByRole('button', { name: 'Edit Moonlit Stride' }).isVisible(), 'Edit button under the custom card');
  check((await page.locator('#char-panel-bonus .custom-card').count()) === 1, 'only the custom card has Edit/Delete');
  await page.waitForTimeout(200);
  await scrollTo(page, '#char-panel-bonus .custom-card', 90);
  await noSideScroll(page, 'custom-card-on-page');
  await scrollTo(page, '#char-panel-bonus .custom-card', 90);
  await save(page, 'custom-card-on-page');

  // ---------- Edit ----------
  await onPage.getByRole('button', { name: 'Edit Moonlit Stride' }).click();
  await page.getByRole('heading', { name: 'Edit custom card' }).waitFor();
  check((await page.getByLabel('Name', { exact: true }).inputValue()) === 'Moonlit Stride', 'edit form is filled in');
  await page.getByLabel('Type').selectOption('reaction');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'custom-card-edit');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check((await tab(page, 'reactions').getAttribute('aria-selected')) === 'true', 'changed to a Reaction: shown in Reactions');
  const moved = page.locator('#char-panel-reactions .custom-card', { hasText: 'Moonlit Stride' });
  check((await moved.count()) === 1, 'card moved to the Reactions tab');
  check((await page.locator('#char-panel-bonus .custom-card').count()) === 0, 'and left Bonus Actions');

  // ---------- Delete ----------
  await moved.getByRole('button', { name: 'Delete Moonlit Stride' }).click();
  const confirm = moved.getByRole('alertdialog');
  check(await confirm.isVisible(), 'Delete asks first');
  await scrollTo(page, '#char-panel-reactions .custom-card', 90);
  await noSideScroll(page, 'custom-card-delete-confirm');
  await scrollTo(page, '#char-panel-reactions .custom-card', 90);
  await save(page, 'custom-card-delete-confirm');
  await confirm.getByRole('button', { name: 'Yes, delete' }).click();
  await page.waitForTimeout(200);
  check((await page.locator('.custom-card').count()) === 0, 'card deleted');

  // ---------- A custom spell on a Monk brings up Spells ----------
  check((await tab(page, 'spells').count()) === 0, 'Monk has no Spells tab before');
  await page.getByRole('button', { name: /Add custom card/ }).click();
  await page.getByLabel('Name', { exact: true }).fill('Frost Fingers');
  await page.getByLabel('Type').selectOption('spell');
  await page.getByLabel('Level').selectOption('2');
  await page.getByLabel('School').selectOption('evocation');
  await page.getByLabel(/^Range/).fill('Self (15-foot cone)');
  await page.getByLabel(/^Duration/).fill('Instantaneous');
  await page.getByLabel('Summary').fill('A cone of biting frost hits the creatures in front of you.');
  await noSideScroll(page, 'spell form');
  await page.getByRole('button', { name: 'Add card' }).click();
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check((await tab(page, 'spells').getAttribute('aria-selected')) === 'true', 'custom spell: Spells tab shown');
  check((await page.locator('#char-panel-spells .spell-group', { hasText: 'Frost Fingers' }).locator('h3').textContent()).startsWith('Level 2'), 'custom spell sits under Level 2');
  check((await page.locator('#char-panel-spells .custom-card [data-art]').getAttribute('data-art')) === 'evocation', 'spell art from its school');

  // Survives a reload (saved in IndexedDB).
  await page.reload();
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor({ timeout: 5000 }).catch(() => {});
  if (await page.getByLabel(/^Enter .*PIN$/).count()) await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check((await page.locator('.custom-card', { hasText: 'Frost Fingers' }).count()) === 1, 'custom card still there after a reload');
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
