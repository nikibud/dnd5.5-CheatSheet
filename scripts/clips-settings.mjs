// Screenshots and GIF clips for #51 (Settings › Vibration and Animations switches), recorded from
// the built app in Chrome at phone width (390 px):
//  - settings-switches.png: Settings with both switches (on), deviceScaleFactor 2; settings-off.png
//    with both off; a 360 px check that nothing scrolls sideways.
//  - settings-toggle.gif: tapping both switches off, then reloading: they stay off.
//  - use-animations-on.gif: a spell Use with Animations on (stars ~2 s, then the scroll up to the
//    stats, then the slot point drops), its caption counting navigator.vibrate calls.
//  - use-animations-off.gif: the same Use after switching Animations off on Settings: instant.
//  - vibration-off.gif: Vibration off, a Use and Damage: the caption shows no vibrate call.
// Same filming as scripts/clips-return.mjs: the DevTools screencast (a frame each time the screen
// changes, with its time), resampled to a fixed fps and turned into GIFs with ffmpeg. The switches
// are always flipped through the real Settings screen, never by writing localStorage directly.
// navigator.vibrate is replaced by a counter (desktop Chrome can't buzz) shown in a caption.
// Usage: node scripts/clips-settings.mjs   (needs ffmpeg on PATH; no Firebase needed)
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-51/`;
const tmp = `${root}.cache/clips-51/`;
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
const health = { maxHp: 38, hp: 38, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0 };
const record = { ...druid5(data), pin: await hashPin(PIN), resources: {}, health };

const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

const outBuild = `${root}.cache/clips-51-build`;
await rm(outBuild, { recursive: true, force: true });
await build({ root, logLevel: 'warn', build: { outDir: outBuild, emptyOutDir: true } });
const server = await preview({ root, build: { outDir: outBuild }, preview: { port: 4199, strictPort: true } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath });
const VIEW = { width: 390, height: 844 };

/** Counts navigator.vibrate calls and shows them in a small caption at the top of the screen. */
const VIBRATE_SPY = () => {
  window.__vibrations = [];
  const show = () => {
    let cap = document.getElementById('__vib-caption');
    if (!cap) {
      if (!document.body) return;
      cap = document.createElement('div');
      cap.id = '__vib-caption';
      Object.assign(cap.style, {
        position: 'fixed', left: '50%', top: '6px', transform: 'translateX(-50%)', zIndex: 2147483646, pointerEvents: 'none',
        background: 'rgb(20 14 8 / 0.82)', color: '#fff', font: '600 13px/1.3 system-ui, sans-serif', padding: '4px 10px', borderRadius: '10px', whiteSpace: 'nowrap',
      });
      (document.querySelector('dialog[open]') ?? document.body).appendChild(cap);
    }
    const v = window.__vibrations;
    cap.textContent = v.length ? `navigator.vibrate: ${v.length} call${v.length > 1 ? 's' : ''} (last ${JSON.stringify(v[v.length - 1])})` : 'navigator.vibrate: no call';
  };
  window.__showVibrations = show;
  Object.defineProperty(Navigator.prototype, 'vibrate', {
    configurable: true,
    value(p) {
      window.__vibrations.push(p);
      show();
      return true;
    },
  });
  document.addEventListener('DOMContentLoaded', show);
};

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

/** Taps like a finger: a red dot where the tap lands, then the click. */
async function tap(page, locator) {
  const b = await locator.boundingBox();
  await page.evaluate(({ x, y }) => {
    const dot = document.createElement('div');
    Object.assign(dot.style, { position: 'fixed', left: `${x - 14}px`, top: `${y - 14}px`, width: '28px', height: '28px', borderRadius: '50%', background: 'rgb(220 30 30 / 0.55)', border: '2px solid #fff', zIndex: 2147483647, pointerEvents: 'none' });
    document.body.appendChild(dot);
    setTimeout(() => dot.remove(), 350);
  }, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  await page.waitForTimeout(120);
  await locator.click();
}

const sw = (page, name) => page.getByRole('switch', { name: new RegExp(`^${name}`) });

/** Opens Settings from Home and taps the named switches off (through the real UI). */
async function switchOff(page, names, { film } = {}) {
  await page.goto(`${base}#/`);
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
  if (film) await page.waitForTimeout(700);
  for (const n of names) {
    await (film ? tap(page, sw(page, n)) : sw(page, n).click());
    if (film) await page.waitForTimeout(700);
    check(!(await sw(page, n).isChecked()), `Settings: ${n} switched off`);
  }
}

