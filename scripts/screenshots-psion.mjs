// Visual check of #69 (Psion class and Psykinetic subclass, October 2025 playtest) in real Chrome.
// Usage: npm run build && node scripts/screenshots-psion.mjs
//   - creation: the class picker with Psion and its "Playtest" tag
//   - seeds Barbengal (Githzerai Psion, Sage) at levels 4 and 6 (Psykinetic) and opens his page:
//     the Psionic Energy Dice pool, the Psykinetic feature cards and a playtest spell card
//   - Level Up 4 → 5: the Psionic Discipline picker asks for a third discipline
//   - saves compressed PNGs (390x844, deviceScaleFactor 2) to docs/screenshots/issue-69/
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-69/`;
await mkdir(outDir, { recursive: true });

const { makeRulesData, buildRecord, emptyDraft, spellOptions } = await import(`${root}src/character/rules.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats', 'weapon-mastery'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const pin = await hashPin(PIN);
const NOW = new Date('2026-12-21T10:00:00.000Z');
const D = 'feature-psion-psionic-discipline';

function barbengal(id, level, disciplines) {
  const base = emptyDraft();
  const o = spellOptions(data.spells, 'psion', level >= 5 ? 3 : level >= 3 ? 2 : 1, false);
  const want = ['spell-mage-armor', 'spell-command', 'spell-dissonant-whispers', 'spell-sleep', 'spell-detect-magic', 'spell-hold-person', 'spell-suggestion', 'spell-tashas-mind-whip', 'spell-hypnotic-pattern', 'spell-dispel-magic'];
  const prepared = [...want, ...o.spells.map((s) => s.id)].filter((x, i, a) => a.indexOf(x) === i && o.spells.some((s) => s.id === x));
  const d = {
    ...base,
    name: 'Barbengal',
    classId: 'psion',
    level,
    subclassId: level >= 3 ? 'psykinetic' : undefined,
    speciesId: 'githzerai',
    backgroundId: 'sage',
    choices: {
      ...base.choices,
      species: { 'species-githzerai-githzerai-psionics': 'Intelligence' },
      abilityBoosts: { mode: 'two-one', bonuses: { int: 2, con: 1 } },
      classOptions: {
        [D]: disciplines.map((x) => `feature-psion-discipline-${x}`),
        ...(level >= 4 ? { 'feature-psion-ability-score-improvement@4': ['feat-ability-score-improvement'] } : {}),
      },
    },
    spells: {
      cantrips: ['spell-mind-sliver', 'spell-telekinetic-fling', 'spell-minor-illusion'].slice(0, level >= 4 ? 3 : 2),
      prepared: prepared.slice(0, data.rules.classes.find((c) => c.id === 'psion').levels[level - 1].preparedSpells),
      extra: [{ source: 'feat-magic-initiate', list: 'wizard', cantrips: ['spell-fire-bolt', 'spell-light'], spells: ['spell-find-familiar'] }],
    },
  };
  return { ...buildRecord(data, d, { id, now: NOW }), pin };
}
const records = [barbengal('barb4', 4, ['id-insinuation', 'psionic-backlash']), barbengal('barb6', 6, ['id-insinuation', 'psionic-backlash', 'inerrant-aim'])];

