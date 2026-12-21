// GIF clips of the feedback animations (#50), recorded from the real app in Chrome, against the
// Firestore + Auth emulators (for the party table and the DM's damage). Usage (Java 21+):
//   npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/clips-feedback.mjs"
// Needs ffmpeg on PATH. Saves GIFs (and a few still frames) to docs/screenshots/issue-50/.
//
// How a clip is recorded: an init script wraps Element.prototype.animate. When the effect starts
// (the first animate() call after `arm()`), every animation on the page (ours, the toast, the
// HP ring's CSS transition) is paused, and every one created after it is paused too. The script
// then steps all of them forward 40 ms at a time (currentTime) and takes a screenshot of the
// area after each step: real-speed frames, independent of how fast the machine is. Calls to
// navigator.vibrate are logged and shown in a caption under the frame (a GIF can't vibrate).
// Timers of 1 s or more set while a clip is stepped (the page's ~2 s wait after a Use before it
// scrolls up to the player stats) are held and run on release, after the stepped time they still
// had left; a `live` tail then films that scroll at real speed, and the spent point going down on
// the counter once the scroll is over (the counter shows the old count until then).
// Frames → GIF with ffmpeg (palettegen/paletteuse), 25 fps.
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import sharp from 'sharp';
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const EMU = process.env.FIRESTORE_EMULATOR_HOST;
if (!EMU) {
  console.error('Run under: npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/clips-feedback.mjs"');
  process.exit(1);
}
const PROJECT = 'demo-dnd55';
const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-50/`;
const tmp = `${root}.cache/clips-50/`;
await mkdir(outDir, { recursive: true });
await rm(tmp, { recursive: true, force: true });
await mkdir(tmp, { recursive: true });
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/opt/pw-browsers/chromium');

const { makeRulesData } = await import(`${root}src/character/rules.ts`);
const { druid5 } = await import(`${root}src/character/testCharacters.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) => JSON.parse(await readFile(`${root}public/data/${f}.json`, 'utf8'));
const data = makeRulesData(
  await json('rules'),
  await Promise.all(['spells', 'class-features', 'species', 'backgrounds', 'feats'].map(async (f) => (await json(f)).cards)),
);
const PIN = '2468';
const health = { maxHp: 31, hp: 31, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0 };
const record = { ...druid5(data), pin: await hashPin(PIN), health, resources: {} };

const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

// ---- build pointed at the emulator ---------------------------------------------------------
Object.assign(process.env, {
  VITE_FIREBASE_EMULATOR: EMU,
  VITE_FIREBASE_API_KEY: 'demo-key',
  VITE_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
  VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1',
});
const outBuild = `${root}.cache/clips-50-build`;
await rm(outBuild, { recursive: true, force: true });
await build({ root, logLevel: 'warn', build: { outDir: outBuild, emptyOutDir: true } });
const server = await preview({ root, build: { outDir: outBuild }, preview: { port: 4199, strictPort: true } });
const base = server.resolvedUrls.local[0];

// ---- the in-page recorder ------------------------------------------------------------------
const RECORDER = () => {
  const cap = { armed: false, anims: null, base: null, vib: [], held: [], stepped: 0 };
  window.__cap = cap;
  const realSet = window.setTimeout.bind(window);
  const realClear = window.clearTimeout.bind(window);
  let heldId = -1;
  window.setTimeout = (fn, ms = 0, ...args) => {
    if (cap.armed && ms >= 1000) {
      const id = heldId--;
      cap.held.push({ id, fn, ms, args, at: cap.stepped });
      return id;
    }
    return realSet(fn, ms, ...args);
  };
  window.clearTimeout = (id) => {
    if (typeof id === 'number' && id < 0) cap.held = cap.held.filter((h) => h.id !== id);
    else realClear(id);
  };
  const orig = Element.prototype.animate;
  Element.prototype.animate = function (...args) {
    const a = orig.apply(this, args);
    if (cap.armed && !cap.anims) {
      cap.anims = document.getAnimations();
      cap.base = new Map();
      for (const x of cap.anims) {
        x.pause();
        cap.base.set(x, x.currentTime ?? 0);
      }
    } else if (cap.anims) {
      a.pause();
      cap.anims.push(a);
      cap.base.set(a, 0);
    }
    return a;
  };
  if (typeof navigator.vibrate === 'function') {
    const v = navigator.vibrate.bind(navigator);
    navigator.vibrate = (p) => {
      if (cap.armed) cap.vib.push(p);
      return v(p);
    };
  }
  window.__arm = () => Object.assign(cap, { armed: true, anims: null, base: null, vib: [], held: [], stepped: 0 });
  window.__step = (t) => {
    cap.stepped = t;
    for (const a of cap.anims ?? []) a.currentTime = cap.base.get(a) + t;
  };
  window.__release = () => {
    for (const a of cap.anims ?? []) a.play();
    for (const h of cap.held) realSet(h.fn, Math.max(0, h.ms - (cap.stepped - h.at)), ...h.args);
    Object.assign(cap, { armed: false, anims: null, base: null, held: [] });
  };
};