/** A phone (390 px) with Mira stored; `film()` starts the screencast, `cut()` saves a stretch as a GIF. */
async function phone(name, opts = {}) {
  const dir = `${tmp}${name}/`;
  await mkdir(dir, { recursive: true });
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', ...opts });
  await context.addInitScript(VIBRATE_SPY);
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`${name}: page error: ${e.message}`));
  await page.goto(`${base}#/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await storeCharacter(page, record);
  await page.reload();
  await page.getByRole('link', { name: /Mira Thornbloom/ }).waitFor();
  const frames = [];
  let cdp;
  return {
    page,
    context,
    now: () => Date.now(),
    async openCharacter() {
      await page.goto(`${base}#/`);
      await page.reload();
      await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
      await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
      await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
      await page.evaluate(() => window.__showVibrations?.());
    },
    async film() {
      cdp = await context.newCDPSession(page);
      cdp.on('Page.screencastFrame', (f) => {
        frames.push({ t: f.metadata.timestamp * 1000, data: f.data });
        cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
      });
      await cdp.send('Page.startScreencast', { format: 'png', maxWidth: VIEW.width, maxHeight: VIEW.height, everyNthFrame: 1 });
    },
    async cut(file, from, seconds, { width = 280, fps = 15, colors = 96, still = 0.4 } = {}) {
      await cdp.send('Page.stopScreencast');
      await context.close();
      const n = Math.round(seconds * fps);
      let k = 0;
      for (let i = 0; i < n; i++) {
        const t = from + (i * 1000) / fps;
        while (k + 1 < frames.length && frames[k + 1].t <= t) k++;
        await writeFile(`${dir}f${String(i).padStart(3, '0')}.png`, Buffer.from(frames[k].data, 'base64'));
      }
      const gif = `${outDir}${file}.gif`;
      execFileSync('ffmpeg', [
        '-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${dir}f%03d.png`,
        '-vf', `scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
        '-loop', '0', gif,
      ]);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${dir}f${String(Math.round(n * still)).padStart(3, '0')}.png`, '-vf', `scale=${width}:-1`, `${outDir}${file}-frame.png`]);
      const size = (await stat(gif)).size;
      check(frames.length > 5, `${file}: ${frames.length} screen frames recorded`);
      check(size < 1024 * 1024, `${file}.gif: ${n} frames, ${(size / 1024).toFixed(0)} KB (< 1 MB)`);
    },
  };
}

/** What the slot row shows on screen (not its screen-reader text). */
const shownSlot = (page, level) =>
  page.locator(`.slots .slot-row[data-level="${level}"]`).evaluate((row) => {
    const c = row.querySelector('.slot-left').cloneNode(true);
    c.querySelectorAll('.visually-hidden').forEach((v) => v.remove());
    return { text: c.textContent.trim(), full: row.querySelectorAll('.slot-pip.is-full').length };
  });
/**
 * Where the page went after a Use (#50): the player stats (HP panel) at the top when the slot row
 * then fits on screen too, else only as far as the slot row needs (just above the toast).
 */
const statsOrRow = (page, level) =>
  page.locator(`.slots .slot-row[data-level="${level}"]`).evaluate((row) => {
    const hp = document.querySelector('.hp-panel').getBoundingClientRect().top;
    const toast = document.querySelector('.use-toast')?.getBoundingClientRect().top ?? innerHeight;
    const low = Math.min(innerHeight - 150, toast - 8);
    return Math.abs(hp - 8) <= 4 || Math.abs(low - row.getBoundingClientRect().bottom) <= 12;
  });
const statsAtTop = (page) => page.locator('.hp-panel').evaluate((el) => Math.abs(el.getBoundingClientRect().top - 8) <= 4);
const fxCount = (page) => page.evaluate(() => document.querySelectorAll('.fx-card-glow, .fx-sparks, .fx-stars, .fx-hp, .fx-counter-glow, .fx-pip-ghost, .fx-num-ghost').length);
const vibrations = (page) => page.evaluate(() => window.__vibrations);
const callLightning = (page) => page.locator('article', { has: page.getByRole('heading', { name: 'Call Lightning', exact: true }) });

async function screenshots() {
  for (const [file, width, scale] of [['settings-switches', 390, 2], ['settings-360', 360, 1]]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: scale, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('pageerror', (e) => failures.push(`${file}: page error: ${e.message}`));
    await page.goto(`${base}#/settings`);
    await page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
    check((await sw(page, 'Vibration').isChecked()) && (await sw(page, 'Animations').isChecked()), `${width}px: both switches on by default`);
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(sideways <= 0, `${width}px: no sideways scroll (${sideways})`);
    if (width === 390) {
      await page.screenshot({ path: `${outDir}settings-switches.png` });
      await sw(page, 'Vibration').click();
      await sw(page, 'Animations').click();
      await page.reload();
      await page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
      check(!(await sw(page, 'Vibration').isChecked()) && !(await sw(page, 'Animations').isChecked()), 'after a reload both stay off');
      await page.screenshot({ path: `${outDir}settings-off.png` });
      // Keyboard: Tab to a switch, Space turns it back on.
      await sw(page, 'Animations').focus();
      await page.keyboard.press('Space');
      check(await sw(page, 'Animations').isChecked(), 'Space on the focused switch turns it on');
    }
    await context.close();
  }
}

