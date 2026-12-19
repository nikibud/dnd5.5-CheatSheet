// End-to-end check of the built PWA in headless Chromium, plus screenshots.
// Usage: npm run build && npm run screenshots
//   - serves dist/ with `vite preview`
//   - checks Chrome reports the app as installable (manifest + icons + SW)
//   - waits for the service worker, goes offline, reloads and checks the app still renders
//   - saves PNGs at phone width (390px) to docs/screenshots/issue-1/
// Set CHROME_PATH to use a specific Chromium/Chrome binary.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';

const outDir = new URL('../docs/screenshots/issue-1/', import.meta.url).pathname;
await mkdir(outDir, { recursive: true });

const server = await preview({ preview: { port: 4173, strictPort: true } });
const base = server.resolvedUrls.local[0]; // http://localhost:4173/dnd5.5-CheatSheet/
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);

// A persistent (non-incognito) profile, otherwise Chrome refuses to report the app as installable.
const profileDir = await mkdtemp(join(tmpdir(), 'pwa-check-'));
const context = await chromium.launchPersistentContext(profileDir, {
  executablePath,
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = context.pages()[0] ?? (await context.newPage());
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

try {
  await page.goto(base);
  await page.getByRole('link', { name: /Library/ }).waitFor();

  // Wait until the service worker has installed (precache done) and controls the page.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
  check(controlled, 'service worker installed and controlling the page');

  const cdp = await context.newCDPSession(page);
  const { installabilityErrors: errors } = await cdp.send('Page.getInstallabilityErrors');
  check(errors.length === 0, `Chrome installability errors: ${JSON.stringify(errors)}`);
  const manifest = await cdp.send('Page.getAppManifest');
  check(manifest.errors.length === 0, `manifest parse errors: ${JSON.stringify(manifest.errors)}`);

  const appleIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  const iconRes = await page.request.get(new URL(appleIcon, base).href);
  check(iconRes.ok(), `apple-touch-icon ${appleIcon} is served`);

  await page.getByText('Ready to use without internet').waitFor();
  await page.screenshot({ path: `${outDir}home.png`, fullPage: true });

  // What the home-screen icon looks like (manifest icons + iOS apple-touch-icon).
  const icons = await context.newPage();
  await icons.setViewportSize({ width: 390, height: 300 });
  await icons.goto(`${base}manifest.webmanifest`);
  await icons.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;font:16px system-ui;background:#1d2b3a;color:#fff;
      display:flex;gap:28px;justify-content:center;align-items:center;height:300px">
    <figure style="margin:0;text-align:center"><img src="${base}apple-touch-icon-180x180.png"
      width="88" height="88" style="border-radius:20px"><figcaption>iPhone</figcaption></figure>
    <figure style="margin:0;text-align:center"><img src="${base}maskable-icon-512x512.png"
      width="88" height="88" style="border-radius:50%"><figcaption>Android</figcaption></figure>
    <figure style="margin:0;text-align:center"><img src="${base}pwa-192x192.png"
      width="88" height="88"><figcaption>Desktop</figcaption></figure></body>`);
  await icons.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
  await icons.screenshot({ path: `${outDir}home-screen-icons.png` });
  await icons.close();

  await page.getByRole('link', { name: /About/ }).click();
  await page.getByRole('heading', { name: 'About' }).waitFor();
  await page.screenshot({ path: `${outDir}about.png`, fullPage: true });

  await page.goto(`${base}#/library`);
  await page.getByRole('heading', { name: 'Library' }).waitFor();
  await page.screenshot({ path: `${outDir}library-placeholder.png` });

  // Airplane mode: no network at all, then a cold reload of the start URL.
  await context.setOffline(true);
  // Playwright blocks requests, but headless Chrome may still report navigator.onLine = true;
  // emulate the network state on the page target too so the app sees airplane mode.
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  });
  await page.goto(base);
  await page.reload();
  const offlineOk = await page
    .getByRole('heading', { name: 'D&D 5.5 Cheat Sheet' })
    .waitFor({ timeout: 5000 })
    .then(() => true, () => false);
  check(offlineOk, 'app loads from cache with the network offline');
  const badge = await page
    .getByText('Offline', { exact: true })
    .waitFor({ timeout: 5000 })
    .then(() => true, () => false);
  check(badge, 'Home shows the Offline badge (navigator.onLine = false)');
  await page.screenshot({ path: `${outDir}offline-home.png`, fullPage: true });

  await page.goto(`${base}#/about`);
  const offlineAbout = await page
    .getByRole('heading', { name: 'About' })
    .waitFor({ timeout: 5000 })
    .then(() => true, () => false);
  check(offlineAbout, 'About screen works offline');
} finally {
  await context.close();
  await rm(profileDir, { recursive: true, force: true });
  await server.close();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