const server = await preview({ preview: { port: 4193, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath = process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/opt/pw-browsers/chromium');
const browser = await chromium.launch({ executablePath });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};
async function save(page, file, opts = {}) {
  const buf = await page.screenshot({ animations: 'disabled', ...opts });
  await sharp(buf).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}.png`);
}
const top = async (page, locator, above = 70) => {
  await locator.scrollIntoViewIfNeeded();
  const y = await locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  await page.evaluate((t) => window.scrollTo(0, t), y - above);
  await page.waitForTimeout(200);
};
const card = (page, name) => page.locator('article', { has: page.getByRole('heading', { name, exact: true }) }).first();

async function open(page, record, tab) {
  await page.goto(`${base}#/character/${record.id}${tab ? `?tab=${tab}` : ''}`);
  await page.reload();
  const tabs = page.getByRole('tablist', { name: 'Character sections' });
  const pinBox = page.getByLabel(/^Enter .*PIN$/);
  await pinBox.or(tabs).first().waitFor();
  if (await pinBox.isVisible()) await pinBox.fill(PIN);
  await tabs.waitFor();
  if (tab) await page.evaluate((t) => window.scrollTo(0, document.getElementById(`char-panel-${t}`).getBoundingClientRect().top + window.scrollY - 8), tab);
  await page.waitForTimeout(200);
}

try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`page error: ${e.message}`));

  // ---------- Creation: class picker ----------
  await page.goto(`${base}#/new`);
  await page.getByLabel('Character name').fill('Barbengal');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Choose a 4-digit PIN').fill('1357');
  await page.getByLabel('Type the PIN again').fill('1357');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { level: 2, name: 'Species', exact: true }).waitFor();
  await page.getByRole('radio', { name: /^Githzerai/ }).check();
  await page.getByRole('radio', { name: 'Intelligence', exact: true }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { level: 2, name: 'Class and level' }).waitFor();
  const row = page.locator('label', { has: page.getByRole('radio', { name: /^Psion/ }) });
  check((await row.count()) === 1, 'class picker lists Psion');
  check((await row.getByText('Playtest', { exact: true }).count()) === 1, 'Psion row has a "Playtest" tag');
  await page.getByRole('radio', { name: /^Psion/ }).check();
  await top(page, row, 420);
  await save(page, '01-class-picker');

  // ---------- Seed characters ----------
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
          for (const r of list) tx.objectStore('characters').put({ ...r, nameKey: `${r.nameKey}-${r.id}`, name: `${r.name} (${r.level})` });
          tx.oncomplete = () => (req.result.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    records,
  );

  // ---------- Character page: Psionic Energy Dice ----------
  const b6 = records.find((r) => r.id === 'barb6');
  await open(page, b6);
  const res = page.locator('.res-panel');
  check((await res.getByText(/Psionic Energy Dice/).count()) > 0, 'Uses & rests lists Psionic Energy Dice');
  check((await res.getByText(/6 of 6|6\/6/).count()) + (await res.getByLabel(/Psionic Energy Dice: 6 of 6 left/).count()) > 0, 'level 6 Psion has 6 dice');
  await top(page, res, 12);
  await save(page, '02-psionic-energy-dice');

  // ---------- Psykinetic and Psion cards ----------
  await open(page, b6, 'features');
  check((await page.getByRole('heading', { name: 'Destructive Trance', exact: true }).count()) > 0, 'Destructive Trance on the Features tab');
  await top(page, card(page, 'Psionic Power'), 12);
  await save(page, '03-psionic-power-card');
  await top(page, card(page, 'Telekinetic Techniques'), 12);
  await save(page, '04-psykinetic-features');
  await open(page, b6, 'bonus');
  check((await page.getByRole('heading', { name: 'Telekinetic Propel', exact: true }).count()) > 0, 'Telekinetic Propel on the Bonus tab');
  await save(page, '05-bonus-actions');

  // ---------- A playtest spell ----------
  await open(page, b6, 'spells');
  const crush = card(page, 'Telekinetic Crush');
  check((await crush.count()) === 1, 'Telekinetic Crush (Psykinetic, always prepared) on the Spells tab');
  check((await crush.getByText('Playtest', { exact: true }).count()) > 0, 'Telekinetic Crush has a "Playtest" tag');
  await top(page, crush, 12);
  await save(page, '06-ua-spell-telekinetic-crush');
  await top(page, crush, 12);
  await crush.locator('button.card-flip').click();
  await page.waitForTimeout(600);
  await top(page, crush, 12);
  await save(page, '07-ua-spell-back');

  // ---------- Level Up 4 → 5: discipline picker ----------
  await open(page, records.find((r) => r.id === 'barb4'));
  await page.getByRole('button', { name: /Level Up to 5/ }).click();
  await page.getByRole('heading', { level: 2, name: 'New choices' }).waitFor();
  check((await page.getByText(/Psionic Discipline/).count()) > 0, 'Level Up shows the Psionic Discipline picker');
  const picker = page.getByText(/Psionic Discipline/).first();
  await top(page, picker, 80);
  await save(page, '08-discipline-picker');
} finally {
  await browser.close();
  server.httpServer.close();
}
if (failures.length) {
  console.log(`\n${failures.length} failure(s):\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('\nAll checks passed.');
