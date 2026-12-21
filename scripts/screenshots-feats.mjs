// Visual + behaviour check of the PHB 2024 feats (#61) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-feats.mjs
//   - Wizard 3 → 4: the feat picker hides feats the Wizard can't take (Heavily Armored…) and
//     shows them greyed on request; Fey-Touched asks for an ability and a spell; the review
//     shows Misty Step + the picked spell and "Your choice" on the feat card
//   - Human Fighter 3 with Tough (Versatile): the max HP form adds +6; Level Up to 4 adds 2 more
//   - no sideways scroll at 360px
//   - saves compressed PNGs to docs/screenshots/issue-61/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-61/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData, buildRecord, casting, emptyDraft, spellOptions } = await import(`${root}src/character/rules.ts`);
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

// A level 3 Evoker.
const wizDraft = {
  ...emptyDraft(),
  name: 'Ilsa Quill',
  classId: 'wizard',
  level: 3,
  subclassId: 'evoker',
  speciesId: 'elf',
  backgroundId: 'sage',
  choices: { ...emptyDraft().choices, species: { 'species-elf-elven-lineage': 'High Elf' }, abilityBoosts: { mode: 'two-one', bonuses: { int: 2, con: 1 } } },
};
const wc = casting(data.rules, 'wizard', 3, wizDraft.choices);
const wo = spellOptions(data.spells, 'wizard', wc.maxSpellLevel, false);
wizDraft.spells = {
  cantrips: wo.cantrips.slice(0, wc.cantrips).map((s) => s.id),
  prepared: wo.spells.slice(0, wc.prepared).map((s) => s.id),
  extra: [{ source: 'feat-magic-initiate', list: 'wizard', cantrips: ['spell-fire-bolt', 'spell-light'], spells: ['spell-shield'] }],
};
const wizard = { ...buildRecord(data, wizDraft, { id: 'wiz3', now }), pin, health: setBaseMaxHp(readHealth({}), 17, 0) };

// A level 3 Human Champion with Tough from Versatile.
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
    speciesFeats: { 'species-human-versatile': 'feat-tough' },
    abilityBoosts: { mode: 'two-one', bonuses: { str: 2, con: 1 } },
    classOptions: { 'feature-fighter-fighting-style': ['feat-defense'] },
    weaponMasteries: ['longsword', 'greatsword', 'longbow'],
  },
};
const fighter = { ...buildRecord(data, fDraft, { id: 'fig3', now }), pin, health: setBaseMaxHp(readHealth({}), 28, 6) };

