// GIF clips of "back to the page after a Use" (#50 reworks, src/feedback/returnToPage.ts): the card
// effect with its stars plays ~2 s, then the page scrolls up to the player stats, and only then
// does the spent slot point go down (the pip drains, "2 of 2" ticks to "1 of 2"). Recorded
// in real time from the built app in Chrome (the DevTools screencast: a frame each time the screen
// changes, with its time), then resampled to 20 fps and turned into GIFs with ffmpeg. Unlike scripts/clips-feedback.mjs (which steps Web Animations frame by
// frame) this one films the whole screen, because the transition also closes a dialog, switches a
// tab and scrolls the page. A red dot shows where the finger tapped.
// Usage: node scripts/clips-return.mjs   (needs ffmpeg on PATH; no Firebase needed)
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-50/`;
const tmp = `${root}.cache/clips-50-return/`;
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
const record = { ...druid5(data), pin: await hashPin(PIN), resources: {} };

const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

const outBuild = `${root}.cache/clips-50-return-build`;
await rm(outBuild, { recursive: true, force: true });
await build({ root, logLevel: 'warn', build: { outDir: outBuild, emptyOutDir: true } });
const server = await preview({ root, build: { outDir: outBuild }, preview: { port: 4198, strictPort: true } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath });
const VIEW = { width: 390, height: 844 };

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

/** A phone that films itself; `cut(file, from, seconds)` saves a stretch (ms from `now()`) as a GIF. */
async function phone(name, opts = {}) {
  const dir = `${tmp}${name}/`;
  await mkdir(dir, { recursive: true });
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', ...opts });
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`${name}: page error: ${e.message}`));
  await page.goto(`${base}#/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await storeCharacter(page, record);
  await page.reload();
  await page.getByRole('link', { name: /Mira Thornbloom/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole('tablist', { name: 'Character sections' }).waitFor();
  const cdp = await context.newCDPSession(page);
  const frames = []; // { t: ms (wall clock), data: jpeg base64 }
  cdp.on('Page.screencastFrame', (f) => {
    frames.push({ t: f.metadata.timestamp * 1000, data: f.data });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', maxWidth: VIEW.width, maxHeight: VIEW.height, everyNthFrame: 1 });
  return {
    page,
    now: () => Date.now(),
    async cut(file, from, seconds, { width = 300, fps = 20, colors = 96 } = {}) {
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
      // A still from the middle of the transition for the report.
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${dir}f${String(Math.round(n * 0.4)).padStart(3, '0')}.png`, '-vf', `scale=${width}:-1`, `${outDir}${file}-frame.png`]);
      const size = (await stat(gif)).size;
      check(frames.length > 20, `${file}: ${frames.length} screen frames recorded`);
      check(size < 1024 * 1024, `${file}.gif: ${n} frames, ${(size / 1024).toFixed(0)} KB (< 1 MB)`);
    },
  };
}

/** Taps like a finger: a red dot where the tap lands, then the click. */
async function tap(page, locator) {
  const b = await locator.boundingBox();
  await page.evaluate(({ x, y }) => {
    const dot = document.createElement('div');
    Object.assign(dot.style, { position: 'fixed', left: `${x - 14}px`, top: `${y - 14}px`, width: '28px', height: '28px', borderRadius: '50%', background: 'rgb(220 30 30 / 0.55)', border: '2px solid #fff', zIndex: 2147483647, pointerEvents: 'none' });
    // Inside an open modal dialog, so it shows above the top layer too.
    (document.querySelector('dialog[open]') ?? document.body).appendChild(dot);
    setTimeout(() => dot.remove(), 350);
  }, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  await page.waitForTimeout(120);
  await locator.click();
}

const slotLeft = (page, level) => page.locator(`.slots .slot-row[data-level="${level}"] .slot-left`).first().textContent();
/** What the slot row shows on screen (not its screen-reader text): "2 of 2" and its full pips. */
const shownSlot = (page, level) =>
  page.locator(`.slots .slot-row[data-level="${level}"]`).evaluate((row) => {
    const c = row.querySelector('.slot-left').cloneNode(true);
    c.querySelectorAll('.visually-hidden').forEach((v) => v.remove());
    return { text: c.textContent.trim(), full: row.querySelectorAll('.slot-pip.is-full').length, spoken: row.querySelector('.slot-left .visually-hidden')?.textContent.trim() };
  });
/**
 * Where the page went: the player stats (HP panel) at the top when the slot row then fits on
 * screen too, else only as far as the slot row needs (its bottom on the lowest line: 150 px over
 * the screen's bottom, or higher for a tall toast).
 */
const statsOrRow = (page, level) =>
  page.locator(`.slots .slot-row[data-level="${level}"]`).evaluate((row) => {
    const hp = document.querySelector('.hp-panel').getBoundingClientRect().top;
    const toast = document.querySelector('.use-toast')?.getBoundingClientRect().top ?? innerHeight;
    const low = Math.min(innerHeight - 150, toast - 8);
    const b = row.getBoundingClientRect().bottom;
    return Math.abs(hp - 8) <= 4 || Math.abs(low - b) <= 12;
  });
/** The whole slot row is on screen, above the toast and the tab bar. */
const rowInView = (page, level) =>
  page.locator(`.slots .slot-row[data-level="${level}"]`).evaluate((row) => {
    const r = row.getBoundingClientRect();
    const tops = ['.use-toast', '.char-tabbar'].map((s) => document.querySelector(s)?.getBoundingClientRect().top ?? innerHeight);
    return r.top >= 0 && r.bottom <= Math.min(innerHeight, ...tops);
  });
/** The player stats (the HP panel) sit at the top of the screen. */
const statsAtTop = (page) => page.locator('.hp-panel').evaluate((el) => Math.abs(el.getBoundingClientRect().top - 8) <= 4);
const starsShown = (page) =>
  page.evaluate(() => {
    const stars = [...document.querySelectorAll('.fx-stars .fx-star')];
    return { n: stars.length, fills: [...new Set(stars.map((s) => s.querySelector('path')?.getAttribute('fill')))] };
  });

async function fromSheet(name, title, opts = {}) {
  const reduce = opts.reducedMotion === 'reduce';
  const p = await phone(name, opts);
  const { page } = p;
  await page.locator('#char-tab-tactics').click();
  await page.locator('#char-panel-tactics .tactics-group').first().waitFor();
  const tip = page.locator('li.tactics-tip[data-tip="druid-open-call-lightning"]');
  await tip.locator('summary').click();
  await tip.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 260));
  const before = (await slotLeft(page, 3))?.trim();
  const shown0 = await shownSlot(page, 3);
  await page.waitForTimeout(400);
  await tap(page, tip.locator('.tactics-card-link', { hasText: 'Call Lightning' }));
  const sheet = page.getByRole('dialog', { name: 'Call Lightning' });
  await sheet.waitFor();
  await page.waitForTimeout(700);
  const use = sheet.getByRole('button', { name: /^Use Call Lightning with a/ });
  const t0 = p.now();
  await tap(page, use);
  if (!reduce) {
    await page.waitForTimeout(500);
    const s = await starsShown(page);
    check(s.n === 10 && s.fills.length === 1 && s.fills[0] === '#5b3a8c', `${title}: 10 purple stars fly (${s.n}, ${s.fills.join(',')})`);
    const held = await shownSlot(page, 3);
    check(held.text === shown0.text && held.full === shown0.full && held.spoken !== shown0.spoken, `${title}: during the wait the slot row still shows ${held.text} (spent already, read out as "${held.spoken}")`);
    await page.waitForTimeout(1600 - (p.now() - t0));
    check((await page.getByRole('dialog').count()) === 1, `${title}: the sheet is still open 1.6 s after the Use`);
    await page.waitForTimeout(2600);
  } else {
    await page.waitForTimeout(200);
    check((await starsShown(page)).n === 0, `${title}: no stars`);
    const now = await shownSlot(page, 3);
    check(now.full === shown0.full - 1, `${title}: nothing held, the slot row shows ${now.text} at once`);
    await page.waitForTimeout(1000);
  }
  check((await page.getByRole('dialog').count()) === 0, `${title}: the sheet closed`);
  check((await page.locator('#char-tab-spells').getAttribute('aria-selected')) === 'true', `${title}: the Spells tab is shown`);
  check(await statsOrRow(page, 3), `${title}: the page went up to the player stats, or only as far as the slot row needs`);
  check(await rowInView(page, 3), `${title}: the whole level 3 slot row is on screen, above the toast`);
  const end = await shownSlot(page, 3);
  check(end.full === shown0.full - 1 && end.text !== shown0.text, `${title}: after the scroll the point went down (${shown0.text} → ${end.text})`);
  const row = page.locator('.slots .slot-row[data-level="3"]');
  check(await row.evaluate((el) => document.activeElement === el), `${title}: focus is on the slot row`);
  const after = (await slotLeft(page, 3))?.trim();
  check(before !== after, `${title}: a level 3 slot was spent (${before} → ${after})`);
  if (reduce) await p.cut(name, t0 - 700, 2.6, { width: 290 });
  else await p.cut(name, t0 - 700, 6.4, { width: 280, fps: 15, colors: 96 });
}

async function onPage(name, title) {
  const p = await phone(name);
  const { page } = p;
  await page.locator('#char-tab-spells').click();
  const c = page.locator('article', { has: page.getByRole('heading', { name: 'Call Lightning', exact: true }) });
  await c.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 260));
  await page.waitForTimeout(1200);
  check(!(await statsAtTop(page)), `${title}: the stats start off-screen`);
  const y0 = await page.evaluate(() => scrollY);
  const shown0 = await shownSlot(page, 3);
  const t0 = p.now();
  await tap(page, c.getByRole('button', { name: /^Use Call Lightning with a/ }));
  await page.waitForTimeout(500);
  const s = await starsShown(page);
  check(s.n === 10 && s.fills[0] === '#5b3a8c', `${title}: 10 purple stars fly (${s.n}, ${s.fills.join(',')})`);
  await page.waitForTimeout(1700 - (p.now() - t0));
  check((await page.evaluate(() => scrollY)) === y0, `${title}: no scroll during the first 1.7 s`);
  const held = await shownSlot(page, 3);
  check(held.text === shown0.text && held.full === shown0.full, `${title}: the slot row still shows ${held.text} during the wait`);
  await page.waitForTimeout(2600);
  check(await statsOrRow(page, 3), `${title}: then the page went up to the player stats, or only as far as the slot row needs`);
  check(await rowInView(page, 3), `${title}: the whole level 3 slot row is on screen, above the toast`);
  const end = await shownSlot(page, 3);
  check(end.full === shown0.full - 1, `${title}: after the scroll the point went down (${shown0.text} → ${end.text})`);
  check(await page.evaluate(() => document.activeElement?.classList.contains('card-use-main')), `${title}: focus stays on the Use button`);
  await p.cut(name, t0 - 600, 5.6, { width: 250, fps: 15, colors: 80 });
}

try {
  await fromSheet('return-tactics-sheet-spell', 'Tactics sheet → player stats');
  await onPage('return-spells-tab-scroll', 'Spells tab → player stats');
  await fromSheet('return-reduce-motion', 'Reduce motion', { reducedMotion: 'reduce' });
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
