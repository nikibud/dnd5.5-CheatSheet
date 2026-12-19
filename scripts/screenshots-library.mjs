// Visual + behaviour check of the Library (#5) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-library.mjs
//   - serves dist/ with `vite preview` and opens #/library
//   - checks search, Druid + level 1, the empty state, the "Show 2014 rules" switch and no
//     sideways scroll at 360px; measures typing/"Show more" times with the CPU slowed 4×
//   - saves PNGs at 390px to docs/screenshots/issue-5/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const outDir = new URL('../docs/screenshots/issue-5/', import.meta.url).pathname;
await mkdir(outDir, { recursive: true });

const server = await preview({ preview: { port: 4175, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ executablePath });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

async function open(width, height = 844) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.goto(`${base}#/library`);
  await page.getByRole('status').waitFor();
  return { context, page };
}

const count = (page) => page.getByRole('status').textContent();
const names = (page) => page.locator('article.card .card-flip').allTextContents();
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth);

try {
  const { context, page } = await open(390, 1500);
  check((await count(page)) === '684 cards', `default: ${await count(page)}`);
  await page.screenshot({ path: `${outDir}library-default.png` });

  await page.getByRole('combobox', { name: 'Class' }).selectOption('druid');
  await page.getByRole('combobox', { name: 'Spell level' }).selectOption('1');
  const druid = await names(page);
  check((await count(page)) === '18 cards' && druid.includes('Goodberry'), `Druid + level 1: ${await count(page)}, ${druid.slice(0, 4).join(', ')}…`);
  await page.screenshot({ path: `${outDir}library-druid-level1.png` });

  await page.getByRole('combobox', { name: 'Class' }).selectOption('');
  await page.getByRole('combobox', { name: 'Spell level' }).selectOption('');
  await page.getByRole('searchbox').fill('zzz');
  check(await page.getByRole('heading', { name: 'No cards found' }).isVisible(), 'empty search shows "No cards found"');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${outDir}library-empty.png` });

  await page.getByRole('searchbox').fill('feeblemind');
  check(await page.getByRole('heading', { name: 'No cards found' }).isVisible(), 'Feeblemind hidden while "Show 2014 rules" is off');
  await page.getByRole('switch', { name: /Show 2014 rules/ }).check();
  check((await names(page)).join() === 'Feeblemind', 'Feeblemind shown with the switch on');
  await page.getByRole('searchbox').fill('fey ancestry');
  await page.getByText('Half-Elf trait').first().waitFor();
  await page.setViewportSize({ width: 390, height: 1400 });
  await page.screenshot({ path: `${outDir}library-show-2014.png` });
  await page.getByRole('switch').uncheck();
  await context.close();

  // 360px, every control visible: no sideways scroll, with a long rules text open too.
  const small = await open(360);
  check((await noSideScroll(small.page)) <= 360, `no sideways scroll at 360px (scrollWidth ${await noSideScroll(small.page)})`);
  await small.page.getByRole('searchbox').fill('teleport');
  await small.page.getByRole('button', { name: 'Teleport', exact: true }).click();
  check((await noSideScroll(small.page)) <= 360, `360px with the Teleport table open (scrollWidth ${await noSideScroll(small.page)})`);
  const minFont = await small.page.evaluate(() =>
    Math.min(...[...document.querySelectorAll('.library-filters span, .library-filters small, .library-filters input:not([type=checkbox]), .library-filters select, .library-count, .library-context')].map((e) => parseFloat(getComputedStyle(e).fontSize))),
  );
  check(minFont >= 16, `smallest Library control text ${minFont}px (≥ 16px)`);
  await small.page.getByRole('searchbox').fill('');
  await small.page.screenshot({ path: `${outDir}library-360.png` });
  await small.context.close();

  // Performance with the CPU slowed 4× (roughly a mid-range phone).
  const perf = await open(390);
  const cdp = await perf.context.newCDPSession(perf.page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // Time from the event to the DOM being updated and laid out (Preact renders in a microtask).
  const act = (what) =>
    perf.page.evaluate(async (what) => {
      const input = document.querySelector('input[type=search]');
      const t0 = performance.now();
      if (what === 'more') [...document.querySelectorAll('button')].find((b) => b.textContent === 'Show more cards').click();
      else {
        input.value = what;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await new Promise((r) => setTimeout(r, 0));
      void document.body.offsetHeight;
      return Math.round(performance.now() - t0);
    }, what);
  await act('more'); // warm-up (first layout of the card styles and art)
  const t = { 'type "f"': await act('f'), 'type "fi"': await act('fi'), 'clear search': await act(''), 'Show more': await act('more') };
  for (let i = 0; i < 4; i++) await act('more');
  console.log(`  4× CPU: ${Object.entries(t).map(([k, v]) => `${k} ${v} ms`).join(', ')}`);
  check(Math.max(...Object.values(t)) < 200, 'each search keystroke / "Show more" renders in under 200 ms at 4× CPU slowdown');
  // Scroll through the rendered cards, 60px a frame, and look at the gaps between frames.
  const frames = await perf.page.evaluate(async () => {
    const gaps = [];
    let last = performance.now();
    let y = 0;
    await new Promise((done) => {
      function step(now) {
        gaps.push(now - last);
        last = now;
        y += 60;
        window.scrollTo(0, y);
        if (y < document.body.scrollHeight - innerHeight) requestAnimationFrame(step);
        else done();
      }
      requestAnimationFrame(step);
    });
    gaps.sort((a, b) => a - b);
    return { cards: document.querySelectorAll('article.card').length, n: gaps.length, p95: gaps[Math.floor(gaps.length * 0.95)] };
  });
  console.log(`  4× CPU scroll over ${frames.cards} cards: ${frames.n} frames, 95th percentile frame ${frames.p95.toFixed(1)} ms`);
  check(frames.p95 < 34, 'scrolling stays smooth (95% of frames within two 60 Hz frames)');
  await perf.context.close();
} finally {
  await browser.close();
  // Shrink the PNGs (palette, ~4× smaller) so screenshots stay light in the repo.
  const { readdir, rename } = await import('node:fs/promises');
  const sharp = (await import('sharp')).default;
  for (const f of await readdir(outDir)) {
    if (!f.endsWith('.png')) continue;
    await sharp(outDir + f).png({ palette: true, quality: 90, effort: 10 }).toFile(`${outDir}${f}.tmp`);
    await rename(`${outDir}${f}.tmp`, outDir + f);
  }
  server.httpServer.close();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log(`\nScreenshots saved to ${outDir}`);
