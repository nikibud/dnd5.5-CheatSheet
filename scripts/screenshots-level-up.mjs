// Visual + behaviour check of Level Up (#10) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-level-up.mjs
//   - stores a level 2 Druid (no subclass yet) and the level 5 Monk with 2 Focus Points spent
//   - Druid 2 → 3: subclass step, spells step (level 2 spells now, Call Lightning not yet),
//     review with new cards and numbers, the page after (level 3, Level 2 slots), Undo
//   - Druid 3 → 4: the Ability Score Improvement choice
//   - Monk 5 → 6: straight to the review; Focus Points 3 of 5 left → 4 of 6 left
//   - no sideways scroll at 360px on every step
//   - saves compressed PNGs to docs/screenshots/issue-10/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-10/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData, buildRecord, casting, emptyDraft, spellOptions } = await import(`${root}src/character/rules.ts`);
const { monk5 } = await import(`${root}src/character/testCharacters.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats'].map(async (f) => (await json(f)).cards)),
);

// A level 2 Wood Elf Druid (Magician), spells picked from the class list.
const druidDraft = {
  ...emptyDraft(),
  name: 'Mira Thornbloom',
  classId: 'druid',
  level: 2,
  speciesId: 'elf',
  backgroundId: 'sage',
  choices: {
    ...emptyDraft().choices,
    species: { 'species-elf-elven-lineage': 'Wood Elf' },
    abilityBoosts: { mode: 'two-one', bonuses: { wis: 2, con: 1 } },
    classOrders: { 'feature-druid-primal-order': 'Magician' },
  },
};
const cast = casting(data.rules, 'druid', 2, druidDraft.choices);
druidDraft.spells = {
  cantrips: ['spell-druidcraft', 'spell-guidance', 'spell-produce-flame'].slice(0, cast.cantrips),
  prepared: ['spell-cure-wounds', 'spell-entangle', 'spell-healing-word', 'spell-thunderwave', 'spell-faerie-fire'].slice(0, cast.prepared),
  extra: [{ source: 'feat-magic-initiate', list: 'wizard', cantrips: ['spell-fire-bolt', 'spell-mage-hand'], spells: ['spell-shield'] }],
};
const known = new Set(spellOptions(data.spells, 'druid', 1, false).spells.map((s) => s.id));
if (!druidDraft.spells.prepared.every((id) => known.has(id))) throw new Error('test druid has a spell that is not on the list');

const PIN = '2468';
const pin = await hashPin(PIN);
const druid = { ...buildRecord(data, druidDraft, { id: 'druid2', now: new Date('2026-12-19T10:00:00.000Z') }), pin };
const monk = { ...monk5(data), pin, resources: { 'feature-monk-monks-focus': { spent: 2 } } };

const server = await preview({ preview: { port: 4186, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ executablePath });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

async function save(page, file, fullPage = false) {
  const buf = await page.screenshot({ animations: 'disabled', fullPage });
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

const heading = (page, name) => page.getByRole('heading', { level: 2, name }).waitFor();
const top = (page) => page.evaluate(() => window.scrollTo(0, 0));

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
    [druid, monk],
  );
  await page.reload();

  // The stylesheet is applied (a broken one once passed every test).
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check(bg !== 'rgba(0, 0, 0, 0)' && bg !== 'rgb(255, 255, 255)', `app stylesheet applied (body background ${bg})`);

  // ---------- Druid 2 → 3 ----------
  await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  const lvlBtn = page.getByRole('button', { name: /Level Up to 3/ });
  check(await lvlBtn.isVisible(), 'Level Up button on the character page');
  const btnBox = await lvlBtn.boundingBox();
  check(btnBox.height >= 48, `Level Up button is a big touch target (${Math.round(btnBox.height)}px)`);
  await save(page, 'druid2-page-before');
  await noSideScroll(page, 'page with Level Up button');

  await lvlBtn.click();
  await heading(page, 'Pick your subclass');
  check(await page.getByText('Step 1 of 3').isVisible(), 'Druid 2 → 3 has 3 steps (subclass, spells, review)');
  await page.getByRole('button', { name: 'Next' }).click();
  check((await page.getByRole('alert').textContent()).includes('Pick a Druid subclass.'), 'subclass is required');
  await page.getByRole('radio', { name: /Circle of the Land/ }).check();
  await top(page);
  await save(page, 'step1-subclass');
  await noSideScroll(page, 'subclass step');
  await page.getByRole('button', { name: 'Next' }).click();

  await heading(page, 'Spells');
  check(await page.getByText(/1 more prepared spell, level 2 spells/).isVisible(), 'spells step says what is new');
  check((await page.getByRole('checkbox', { name: /^Moonbeam/ }).count()) === 1, 'level 2 spells on offer at Druid 3');
  check((await page.getByRole('checkbox', { name: /^Call Lightning/ }).count()) === 0, 'level 3 spells not on offer yet');
  await page.getByRole('checkbox', { name: /^Moonbeam/ }).check();
  await top(page);
  await save(page, 'step2-spells');
  await noSideScroll(page, 'spells step');
  await page.getByRole('button', { name: 'Next' }).click();

  await heading(page, 'Check and level up');
  const nums = await page.locator('.level-up-numbers').textContent();
  check(nums.includes('Level 2 slots') && nums.includes('Prepared spells'), `review shows new numbers (${nums.replace(/\s+/g, ' ').slice(0, 120)}…)`);
  check(await page.getByRole('heading', { name: 'Moonbeam' }).isVisible(), 'review shows the new spell card');
  check((await page.getByRole('heading', { name: /Circle of the Land Spells/ }).count()) === 1, 'review shows the new subclass cards');
  await top(page);
  await save(page, 'step3-review');
  await noSideScroll(page, 'review step');
  await page.getByRole('button', { name: 'Level up to 3' }).click();

  await page.getByText('Level 3 reached.').waitFor();
  check((await page.locator('.char-class').textContent()) === 'Level 3 Druid · Circle of the Land', 'page header shows level 3 and the subclass');
  await top(page);
  await save(page, 'druid3-page-after');
  await noSideScroll(page, 'page after Level Up');
  await page.locator('#char-tab-spells').click();
  const slotRows = await page.locator('#char-panel-spells .slot-row').allTextContents();
  check(slotRows.length === 2, `Druid 3 shows level 1 and level 2 slots (${slotRows.join(' | ')})`);
  await page.locator('#char-panel-spells').scrollIntoViewIfNeeded();
  await save(page, 'druid3-spells-after');

  // Reload: saved.
  await page.reload();
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check((await page.locator('.char-class').textContent()).startsWith('Level 3'), 'level 3 kept after a reload');

  // ---------- Druid 3 → 4: Ability Score Improvement ----------
  await page.getByRole('button', { name: /Level Up to 4/ }).click();
  await heading(page, 'New choices');
  check(await page.getByRole('group', { name: /Ability Score Improvement \(level 4\)/ }).isVisible(), 'level 4 asks for the ASI or a feat');
  await page.getByRole('checkbox', { name: /^Ability Score Improvement/ }).check();
  await top(page);
  await save(page, 'step-asi');
  await noSideScroll(page, 'ASI step');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check((await page.locator('.char-class').textContent()).startsWith('Level 3'), 'Cancel leaves the character at level 3');

  // ---------- Undo ----------
  await top(page);
  await page.getByRole('button', { name: 'Undo last level up' }).click();
  await save(page, 'undo-confirm');
  await page.getByRole('button', { name: 'Back to level 2' }).click();
  await page.locator('.char-class', { hasText: 'Level 2 Druid' }).waitFor();
  check(true, 'Undo last level up goes back to level 2');

  // ---------- Monk 5 → 6 ----------
  await page.goto(`${base}#/`);
  await page.getByRole('link', { name: /Kestrel/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  check((await page.getByLabel(/Focus Points: 3 of 5 left/).count()) > 0, 'Monk 5: Focus Points 3 of 5 left');
  await page.getByRole('button', { name: /Level Up to 6/ }).click();
  await heading(page, 'Check and level up');
  check(await page.getByText('Step 1 of 1').isVisible(), 'Monk 5 → 6 goes straight to the review');
  await top(page);
  await save(page, 'monk-review');
  await noSideScroll(page, 'Monk review');
  await page.getByRole('button', { name: 'Level up to 6' }).click();
  await page.getByText('Level 6 reached.').waitFor();
  check((await page.getByLabel(/Focus Points: 4 of 6 left/).count()) > 0, 'Monk 6: Focus Points 4 of 6 left (spent stays)');
  await top(page);
  await save(page, 'monk6-page-after');
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
