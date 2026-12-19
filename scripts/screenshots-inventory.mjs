// Visual + behaviour check of the Inventory tab (#11) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-inventory.mjs
//   - stores the level 5 Druid (src/character/testCharacters.ts) with an empty inventory,
//     unlocks it with its PIN and opens the Inventory tab at 390px
//   - adds items through the form, uses −/+, Equipped, Edit and Delete (with its confirm step)
//   - checks: "No items yet", tab count, touch targets ≥44px, the list survives a reload,
//     no sideways scroll at 360px
//   - saves compressed PNGs to docs/screenshots/issue-11/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-11/`;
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
const record = { ...druid5(data), pin: await hashPin(PIN), inventory: [] };

const server = await preview({ preview: { port: 4191, strictPort: false } });
const base = server.resolvedUrls.local[0];
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ executablePath });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

// The Uses & rests panel (#9) sits above the tabs: start the shot at the Inventory tab itself.
const toPanels = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('.char-panels');
    window.scrollTo(0, el ? el.getBoundingClientRect().top + window.scrollY - 16 : 0);
  });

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

const panel = (page) => page.locator('#char-panel-inventory');
const tabText = (page) => page.locator('#char-tab-inventory').textContent();

async function addItem(page, { name, qty, notes, equipped }) {
  await panel(page).getByRole('button', { name: /Add item/ }).click();
  const form = page.getByRole('form', { name: 'New item' });
  await form.getByLabel('Name').fill(name);
  if (qty !== undefined) await form.getByLabel('Quantity').fill(String(qty));
  if (notes) await form.getByLabel(/Notes/).fill(notes);
  if (equipped) await form.getByLabel(/Equipped/).check();
  return form;
}

async function unlock(page) {
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  await page.locator('#char-tab-inventory').click();
  await panel(page).waitFor({ state: 'visible' });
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
  await unlock(page);

  // Empty.
  check(await panel(page).getByText('No items yet').isVisible(), 'empty state says "No items yet"');
  check((await tabText(page)) === '0Inventory', `tab shows 0 items (${await tabText(page)})`);
  await toPanels(page);
  await noSideScroll(page, 'empty');
  await save(page, 'inventory-empty');

  // Add items through the form.
  const form = await addItem(page, { name: 'Quarterstaff', notes: 'Druidic Focus', equipped: true });
  await form.getByRole('button', { name: 'Add item' }).click();
  await (await addItem(page, { name: 'Leather Armor', equipped: true })).getByRole('button', { name: 'Add item' }).click();
  await (await addItem(page, { name: 'Potion of Healing', qty: 2, notes: 'Bonus Action to drink: regain 2d4 + 2 HP' })).getByRole('button', { name: 'Add item' }).click();
  await (await addItem(page, { name: 'Herbalism Kit' })).getByRole('button', { name: 'Add item' }).click();
  await (await addItem(page, { name: 'Gold pieces', qty: 9 })).getByRole('button', { name: 'Add item' }).click();
  await (await addItem(page, { name: 'Rations (1 day)', qty: 1 })).getByRole('button', { name: 'Add item' }).click();
  check((await panel(page).getByRole('article').count()) === 6, '6 items added');
  check((await tabText(page)) === '6Inventory', `tab count follows the list (${await tabText(page)})`);

  // −/+ and Equipped.
  await page.getByRole('button', { name: 'One more Potion of Healing' }).click();
  check((await panel(page).getByRole('article', { name: 'Potion of Healing' }).locator('.inv-qty-value').textContent()).endsWith('3'), '+ raises the quantity');
  await page.getByRole('button', { name: 'One less Rations (1 day)' }).click();
  const rations = panel(page).getByRole('article', { name: 'Rations (1 day)' });
  check((await rations.getAttribute('class')).includes('is-empty'), 'an item at 0 stays on the list, greyed');
  check(await page.getByRole('button', { name: 'One less Rations (1 day)' }).isDisabled(), '− is disabled at 0');
  await page.getByRole('button', { name: /Equipped: Herbalism Kit/ }).click();
  check((await page.getByRole('button', { name: /Equipped: Herbalism Kit/ }).getAttribute('aria-pressed')) === 'true', 'Equipped toggles');
  await page.getByRole('button', { name: /Equipped: Herbalism Kit/ }).click();

  const sizes = await panel(page)
    .locator('.inv-qty-btn, .inv-equip, .inv-actions .btn, .inv-add')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [Math.round(r.width), Math.round(r.height)]));
  check(sizes.every(([w, h]) => w >= 44 && h >= 44), `every inventory button is at least 44×44px (${sizes.length} buttons)`);

  await toPanels(page);
  await noSideScroll(page, 'filled');
  await save(page, 'inventory-filled');

  // Survives a reload (and re-entering the PIN).
  await page.reload();
  const pinBox = page.getByLabel(/^Enter .*PIN$/);
  if (await pinBox.isVisible().catch(() => false)) await unlock(page);
  else {
    await page.locator('#char-tab-inventory').click();
    await panel(page).waitFor({ state: 'visible' });
  }
  check((await panel(page).getByRole('article').count()) === 6, 'the inventory is still there after a reload');
  check((await panel(page).getByRole('article', { name: 'Potion of Healing' }).locator('.inv-qty-value').textContent()).endsWith('3'), 'quantity saved');

  // Edit.
  await page.getByRole('button', { name: 'Edit Potion of Healing' }).click();
  const edit = page.getByRole('form', { name: 'Edit Potion of Healing' });
  await edit.getByLabel('Name').fill('Potion of Greater Healing');
  await edit.getByLabel(/Notes/).fill('Bonus Action to drink: regain 4d4 + 4 HP\nBought in Neverwinter');
  await edit.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 16));
  await noSideScroll(page, 'edit');
  await save(page, 'inventory-edit');
  await edit.getByRole('button', { name: 'Save' }).click();
  check(await panel(page).getByRole('article', { name: 'Potion of Greater Healing' }).isVisible(), 'edit saved');

  // Delete with confirm.
  await page.getByRole('button', { name: 'Delete Herbalism Kit' }).click();
  const confirm = page.getByRole('group', { name: 'Delete Herbalism Kit?' });
  check(await confirm.isVisible(), 'delete asks first');
  await confirm.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 120));
  await noSideScroll(page, 'delete confirm');
  await save(page, 'inventory-delete-confirm');
  await confirm.getByRole('button', { name: 'Delete' }).click();
  check((await panel(page).getByRole('article', { name: 'Herbalism Kit' }).count()) === 0, 'item deleted');
  check((await tabText(page)) === '5Inventory', `tab count after delete (${await tabText(page)})`);

  // Validation: empty name.
  await panel(page).getByRole('button', { name: /Add item/ }).click();
  await page.getByRole('form', { name: 'New item' }).getByRole('button', { name: 'Add item' }).click();
  check(await page.getByText('Type a name for the item.').isVisible(), 'empty name is refused with a message');
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
