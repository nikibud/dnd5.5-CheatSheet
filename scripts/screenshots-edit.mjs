// Visual + behaviour check of Edit after creation (#76) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-edit.mjs
//   - the Edit button only appears once the PIN is entered
//   - Druid 5: swap Entangle for Plant Growth (a level 3 Druid spell)
//   - Druid 5 with Fey-Touched: swap it for Tough; Fey-Touched, Misty Step and Bless go, max HP +10
//   - Fighter 3: swap a mastered weapon; the mastery cards follow
//   - no sideways scroll at 360px
//   - saves compressed PNGs to docs/screenshots/issue-76/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-76/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData, buildRecord, emptyDraft, asiKey } = await import(`${root}src/character/rules.ts`);
const { druid5Draft } = await import(`${root}src/character/testCharacters.ts`);
const { setBaseMaxHp, readHealth } = await import(`${root}src/character/hp.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats', 'weapon-mastery'].map(async (f) => (await json(f)).cards)),
);
const now = new Date('2026-12-21T10:00:00.000Z');
const PIN = '2468';
const pin = await hashPin(PIN);

// Druid 5 with Fey-Touched (Wisdom, Bless) at level 4.
const ASI = asiKey('feature-druid-ability-score-improvement', 4);
const dd = druid5Draft('Mira Thornbloom');
dd.choices = {
  ...dd.choices,
  classOptions: { [ASI]: ['feat-fey-touched'] },
  featChoices: { [`feat-fey-touched@${ASI}`]: { ability: ['wis'], spell: ['spell-bless'] } },
};
const druid = { ...buildRecord(data, dd, { id: 'druid5', now }), pin, health: { ...setBaseMaxHp(readHealth({}), 38, 0), hp: 31 } };

const fDraft = {
  ...emptyDraft(),
  name: 'Bram Stone',
  classId: 'fighter',
  level: 3,
  subclassId: 'champion',
  speciesId: 'human',
  backgroundId: 'soldier',
  choices: {
    ...emptyDraft().choices,
    speciesFeats: { 'species-human-versatile': 'feat-alert' },
    abilityBoosts: { mode: 'two-one', bonuses: { str: 2, con: 1 } },
    classOptions: { 'feature-fighter-fighting-style': ['feat-defense'] },
    weaponMasteries: ['longsword', 'greatsword', 'handaxe'],
  },
};
const fighter = { ...buildRecord(data, fDraft, { id: 'fig3', now }), pin };

const server = await preview({ preview: { port: 4196, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath = process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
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
const hub = (page) => heading(page, 'What do you want to change?');
const changesText = async (page) => (await page.locator('.edit-changes').textContent()).replace(/\s+/g, ' ');
const open = async (page, name, shoot) => {
  await page.goto(`${base}#/`);
  await page.reload();
  await page.getByRole('link', { name }).click();
  const box = page.getByLabel(/^Enter .*PIN$/);
  await box.waitFor();
  check((await page.getByRole('button', { name: /Edit/ }).count()) === 0, 'no Edit button before the PIN');
  if (shoot) await save(page, 'locked');
  await box.fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
};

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
        req.onupgradeneeded = () => req.result.createObjectStore('characters', { keyPath: 'id' }).createIndex('nameKey', 'nameKey', { unique: true });
        req.onsuccess = () => {
          const tx = req.result.transaction('characters', 'readwrite');
          for (const r of list) tx.objectStore('characters').put(r);
          tx.oncomplete = () => (req.result.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    [druid, fighter],
  );

  // ---------- Locked, then unlocked ----------
  await open(page, /Mira Thornbloom/, true);
  const edit = page.getByRole('button', { name: /Edit/ });
  check(await edit.isVisible(), 'Edit button after the PIN');
  await page.locator('.char-tools').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -200));
  await save(page, 'unlocked-edit-button');

  // ---------- Spell swap ----------
  await edit.click();
  await hub(page);
  await save(page, 'edit-hub');
  await noSideScroll(page, 'edit hub');
  await page.getByRole('button', { name: 'Change Spells' }).click();
  await heading(page, 'Spells');
  await page.getByRole('checkbox', { name: /^Entangle/ }).uncheck();
  await page.getByRole('searchbox').fill('plant');
  const plant = page.getByRole('checkbox', { name: /^Plant Growth/ });
  await plant.check();
  check((await page.getByRole('checkbox', { name: /^Ice Storm/ }).count()) === 0, 'no level 4 spells for a Druid 5');
  await plant.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -250));
  await save(page, 'spell-swap');
  await noSideScroll(page, 'spells section');
  await page.getByRole('button', { name: 'Done' }).click();
  await hub(page);
  const sc = await changesText(page);
  check(sc.includes('New: Plant Growth') && sc.includes('Removed: Entangle'), `changes: ${sc}`);
  await page.locator('.edit-changes').scrollIntoViewIfNeeded();
  await save(page, 'spell-swap-changes');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('Changes saved.').waitFor();
  await page.locator('#char-tab-spells').click();
  check((await page.locator('#char-panel-spells').getByRole('heading', { name: 'Plant Growth' }).count()) === 1, 'Plant Growth on the Spells tab');
  check((await page.locator('#char-panel-spells').getByRole('heading', { name: 'Entangle' }).count()) === 0, 'Entangle gone from the Spells tab');
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(page, 'spell-swap-saved');

  // ---------- Feat swap ----------
  const hpText = async () => (await page.locator('.hp-panel').textContent()).replace(/\s+/g, ' ');
  check((await hpText()).includes('/ 38'), 'max HP 38 before');
  await page.getByRole('button', { name: /Edit/ }).click();
  await hub(page);
  await page.getByRole('button', { name: 'Change Feats' }).click();
  await heading(page, 'Feats');
  const group = page.getByRole('group', { name: /Ability Score Improvement \(level 4\)/ });
  await group.getByRole('checkbox', { name: /^Fey-Touched/ }).uncheck();
  check((await group.getByRole('checkbox', { name: /^Heavily Armored/ }).count()) === 0, 'Heavily Armored is hidden for a Druid (prerequisite)');
  const tough = group.getByRole('checkbox', { name: /^Tough/ });
  await tough.check();
  await tough.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -250));
  await save(page, 'feat-swap');
  await page.getByRole('button', { name: 'Done' }).click();
  await hub(page);
  const fc = await changesText(page);
  check(fc.includes('New: Tough') && fc.includes('Fey-Touched') && fc.includes('Misty Step') && fc.includes('Bless'), `changes: ${fc}`);
  await page.locator('.edit-changes').scrollIntoViewIfNeeded();
  await save(page, 'feat-swap-changes');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('Changes saved.').waitFor();
  check((await hpText()).includes('/ 48'), `max HP 48 with Tough (${(await hpText()).slice(0, 50)})`);
  await page.locator('#char-tab-spells').click();
  check((await page.locator('#char-panel-spells').getByRole('heading', { name: 'Misty Step' }).count()) === 0, 'Misty Step gone');
  await page.locator('#char-tab-features').click();
  check((await page.locator('#char-panel-features').getByRole('heading', { name: 'Tough' }).count()) === 1, 'Tough card on Features');
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(page, 'feat-swap-saved');

  // ---------- Weapon swap ----------
  await open(page, /Bram Stone/);
  await page.getByRole('button', { name: /Edit/ }).click();
  await hub(page);
  await page.getByRole('button', { name: 'Change Weapon Mastery' }).click();
  await heading(page, 'Weapon Mastery');
  await page.getByRole('checkbox', { name: /^Handaxe/ }).uncheck();
  await page.getByRole('checkbox', { name: /^Longbow/ }).check();
  const cards = page.locator('.card-list');
  check((await cards.textContent()).includes('Slow') && !(await cards.textContent()).includes('Vex'), 'mastery cards: Slow in, Vex out');
  await page.getByRole('heading', { name: /Your mastery cards/ }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -120));
  await save(page, 'weapon-swap');
  await noSideScroll(page, 'weapons section');
  await page.getByRole('button', { name: 'Done' }).click();
  await hub(page);
  const wc = await changesText(page);
  check(wc.includes('New: Slow') && wc.includes('Removed: Vex'), `changes: ${wc}`);
  await save(page, 'weapon-swap-changes');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('Changes saved.').waitFor();
  await page.locator('#char-tab-actions').click();
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nAll checks passed.');
