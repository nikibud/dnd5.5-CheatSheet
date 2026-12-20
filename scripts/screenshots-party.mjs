// Visual check of #31 (Firebase connection) in real Chrome, plus screenshots.
// Usage (needs Java 21+ for the emulator; no Firebase login):
//   npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-party.mjs"
// Builds the app three ways and checks each at 390px (and 360px for sideways scroll):
//   - default (committed config): no Firebase request on app start; Home shows "Parties"
//   - VITE_PARTY=off (no config): no party UI anywhere, the app is as before
//   - pointed at the local emulator: Parties › "Test connection" signs in anonymously and reads
//     Firestore (the panel moved from Settings to Parties in #32)
// Saves compressed PNGs to docs/screenshots/issue-31/ (or SCREENSHOT_DIR). Set CHROME_PATH for another browser.
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import sharp from 'sharp';
import { mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const outDir = process.env.SCREENSHOT_DIR ?? `${root}docs/screenshots/issue-31/`;
await mkdir(outDir, { recursive: true });
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ executablePath });
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};
const save = async (page, file) => {
  const buf = await page.screenshot({ animations: 'disabled', fullPage: true });
  await sharp(buf).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(`${outDir}${file}.png`);
};
async function noSideScroll(page, label) {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(100);
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= 360, `${label}: no sideways scroll at 360px (scrollWidth ${w})`);
  await page.setViewportSize({ width: 390, height: 844 });
}

const VARS = ['VITE_PARTY', 'VITE_FIREBASE_EMULATOR', 'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID'];
async function variant(name, env, port, run) {
  for (const v of VARS) delete process.env[v];
  Object.assign(process.env, env);
  const outDirBuild = `${root}.cache/party-${name}`;
  await rm(outDirBuild, { recursive: true, force: true });
  await build({ root, logLevel: 'warn', build: { outDir: outDirBuild, emptyOutDir: true } });
  const server = await preview({ root, build: { outDir: outDirBuild }, preview: { port, strictPort: true } });
  const base = server.resolvedUrls.local[0];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  const firebaseRequests = [];
  page.on('request', (r) => {
    if (/googleapis|firebase|127\.0\.0\.1:(8080|9099)/.test(r.url())) firebaseRequests.push(r.url());
  });
  page.on('pageerror', (e) => failures.push(`${name}: page error: ${e.message}`));
  try {
    await run(page, base, firebaseRequests);
  } finally {
    await context.close();
    await new Promise((r) => server.httpServer.close(r));
  }
}

const openSettings = async (page, base) => {
  await page.goto(`${base}#/settings`);
  await page.getByRole('heading', { name: 'DM master PIN', level: 1 }).waitFor();
};

try {
  await variant('default', {}, 4191, async (page, base, requests) => {
    await page.goto(`${base}#/`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.waitForTimeout(1500);
    check(requests.length === 0, `with config: no Firebase request on app start (${requests.length})`);
    await save(page, 'with-config-home');
    check(await page.getByRole('link', { name: /Parties/ }).isVisible(), 'with config: Home shows "Parties"');
    await openSettings(page, base);
    await page.waitForTimeout(500);
    check(requests.length === 0, 'with config: opening Settings does not connect either');
    await save(page, 'with-config-settings');
    await noSideScroll(page, 'with config: Settings');
  });

  await variant('off', { VITE_PARTY: 'off' }, 4192, async (page, base, requests) => {
    await page.goto(`${base}#/`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    check((await page.getByRole('link', { name: /Parties/ }).count()) === 0, 'no config: no Parties on Home');
    await save(page, 'no-config-home');
    await openSettings(page, base);
    await page.waitForTimeout(500);
    check((await page.getByText('Party play').count()) === 0, 'no config: no party UI in Settings');
    check(requests.length === 0, 'no config: no Firebase request');
    await save(page, 'no-config-settings');
    await noSideScroll(page, 'no config: Settings');
  });

  if (process.env.FIRESTORE_EMULATOR_HOST) {
    await variant(
      'emulator',
      {
        VITE_FIREBASE_EMULATOR: process.env.FIRESTORE_EMULATOR_HOST,
        VITE_FIREBASE_API_KEY: 'demo-key',
        VITE_FIREBASE_AUTH_DOMAIN: 'demo-dnd55.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'demo-dnd55',
        VITE_FIREBASE_APP_ID: '1:1:web:1',
      },
      4193,
      async (page, base, requests) => {
        await openSettings(page, base);
        await page.waitForTimeout(500);
        check(requests.length === 0, 'emulator: nothing connects before a party screen opens');
        await page.goto(`${base}#/parties`);
        await page.getByRole('button', { name: 'Test connection' }).click();
        await page.getByRole('status').filter({ hasText: 'Connected' }).waitFor({ timeout: 20000 });
        check(requests.some((u) => u.includes(':9099')), 'emulator: signed in anonymously on first use');
        check(requests.some((u) => u.includes(':8080')), 'emulator: read Firestore through the rules');
        await page.getByRole('heading', { name: 'Party play (online)' }).scrollIntoViewIfNeeded();
        await save(page, 'emulator-test-connection');
        await noSideScroll(page, 'emulator: Settings after the check');
      },
    );
  } else {
    console.log('(skipped the emulator check: run under firebase emulators:exec)');
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(`\n${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nAll checks passed.');
