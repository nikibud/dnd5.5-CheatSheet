// Visual check of source tags and spell-name aliases (#60).
// Usage: npm run build && node scripts/screenshots-source-tags.mjs
//   - Card preview: the "2022" and "Playtest" sample cards next to a real 2014 fallback card
//   - Library: search "Bigby" finds Arcane Hand (alias "Bigby's Hand")
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
//   - saves compressed PNGs to docs/screenshots/issue-60/
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = `${root}docs/screenshots/issue-60/`;
await mkdir(outDir, { recursive: true });

const server = await preview({ preview: { port: 4186, strictPort: true } });
const base = server.resolvedUrls.local[0];
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};
const save = async (file, loc) => {
  const buf = await (loc ?? page).screenshot({ animations: 'disabled' });
  await sharp(buf).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}.png`);
};

await page.goto(`${base}#/cards-preview`);
const tags = page.locator('[data-preview="source-tags"]');
await tags.locator('.card').first().waitFor();
await page.waitForTimeout(300);
for (const t of ['2014 rules', '2022', 'Playtest']) {
  check((await tags.locator('.card-tag', { hasText: new RegExp(`^${t}$`) }).count()) === 1, `tag "${t}" shown`);
}
await tags.scrollIntoViewIfNeeded();
await save('source-tags', tags);

await page.goto(`${base}#/library`);
const search = page.getByRole('searchbox');
await search.waitFor();
await search.fill('Bigby');
await page.waitForTimeout(300);
check((await page.getByText('Arcane Hand').count()) > 0, '"Bigby" finds Arcane Hand');
await save('library-bigby');

await browser.close();
await server.httpServer.close();
if (failures.length) {
  console.error(`${failures.length} check(s) failed`);
  process.exit(1);
}