const browser = await chromium.launch({ executablePath });
async function device(name, opts = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    ...opts,
  });
  await context.addInitScript(RECORDER);
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`${name}: page error: ${e.message}`));
  return { context, page };
}
async function storeCharacter(page, r) {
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
          tx.oncomplete = () => (req.result.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    r,
  );
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** A caption strip under the frame: the clip's title, and the vibration once it was asked for. */
async function captioned(buf, title, vib) {
  const img = sharp(buf);
  const { width } = await img.metadata();
  const k = width / 480; // the GIF is scaled to 480px wide
  const h = Math.round(52 * k);
  const line2 = vib.length ? `Vibration: navigator.vibrate(${JSON.stringify(vib[vib.length - 1])}) (Android; skipped on iPhone)` : 'Vibration: none';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}">
    <rect width="100%" height="100%" fill="#2a1d12"/>
    <text x="${10 * k}" y="${22 * k}" font-family="DejaVu Sans, sans-serif" font-size="${15 * k}" font-weight="bold" fill="#f4e6c8">${esc(title)}</text>
    <text x="${10 * k}" y="${43 * k}" font-family="DejaVu Sans, sans-serif" font-size="${12 * k}" fill="${vib.length ? '#ffcf6e' : '#bfae8e'}">${esc(line2)}</text>
  </svg>`;
  return img.extend({ bottom: h, background: '#2a1d12' }).composite([{ input: Buffer.from(svg), gravity: 'south' }]).png().toBuffer();
}

/**
 * Records one clip: `area` (a locator or a function giving a clip box), `trigger` starts it.
 * Waits for the effect to start (up to `waitMs`, e.g. a DM's change arriving over the network).
 */
async function clip(page, { file, title, area, trigger, ms = 800, hold = 8, tail = 12, live = 0, waitMs = 3000, pad = 18, width = 480 }) {
  const box = area === 'screen' ? { x: 0, y: 0, ...page.viewportSize() } : typeof area === 'function' ? await area() : await area.boundingBox();
  const vw = page.viewportSize().width;
  const x = Math.max(0, Math.floor(box.x - pad));
  const y = Math.max(0, Math.floor(box.y - pad));
  const vh = page.viewportSize().height;
  const rect = area === 'screen' ? { x: 0, y: 0, width: vw, height: vh } : { x, y, width: Math.min(vw - x, Math.ceil(box.width + pad * 2)), height: Math.ceil(box.height + pad * 2) };
  const dir = `${tmp}${file}/`;
  await mkdir(dir, { recursive: true });
  let n = 0;
  const frame = async (vib) => {
    const buf = await page.screenshot({ clip: rect, animations: 'allow', caret: 'hide' });
    await sharp(await captioned(buf, title, vib)).toFile(`${dir}f${String(n++).padStart(3, '0')}.png`);
  };
  const before = await page.screenshot({ clip: rect, caret: 'hide' });
  const first = await captioned(before, title, []);
  for (let i = 0; i < hold; i++) await sharp(first).toFile(`${dir}f${String(n++).padStart(3, '0')}.png`);
  await page.evaluate(() => window.__arm());
  await trigger();
  await page.waitForFunction(() => window.__cap.anims !== null, null, { timeout: waitMs });
  const vib = await page.evaluate(() => window.__cap.vib);
  const steps = Math.ceil(ms / 40);
  let widest = 0;
  for (let i = 0; i <= steps; i++) {
    await page.evaluate((t) => window.__step(t), i * 40);
    widest = Math.max(widest, await page.evaluate(() => document.documentElement.scrollWidth));
    await frame(vib);
  }
  check(widest <= vw, `${file}: no sideways scroll during the effect (${widest} ≤ ${vw})`);
  await page.evaluate(() => window.__release());
  // A live tail (ms of real time): what the page does next (the scroll up to the stats), filmed
  // at real speed (each screenshot repeated for the 40 ms frames it took).
  if (live) {
    const t0 = Date.now();
    let shown = 0;
    while (Date.now() - t0 < live) {
      const buf = await captioned(await page.screenshot({ clip: rect, animations: 'allow', caret: 'hide' }), title, vib);
      const due = Math.max(shown + 1, Math.round((Date.now() - t0) / 40));
      for (; shown < due; shown++) await sharp(buf).toFile(`${dir}f${String(n++).padStart(3, '0')}.png`);
    }
  }
  await page.waitForTimeout(300);
  const after = await captioned(await page.screenshot({ clip: rect, caret: 'hide' }), title, vib);
  for (let i = 0; i < tail; i++) await sharp(after).toFile(`${dir}f${String(n++).padStart(3, '0')}.png`);
  // Keep a still from the middle of the effect for the report.
  const mid = `${dir}f${String(hold + Math.round(steps * 0.3)).padStart(3, '0')}.png`;
  await sharp(mid).resize({ width }).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}-frame.png`);
  const gif = `${outDir}${file}.gif`;
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-framerate', '25', '-i', `${dir}f%03d.png`,
    '-vf', `scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
    '-loop', '0', gif,
  ]);
  const size = (await stat(gif)).size;
  check(size < 2 * 1024 * 1024, `${file}.gif: ${n} frames, ${(size / 1024).toFixed(0)} KB (< 2 MB)`);
  return vib;
}

/** What a counter shows on screen (not its screen-reader text): its number and its full pips. */
const shownCounter = (page, selector) =>
  page.locator(selector).first().evaluate((row) => {
    const n = row.querySelector('.slot-left, .res-left, .res-big').cloneNode(true);
    n.querySelectorAll('.visually-hidden').forEach((v) => v.remove());
    return { text: n.textContent.trim(), full: row.querySelectorAll('.slot-pip.is-full, .res-pip.is-full').length };
  });

const card = (page, name) => page.locator('article', { has: page.getByRole('heading', { name, exact: true }) });
async function centre(page, locator, offset = 0) {
  await locator.evaluate((el, off) => {
    const r = el.getBoundingClientRect();
    window.scrollTo(0, window.scrollY + r.top - (window.innerHeight - r.height) / 2 + off);
  }, offset);
  await page.waitForTimeout(250);
}
const amountAnd = async (page, scope, amount, button) => {
  await scope.getByLabel('Amount of HP').fill(String(amount));
  return () => scope.getByRole('button', { name: button, exact: true }).click();
};

try {
  // ---- the player's phone: Mira (Druid 5) ------------------------------------------------
  const player = await device('player');
  const page = player.page;
  await page.goto(`${base}#/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await storeCharacter(page, record);
  await page.reload();
  await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();

  // 1. Spell Use: Moonbeam and Entangle (both glow in the spell border colour). The whole screen:
  // the stars fly out past the card; the whole ~2 s effect, then (live) the scroll up to the stats.
  await page.locator('#char-tab-spells').click();
  for (const [name, file, level] of [
    ['Moonbeam', 'spell-use-moonbeam', 2],
    ['Entangle', 'spell-use-entangle', 1],
  ]) {
    const c = card(page, name);
    const row = `.slots .slot-row[data-level="${level}"]`;
    const before = await shownCounter(page, row);
    await centre(page, c, 120);
    const vib = await clip(page, {
      file,
      title: `Spell Use: ${name}: stars, up to HP, then the slot goes down`,
      area: 'screen',
      width: 360,
      ms: 2040,
      live: 2600,
      trigger: async () => {
        await c.getByRole('button', { name: new RegExp(`^Use ${name}`) }).click();
        const stars = await page.evaluate(() => [...document.querySelectorAll('.fx-stars .fx-star path')].map((p) => p.getAttribute('fill')));
        check(stars.length === 10 && stars.every((f) => f === '#5b3a8c'), `${name}: 10 purple stars (${stars.length})`);
        const held = await shownCounter(page, row);
        check(held.text === before.text && held.full === before.full, `${name}: during the wait the level ${level} slot row still shows ${held.text}`);
      },
    });
    check(JSON.stringify(vib) === '[35]', `${name}: vibrate(35) asked (${JSON.stringify(vib)})`);
    // The HP panel at the top if the slot row then fits on screen too; else the row just above the toast.
    const at = await page.locator(row).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const toast = document.querySelector('.use-toast')?.getBoundingClientRect().top ?? innerHeight;
      const bar = document.querySelector('.char-tabbar')?.getBoundingClientRect().top ?? innerHeight;
      // The scroll's lowest point (returnToPage.ts bottomLimit): 150 px over the screen's bottom, or higher for a tall toast.
      return { hp: document.querySelector('.hp-panel').getBoundingClientRect().top, top: r.top, bottom: r.bottom, limit: Math.min(toast, bar), low: Math.min(innerHeight - 150, toast - 8) };
    });
    check(at.top >= 0 && at.bottom <= at.limit, `${name}: the whole slot row is on screen above the toast (${Math.round(at.top)}–${Math.round(at.bottom)} ≤ ${Math.round(at.limit)})`);
    check(Math.abs(at.hp - 8) <= 4 || Math.abs(at.low - at.bottom) <= 12, `${name}: the page went up to the HP panel (top ${Math.round(at.hp)}) or only as far as the slot row needs (its bottom ${Math.round(at.bottom)} at the ${Math.round(at.low)} px line)`);
    const end = await shownCounter(page, row);
    check(end.full === before.full - 1, `${name}: after the scroll the slot went down (${before.text} → ${end.text})`);
  }
  // Cantrip Cast, at 360px (the sparks must not make the page scroll sideways).
  await page.setViewportSize({ width: 360, height: 780 });
  {
    const c = card(page, 'Druidcraft');
    await centre(page, c);
    await clip(page, { file: 'cantrip-cast', title: 'Cantrip Cast: Druidcraft: stars for 2 s, then up to HP', area: 'screen', width: 340, ms: 2040, live: 1400, trigger: () => c.getByRole('button', { name: /^Cast Druidcraft/ }).click() });
    const hpTop = await page.locator('.hp-panel').evaluate((el) => el.getBoundingClientRect().top);
    check(Math.abs(hpTop - 8) <= 4, `Druidcraft: after the effect the page is at the player stats (HP panel top ${Math.round(hpTop)})`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  // 2. Feature Use: Wild Shape (Bonus Action colour).
  await page.locator('#char-tab-bonus').click();
  {
    const c = card(page, 'Wild Shape');
    const row = '.res-row[data-pool="feature-druid-wild-shape"]';
    const before = await shownCounter(page, row);
    await centre(page, c);
    const vib = await clip(page, {
      file: 'feature-use-wild-shape',
      title: 'Feature Use: Wild Shape, then its use goes down',
      area: 'screen',
      width: 360,
      ms: 2040,
      live: 2600,
      trigger: async () => {
        await c.getByRole('button', { name: /^Use Wild Shape/ }).click();
        const held = await shownCounter(page, row);
        check(held.text === before.text && held.full === before.full, `Wild Shape: during the wait its row still shows ${held.text}`);
      },
    });
    check(vib.length === 1, 'Wild Shape: vibrates');
    const end = await shownCounter(page, row);
    check(end.full === before.full - 1, `Wild Shape: after the scroll its use went down (${before.text} → ${end.text})`);
  }

  // 3. Damage and heal on the character page's HP ring.
  const hpPanel = page.getByRole('region', { name: 'Hit Points' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await hpPanel.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(250);
  const ringArea = () => hpPanel.locator('.hp-top').boundingBox();
  {
    const go = await amountAnd(page, hpPanel, 9, 'Damage');
    const vib = await clip(page, { file: 'damage-character-page', title: 'Damage 9 on the character page', area: ringArea, trigger: go, pad: 24 });
    check(JSON.stringify(vib) === '[[70,50,70]]', `damage: vibrate([70,50,70]) (${JSON.stringify(vib)})`);
  }
  {
    const go = await amountAnd(page, hpPanel, 6, 'Heal');
    const vib = await clip(page, { file: 'heal-character-page', title: 'Heal 6: green glow', area: ringArea, trigger: go, ms: 760, pad: 24 });
    check(vib.length === 0, 'heal: no vibration');
  }
  {
    const go = await amountAnd(page, hpPanel, 5, 'Temp HP');
    const vib = await clip(page, { file: 'temp-hp-character-page', title: 'Temp HP 5: green glow', area: ringArea, trigger: go, ms: 760, pad: 24 });
    check(vib.length === 0, 'temp HP: no vibration');
  }

  // ---- the party: the DM creates it, the player joins with Mira --------------------------
  const dm = await device('dm');
  await dm.page.goto(`${base}#/parties`);
  await dm.page.getByLabel('Party name').fill('Friday group');
  await dm.page.getByRole('button', { name: 'Create party' }).click();
  await dm.page.getByText('Party created').waitFor({ timeout: 20000 });
  const joinCode = (await dm.page.locator('.party-code', { has: dm.page.getByText('Join code', { exact: true }) }).locator('code').textContent()).trim();

  const partyPanel = page.getByRole('region', { name: 'Party' });
  await partyPanel.getByRole('button', { name: 'Join party' }).click();
  await partyPanel.getByLabel('Join code').fill(joinCode);
  await partyPanel.getByRole('button', { name: 'Join', exact: true }).click();
  await partyPanel.getByRole('link', { name: 'Party table' }).waitFor({ timeout: 20000 });

  // 4. DM damage arriving on the player's phone (character page).
  const miraCard = dm.page.getByRole('button', { name: /^Mira Thornbloom,/ });
  await miraCard.waitFor({ timeout: 10000 });
  await miraCard.click();
  const tools = dm.page.getByRole('dialog', { name: /Mira Thornbloom/ }).getByRole('region', { name: 'DM tools' });
  await tools.waitFor();
  await tools.getByLabel('Amount of HP').fill('8');
  await page.evaluate(() => window.scrollTo(0, 0));
  await hpPanel.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(400);
  {
    const vib = await clip(page, {
      file: 'dm-damage-player-phone',
      title: "DM deals 8 damage → player's phone",
      area: ringArea,
      trigger: () => tools.getByRole('button', { name: 'Damage', exact: true }).click(),
      waitMs: 8000,
      pad: 24,
    });
    check(vib.length === 1, "DM's damage: the player's phone vibrates");
  }

  // 5. The player's own card on the party table: damage and heal from its controls, then DM damage.
  await page.evaluate(() => window.scrollTo(0, 0));
  await partyPanel.getByRole('link', { name: 'Party table' }).click();
  const own = page.locator('.ptable-card--mine');
  await own.getByLabel('Amount of HP').waitFor({ timeout: 15000 });
  await page.waitForTimeout(800); // the deal-in animation
  const ownSummary = () => own.locator('.ptable-card-open').boundingBox();
  {
    const go = await amountAnd(page, own, 4, 'Damage');
    await centre(page, own);
    const vib = await clip(page, { file: 'damage-party-own-card', title: 'Damage 4 on your own card (party table)', area: ownSummary, trigger: go, waitMs: 8000, pad: 22 });
    check(vib.length === 1, 'own card damage: vibrates');
  }
  {
    const go = await amountAnd(page, own, 3, 'Heal');
    const vib = await clip(page, { file: 'heal-party-own-card', title: 'Heal 3 on your own card (party table)', area: ownSummary, trigger: go, waitMs: 8000, ms: 760, pad: 22 });
    check(vib.length === 0, 'own card heal: no vibration');
  }
  {
    await tools.getByLabel('Amount of HP').fill('5');
    const vib = await clip(page, {
      file: 'dm-damage-party-own-card',
      title: 'DM deals 5 damage → your card on the table',
      area: ownSummary,
      trigger: () => tools.getByRole('button', { name: 'Damage', exact: true }).click(),
      waitMs: 8000,
      pad: 22,
    });
    check(vib.length === 1, "DM's damage on the table: the player's phone vibrates");
  }
  await page.setViewportSize({ width: 360, height: 780 });
  check((await page.evaluate(() => document.documentElement.scrollWidth)) <= 360, 'party table at 360px: no sideways scroll');

  // ---- reduce motion ---------------------------------------------------------------------
  const calm = await device('reduce-motion', { reducedMotion: 'reduce' });
  const p2 = calm.page;
  await p2.goto(`${base}#/`);
  await p2.getByRole('heading', { level: 1 }).waitFor();
  await storeCharacter(p2, { ...record, id: 'calm', name: 'Calm Mira', nameKey: 'calm mira', party: undefined });
  await p2.reload();
  await p2.getByRole('link', { name: /Calm Mira/ }).click();
  await p2.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await p2.getByRole('tablist', { name: 'Character sections' }).waitFor();
  await p2.locator('#char-tab-spells').click();
  {
    const c = card(p2, 'Moonbeam');
    await centre(p2, c);
    await clip(p2, { file: 'reduce-motion-spell-use', title: 'Reduce motion: Use = colour fade, no sparks or stars', area: c, trigger: () => c.getByRole('button', { name: /^Use Moonbeam/ }).click() });
    check((await c.locator('.fx-spark').count()) === 0, 'reduce motion: no sparks');
    check((await p2.locator('.fx-stars').count()) === 0, 'reduce motion: no stars');
  }
  const hp2 = p2.getByRole('region', { name: 'Hit Points' });
  await p2.evaluate(() => window.scrollTo(0, 0));
  await hp2.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await p2.waitForTimeout(250);
  {
    const go = await amountAnd(p2, hp2, 9, 'Damage');
    await clip(p2, { file: 'reduce-motion-damage', title: 'Reduce motion: damage = red flash, no shake', area: () => hp2.locator('.hp-top').boundingBox(), trigger: go, pad: 24 });
  }
} catch (e) {
  failures.push(String(e?.stack ?? e));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (failures.length) {
  console.error(`\n${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nClips in ${outDir}`);
