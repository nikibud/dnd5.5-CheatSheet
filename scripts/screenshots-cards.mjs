// Visual + behaviour check of the rules card (#4) in real Chrome, plus screenshots.
// Usage: npm run build && node scripts/screenshots-cards.mjs
//   - serves dist/ with `vite preview` and opens #/cards-preview
//   - checks keyboard flipping (Enter/Space), ≥16px text and no sideways scroll at 360px
//   - saves PNGs at 390px (and one page at 360px) to docs/screenshots/issue-4/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const outDir = new URL('../docs/screenshots/issue-4/', import.meta.url).pathname;
await mkdir(outDir, { recursive: true });

const server = await preview({ preview: { port: 4174, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ executablePath });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

async function openPreview(width) {
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.goto(`${base}#/cards-preview`);
  await page.getByRole('button', { name: 'Wish' }).waitFor();
  return { context, page };
}

const card = (page, name) => page.locator('article.card', { has: page.getByRole('button', { name, exact: true }) });

async function shoot(page, name, file, { back = false } = {}) {
  const c = card(page, name);
  const button = c.getByRole('button', { name, exact: true });
  const expanded = (await button.getAttribute('aria-expanded')) === 'true';
  if (expanded !== back) {
    // Tap the hint line at the bottom of the card, not the name: the stretched button must
    // catch taps anywhere on the card (a real touch, so the browser's hit test decides).
    const hint = c.locator('.card-hint');
    await hint.scrollIntoViewIfNeeded();
    const box = await hint.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(450); // flip animation
  }
  check((await button.getAttribute('aria-expanded')) === String(back), `${name}: ${back ? 'back' : 'front'} shown after tap`);
  await c.scrollIntoViewIfNeeded();
  await c.screenshot({ path: `${outDir}${file}.png`, animations: 'disabled' });
}

try {
  const { context, page } = await openPreview(390);

  const types = [
    ['Fireball', 'spell'],
    ['Breath Weapon', 'action'],
    ['Wild Shape', 'bonus-action'],
    ['Uncanny Dodge', 'reaction'],
    ['Darkvision', 'passive'],
  ];
  const borders = new Set();
  for (const [name, type] of types) {
    await shoot(page, name, `${type}-front`);
    await shoot(page, name, `${type}-back`, { back: true });
    await shoot(page, name, `${type}-front`); // leaves it on the front again
    borders.add(await card(page, name).evaluate((el) => getComputedStyle(el).borderTopColor));
  }
  check(borders.size === 5, `five distinct border colours: ${[...borders].join(' ')}`);
  await shoot(page, 'Branding Smite', 'tag-2014-front');
  await shoot(page, 'Grandmother’s Lucky Coin', 'tag-custom-front');
  await shoot(page, 'Wish', 'long-wish-back', { back: true });
  await shoot(page, 'Teleport', 'table-teleport-back', { back: true });

  // Keyboard: Enter and Space on the native button flip the card; focus stays on it.
  const shield = card(page, 'Shield').getByRole('button', { name: 'Shield', exact: true });
  await shield.focus();
  await page.keyboard.press('Enter');
  check((await shield.getAttribute('aria-expanded')) === 'true', 'Enter flips to the back');
  await page.keyboard.press('Space');
  check((await shield.getAttribute('aria-expanded')) === 'false', 'Space flips to the front');
  check(await shield.evaluate((el) => el === document.activeElement), 'focus stays on the card button');
  await shield.focus();
  await card(page, 'Shield').screenshot({ path: `${outDir}focus-ring.png` });
  await context.close();

  // 360px: smallest common phone width. No sideways page scroll, body text ≥ 16px.
  const small = await openPreview(360);
  await small.page.getByRole('button', { name: 'Backs' }).click();
  await small.page.waitForTimeout(450);
  const m = await small.page.evaluate(() => {
    const sizes = [...document.querySelectorAll('.card p, .card li, .card td, .card th, .card dd, .card dt')].map(
      (el) => parseFloat(getComputedStyle(el).fontSize),
    );
    return { scrollWidth: document.documentElement.scrollWidth, minFont: Math.min(...sizes), n: sizes.length };
  });
  check(m.scrollWidth <= 360, `no sideways page scroll at 360px (scrollWidth ${m.scrollWidth})`);
  check(m.minFont >= 16, `smallest card text is ${m.minFont}px (≥ 16px) across ${m.n} elements`);
  await small.page.screenshot({ path: `${outDir}preview-360-backs.png` });
  await small.page.getByRole('button', { name: 'Fronts' }).click();
  await small.page.screenshot({ path: `${outDir}preview-360-fronts.png` });
  await shoot(small.page, 'Teleport', 'table-teleport-back-360', { back: true });
  await small.context.close();
} finally {
  await browser.close();
  server.httpServer.close();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log(`\nScreenshots saved to ${outDir}`);