async function toggleClip() {
  const p = await phone('settings-toggle');
  const { page } = p;
  await page.goto(`${base}#/settings`);
  await page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
  await p.film();
  const t0 = p.now();
  await page.waitForTimeout(600);
  await tap(page, sw(page, 'Vibration'));
  await page.waitForTimeout(700);
  await tap(page, sw(page, 'Animations'));
  await page.waitForTimeout(900);
  await page.reload();
  await page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
  await page.waitForTimeout(1200);
  check(!(await sw(page, 'Vibration').isChecked()) && !(await sw(page, 'Animations').isChecked()), 'toggle clip: both still off after the reload');
  await p.cut('settings-toggle', t0, (p.now() - t0) / 1000, { width: 280, fps: 12, colors: 64, still: 0.6 });
}

async function useClip(name, title, animationsOn) {
  const p = await phone(name);
  const { page } = p;
  if (!animationsOn) await switchOff(page, ['Animations']);
  await p.openCharacter();
  await page.locator('#char-tab-spells').click();
  const c = callLightning(page);
  await c.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 260));
  await page.waitForTimeout(900);
  check(!(await statsAtTop(page)), `${title}: the stats start off-screen`);
  const shown0 = await shownSlot(page, 3);
  await p.film();
  await page.waitForTimeout(500);
  const t0 = p.now();
  await tap(page, c.getByRole('button', { name: /^Use Call Lightning with a/ }));
  if (animationsOn) {
    await page.waitForTimeout(450);
    check((await page.locator('.fx-stars .fx-star').count()) === 10, `${title}: 10 stars fly`);
    check((await shownSlot(page, 3)).full === shown0.full, `${title}: the slot row still shows ${shown0.text} during the wait`);
    await page.waitForTimeout(4200);
  } else {
    await page.waitForTimeout(150);
    check((await fxCount(page)) === 0, `${title}: no glow, sparks, stars or counter glow`);
    check(await statsOrRow(page, 3), `${title}: the page jumped straight up (no wait, no smooth scroll)`);
    check((await shownSlot(page, 3)).full === shown0.full - 1, `${title}: the slot point dropped at once`);
    await page.waitForTimeout(1800);
  }
  check(await statsOrRow(page, 3), `${title}: the page is up at the player stats (or as far as the slot row needs)`);
  const end = await shownSlot(page, 3);
  check(end.full === shown0.full - 1, `${title}: one level 3 slot spent (${shown0.text} → ${end.text})`);
  check((await vibrations(page)).length === 1, `${title}: vibration still on: one vibrate call (${JSON.stringify(await vibrations(page))})`);
  await p.cut(name, t0 - 500, (p.now() - t0 + 500) / 1000, { width: 240, fps: animationsOn ? 12 : 15, colors: 64, still: animationsOn ? 0.15 : 0.5 });
}

async function vibrationOffClip() {
  const name = 'vibration-off';
  const p = await phone(name);
  const { page } = p;
  await switchOff(page, ['Vibration']);
  await p.openCharacter();
  await page.locator('#char-tab-spells').click();
  const hpPanel = page.getByRole('region', { name: 'Hit Points' });
  const c = callLightning(page);
  await c.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 260));
  await page.waitForTimeout(800);
  await p.film();
  const t0 = p.now();
  await page.waitForTimeout(400);
  await tap(page, c.getByRole('button', { name: /^Use Call Lightning with a/ }));
  await page.waitForTimeout(4600);
  await hpPanel.getByLabel('Amount of HP').fill('7');
  await page.waitForTimeout(300);
  await tap(page, hpPanel.getByRole('button', { name: 'Damage', exact: true }));
  await page.waitForTimeout(1200);
  check((await vibrations(page)).length === 0, 'Vibration off: a Use and Damage made no vibrate call');
  check(await page.locator('#__vib-caption').evaluate((el) => el.textContent.includes('no call')), 'Vibration off: the caption says "no call"');
  await p.cut(name, t0, (p.now() - t0) / 1000, { width: 240, fps: 10, colors: 64, still: 0.93 });
}

try {
  await screenshots();
  await toggleClip();
  await useClip('use-animations-on', 'Animations on', true);
  await useClip('use-animations-off', 'Animations off', false);
  await vibrationOffClip();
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
console.log(`\nScreenshots and clips in ${outDir}`);