const server = await preview({ preview: { port: 4191, strictPort: true } });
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
const open = async (page, name) => {
  await page.goto(`${base}#/`);
  await page.reload();
  await page.getByRole('link', { name }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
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
    [wizard, fighter],
  );

  // ---------- Wizard 3 → 4: the feat picker ----------
  await open(page, /Ilsa Quill/);
  await page.getByRole('button', { name: /Level Up to 4/ }).click();
  await heading(page, 'New choices');
  const group = page.getByRole('group', { name: /Ability Score Improvement \(level 4\)/ });
  check((await group.getByRole('checkbox', { name: /^War Caster/ }).count()) === 1, 'Wizard is offered War Caster');
  check((await group.getByRole('checkbox', { name: /^Heavily Armored/ }).count()) === 0, 'Heavily Armored is hidden for a Wizard');
  check((await group.getByRole('checkbox', { name: /^Blind Fighting/ }).count()) === 0, 'no Fighting Style feats for a Wizard');
  const more = page.getByRole('button', { name: /more feats? you can’t take yet/ });
  check(await more.isVisible(), `"${await more.textContent()}" button`);
  await group.getByRole('checkbox', { name: /^Defensive Duelist/ }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -120));
  await save(page, 'picker-hidden');
  await more.click();
  const heavy = group.getByRole('checkbox', { name: /^Heavily Armored/ });
  check(await heavy.isDisabled(), 'shown greyed after “Show more”');
  await heavy.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -200));
  await save(page, 'picker-greyed');
  await noSideScroll(page, 'feat picker');
  await page.getByRole('button', { name: /Hide the feats/ }).click();

  await group.getByRole('checkbox', { name: /^Fey-Touched/ }).check();
  const spellGroup = page.getByRole('group', { name: /Level 1 Divination or Enchantment spell/ });
  await page.getByRole('button', { name: 'Next' }).click();
  check((await page.getByRole('alert').textContent()).includes('Fey-Touched: pick one'), 'Fey-Touched choices are required');
  await page.getByRole('group', { name: /Ability to increase/ }).getByRole('radio', { name: 'Intelligence' }).check();
  await spellGroup.getByRole('radio', { name: /^Bless/ }).check();
  await page.getByText('Fey-Touched: your choices').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -60));
  await save(page, 'feat-choice');
  await noSideScroll(page, 'feat choices');
  await page.getByRole('button', { name: 'Next' }).click();
  await heading(page, 'Spells');
  // The extra prepared spell level 4 gives.
  await page.getByRole('checkbox', { name: /^Web/ }).first().check();
  await page.getByRole('checkbox', { name: /^True Strike/ }).first().check();
  await page.getByRole('button', { name: 'Next' }).click();
  if (await page.getByRole('alert').isVisible().catch(() => false)) console.log('spells step:', await page.getByRole('alert').textContent());
  await heading(page, 'Check and level up');
  check(await page.getByRole('heading', { name: 'Misty Step' }).isVisible(), 'review shows Misty Step');
  check(await page.getByRole('heading', { name: 'Bless' }).isVisible(), 'review shows the picked spell');
  const fey = page.locator('article', { has: page.getByRole('heading', { name: 'Fey-Touched' }) });
  check((await fey.locator('.card-choice').textContent()).includes('Intelligence · Bless'), 'Fey-Touched card shows the choice');
  await fey.scrollIntoViewIfNeeded();
  await save(page, 'review-fey-touched');
  await page.getByRole('button', { name: 'Level up to 4' }).click();
  await page.getByText('Level 4 reached.').waitFor();
  await page.locator('#char-tab-features').click();
  const feyPage = page.locator('#char-panel-features article', { has: page.getByRole('heading', { name: 'Fey-Touched' }) });
  check((await feyPage.locator('.card-choice').textContent()).includes('Bless'), 'character page shows the choice on the card');
  await feyPage.scrollIntoViewIfNeeded();
  await save(page, 'page-feat-card');
  await page.locator('#char-tab-spells').click();
  check((await page.locator('#char-panel-spells').getByRole('heading', { name: 'Misty Step' }).count()) === 1, 'Misty Step is on the Spells tab');

  // ---------- Fighter with Tough ----------
  await open(page, /Bram Stone/);
  const hpText = async () => (await page.locator('.hp-panel').textContent()).replace(/\s+/g, ' ');
  check((await hpText()).includes('/ 34'), `Tough fighter shows max 34 (${(await hpText()).slice(0, 60)})`);
  await page.getByRole('button', { name: 'Change max HP' }).click();
  check((await page.locator('#hp-max-input').inputValue()) === '28', 'the form shows the max HP without Tough');
  await page.locator('#hp-max-input').fill('30');
  check((await page.locator('.hp-feat-total').textContent()).includes('30 + 6 = 36'), 'the form shows the sum with Tough');
  await page.locator('.hp-panel').scrollIntoViewIfNeeded();
  await save(page, 'tough-maxhp-form');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: /Level Up to 4/ }).click();
  await heading(page, 'New choices');
  await page.getByRole('group', { name: /Ability Score Improvement \(level 4\)/ }).getByRole('checkbox', { name: /^Ability Score Improvement/ }).check();
  check((await page.getByRole('checkbox', { name: /^Tough/ }).count()) === 0, 'Tough is hidden: it can’t be taken twice');
  await page.getByRole('button', { name: 'Next' }).click();
  await heading(page, /Weapon/);
  await page.getByRole('checkbox', { name: /^Dagger/ }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await heading(page, 'Check and level up');
  const nums = (await page.locator('.level-up-numbers').textContent()).replace(/\s+/g, ' ');
  check(nums.includes('Max HP from feats') && nums.includes('+6 → +8'), `review: Max HP from feats +6 → +8 (${nums.slice(0, 80)})`);
  await page.locator('.level-up-numbers').scrollIntoViewIfNeeded();
  await save(page, 'tough-level-up-review');
  await page.getByRole('button', { name: 'Level up to 4' }).click();
  await page.getByText('Level 4 reached.').waitFor();
  check((await hpText()).includes('36') && (await hpText()).includes('/ 36'), `after Level Up: 36/36 (${(await hpText()).slice(0, 60)})`);
  await page.locator('.hp-panel').scrollIntoViewIfNeeded();
  await save(page, 'tough-after-level-up');
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nAll checks passed.');
