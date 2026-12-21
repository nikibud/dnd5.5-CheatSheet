// Visual + behaviour check of Library → Beasts (#71) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-beasts.mjs
//   - serves dist/ with `vite preview` and opens #/library, then the Beasts section
//   - checks the Druid 5 + Circle of the Moon filter, the card flip and no sideways scroll at 360px
//   - saves PNGs at 390px to docs/screenshots/issue-71/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const outDir = new URL('../docs/screenshots/issue-71/', import.meta.url).pathname;
await mkdir(outDir, { recursive: true });

const server = await preview({ preview: { port: 4181, strictPort: true } });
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
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await page.goto(`${base}#/library`);
  await page.getByRole('status').waitFor();
  return { context, page };
}

const status = (page) => page.getByRole('status').textContent();
const names = (page) => page.locator('article.card .card-flip').allTextContents();
const card = (page, name) => page.locator('article.card', { has: page.getByRole('button', { name, exact: true }) });

try {
  const { context, page } = await open(390);
  await page.getByRole('button', { name: 'Beasts' }).click();
  await page.getByText(/^\d+ beasts$/).waitFor();
  check((await status(page)) === '91 beasts', `Beasts section: ${await status(page)}`);
  check(page.url().endsWith('#/library/beasts'), `URL: ${page.url()}`);
  await page.screenshot({ path: `${outDir}beasts-section.png` });

  await page.getByRole('combobox', { name: 'Wild Shape at' }).selectOption('5');
  await page.getByRole('switch', { name: /Circle of the Moon/ }).check();
  const moonNames = await names(page);
  check(moonNames.includes('Brown Bear') && !moonNames.includes('Owl'), `Druid 5 Moon: ${await status(page)}, ${moonNames.slice(0, 5).join(', ')}…`);
  await page.screenshot({ path: `${outDir}wild-shape-level5-moon.png` });

  await page.getByRole('searchbox', { name: 'Search beasts' }).fill('brown bear');
  const bear = card(page, 'Brown Bear');
  await bear.scrollIntoViewIfNeeded();
  check((await bear.locator('.beast-vitals-temp').textContent()).includes('+15'), 'Moon Druid 5 card shows +15 temp HP in the middle box');
  await bear.screenshot({ path: `${outDir}beast-card-front.png` });
  await bear.getByRole('button', { name: 'Brown Bear' }).click();
  check((await bear.getAttribute('data-face')) === 'back', 'tap flips the beast card to the back');
  check((await bear.textContent()).includes('Multiattack'), 'back shows the attacks');
  await page.waitForTimeout(400); // let the flip fade finish
  await bear.screenshot({ path: `${outDir}beast-card-back.png` });

  // Our own summary (not in SRD 5.2) is labelled.
  await page.getByRole('combobox', { name: 'Wild Shape at' }).selectOption('');
  await page.getByRole('searchbox', { name: 'Search beasts' }).fill('giant squid');
  const squid = card(page, 'Giant Squid');
  check((await squid.locator('.card-tag--custom').textContent()) === 'MM 2025', 'Giant Squid carries the MM 2025 tag');
  await squid.screenshot({ path: `${outDir}beast-card-extra.png` });
  await context.close();

  const narrow = await open(360);
  await narrow.page.goto(`${base}#/library/beasts`);
  await narrow.page.getByText(/^\d+ beasts$/).waitFor();
  const sw = await narrow.page.evaluate(() => document.documentElement.scrollWidth);
  check(sw <= 360, `no sideways scroll at 360px (scrollWidth ${sw})`);
  await narrow.context.close();
} finally {
  await browser.close();
  await server.httpServer.close();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
