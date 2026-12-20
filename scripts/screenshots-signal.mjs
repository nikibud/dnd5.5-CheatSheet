// Real-flow check of #37 ("No signal · changes will sync") in Chrome against the Firestore +
// Auth emulators, plus screenshots. Usage (Java 21+, no Firebase login):
//   npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-signal.mjs"
// Two browser contexts are two devices: the DM's phone creates a party; the player's phone
// holds a level 5 Druid. Playwright's setOffline() is airplane mode (it also cuts localhost, so
// the emulator too). Checks:
//   1. outside a party, offline: no banner;
//   2. in a party, online and synced: no banner;
//   3. offline: the banner shows within a few seconds on the character page; damage taken then
//      is kept; the banner also shows on the party table (player and DM);
//   4. signal back: the change reaches the server and the banner goes away on both screens.
// Saves compressed PNGs (390px wide) to docs/screenshots/issue-37/ and checks 360px for
// sideways scroll. Set CHROME_PATH for another browser.
import { chromium } from "playwright";
import { build, preview } from "vite";
import sharp from "sharp";
import { mkdir, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";

const EMU = process.env.FIRESTORE_EMULATOR_HOST;
if (!EMU) {
  console.error(
    'Run under: npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-signal.mjs"',
  );
  process.exit(1);
}
const PROJECT = "demo-dnd55";
const root = new URL("../", import.meta.url).pathname;
const outDir =
  process.env.SCREENSHOT_DIR ?? `${root}docs/screenshots/issue-37/`;
await mkdir(outDir, { recursive: true });
const executablePath =
  process.env.CHROME_PATH ??
  (existsSync("/usr/bin/google-chrome")
    ? "/usr/bin/google-chrome"
    : "/opt/pw-browsers/chromium");

const { makeRulesData } = await import(`${root}src/character/rules.ts`);
const { druid5 } = await import(`${root}src/character/testCharacters.ts`);
const { hashPin } = await import(`${root}src/character/pin.ts`);
const json = async (f) =>
  JSON.parse(await readFile(`${root}public/data/${f}.json`, "utf8"));
const data = makeRulesData(
  await json("rules"),
  await Promise.all(
    ["spells", "class-features", "species", "backgrounds", "feats"].map(
      async (f) => (await json(f)).cards,
    ),
  ),
);
const PIN = "2468";
const health = {
  maxHp: 31,
  hp: 31,
  tempHp: 0,
  deathSaves: { successes: 0, failures: 0 },
  conditions: [],
  exhaustion: 0,
};
const record = {
  ...druid5(data),
  pin: await hashPin(PIN),
  health,
  resources: {},
};

const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? "✓" : "✗"} ${msg}`);
  if (!ok) failures.push(msg);
};
const hpPanel = (page) => page.getByRole("region", { name: "Hit Points" });
const hpText = (page) =>
  hpPanel(page).locator(".hp-numbers .visually-hidden").textContent();
const partyPanel = (page) => page.getByRole("region", { name: "Party" });

async function shot(page, file, locator) {
  await page.waitForTimeout(200);
  if (locator) {
    const box = await locator.boundingBox();
    const y = box.y + (await page.evaluate(() => window.scrollY));
    await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, y - 90));
    await page.waitForTimeout(150);
  }
  const buf = await page.screenshot({ animations: "disabled" });
  await sharp(buf)
    .png({ palette: true, quality: 85, compressionLevel: 9 })
    .toFile(`${outDir}${file}.png`);
}
async function noSideScroll(page, label) {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(100);
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= 360, `${label}: no sideways scroll at 360px (scrollWidth ${w})`);
  await page.setViewportSize({ width: 390, height: 844 });
}

/** Firestore REST as the emulator's admin ("Bearer owner" bypasses the rules). */
const docUrl = (path) =>
  `http://${EMU}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`;
async function adminGet(path) {
  const r = await fetch(docUrl(path), {
    headers: { Authorization: "Bearer owner" },
  });
  return r.status === 404 ? null : r.json();
}
const serverHp = async (path) =>
  Number(
    (await adminGet(path))?.fields?.hp?.mapValue?.fields?.current?.integerValue,
  );

/** Waits until fn() is truthy; returns the milliseconds it took (or Infinity). */
async function timeUntil(fn, max = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < max) {
    if (await fn().catch(() => false)) return Date.now() - t0;
    await new Promise((r) => setTimeout(r, 50));
  }
  return Infinity;
}

// ---- build pointed at the emulator ---------------------------------------------------------
Object.assign(process.env, {
  VITE_FIREBASE_EMULATOR: EMU,
  VITE_FIREBASE_API_KEY: "demo-key",
  VITE_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
  VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: "1:1:web:1",
});
const outBuild = `${root}.cache/signal-emulator`;
await rm(outBuild, { recursive: true, force: true });
await build({
  root,
  logLevel: "warn",
  build: { outDir: outBuild, emptyOutDir: true },
});
const server = await preview({
  root,
  build: { outDir: outBuild },
  preview: { port: 4197, strictPort: true },
});
const base = server.resolvedUrls.local[0];

const browser = await chromium.launch({ executablePath });
async function device(name, serviceWorkers = "block") {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers,
  });
  const watch = (page) => {
    page.on("pageerror", (e) =>
      failures.push(`${name}: page error: ${e.message}`),
    );
  };
  const page = await context.newPage();
  watch(page);
  return { context, page, watch };
}

async function storeCharacter(page, r) {
  await page.evaluate(
    (r) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("dnd55", 1);
        req.onupgradeneeded = () => {
          const store = req.result.createObjectStore("characters", {
            keyPath: "id",
          });
          store.createIndex("nameKey", "nameKey", { unique: true });
        };
        req.onsuccess = () => {
          const tx = req.result.transaction("characters", "readwrite");
          tx.objectStore("characters").put(r);
          tx.oncomplete = () => (req.result.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    r,
  );
}
async function openCharacter(page) {
  await page.goto(`${base}#/`);
  await page.getByRole("link", { name: /Mira Thornbloom/ }).click();
  await page.getByLabel(/^Enter .*PIN$/).fill(PIN);
  await page.getByRole("tablist", { name: "Character sections" }).waitFor();
}

const NO_SIGNAL = "No signal · changes will sync";
const banner = (page) =>
  page.locator(".signal-banner--shown", { hasText: NO_SIGNAL });
const bannerShown = async (page) =>
  (await banner(page).count()) > 0 && (await banner(page).isVisible());

/** Top of the page (where the banner is), then a screenshot. */
async function topShot(page, file) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, file);
}

try {
  // DM's phone: create the party and stay on it.
  const dm = await device("dm");
  await dm.page.goto(`${base}#/parties`);
  await dm.page.getByLabel("Party name").fill("Friday group");
  await dm.page.getByRole("button", { name: "Create party" }).click();
  await dm.page.getByText("Party created").waitFor({ timeout: 20000 });
  const joinCode = (
    await dm.page
      .locator(".party-code", {
        has: dm.page.getByText("Join code", { exact: true }),
      })
      .locator("code")
      .textContent()
  ).trim();
  const partyId = decodeURIComponent(dm.page.url().split("#/party/")[1]);
  const memberPath = `parties/${partyId}/members/${record.id}`;

  // Player's phone.
  const player = await device("player");
  const page = player.page;
  await page.goto(`${base}#/`);
  await page.getByRole("heading", { level: 1 }).waitFor();
  await storeCharacter(page, record);
  await page.reload();
  await openCharacter(page);

  // 1. Outside a party: no banner, even with no signal.
  await player.context.setOffline(true);
  await page.waitForTimeout(4000);
  check(!(await bannerShown(page)), "outside a party, offline: no banner");
  await topShot(page, "1-no-party-offline");
  await player.context.setOffline(false);
  await page.waitForTimeout(500);

  // 2. Join; online and synced: no banner.
  await partyPanel(page).getByRole("button", { name: "Join party" }).click();
  await partyPanel(page).getByLabel("Join code").fill(joinCode);
  await partyPanel(page)
    .getByRole("button", { name: "Join", exact: true })
    .click();
  await partyPanel(page)
    .getByRole("link", { name: "Party table" })
    .waitFor({ timeout: 20000 });
  await hpPanel(page).getByRole("textbox", { name: "Amount of HP" }).fill("3");
  await hpPanel(page)
    .getByRole("button", { name: "Damage", exact: true })
    .click();
  await page.waitForTimeout(4500);
  check(
    !(await bannerShown(page)),
    "in a party, online, a change synced at once: no banner (no flash on normal writes)",
  );
  check(
    (await serverHp(memberPath)) === 28,
    "online change reached the server (28)",
  );
  await topShot(page, "2-in-party-online");

  // 3. Airplane mode.
  await player.context.setOffline(true);
  const tShow = await timeUntil(() => bannerShown(page));
  check(
    tShow < 5000,
    `offline: the banner shows on the character page in ${tShow} ms (within a few seconds)`,
  );
  check(
    (await banner(page).getAttribute("role")) === "status" &&
      (await banner(page).getAttribute("aria-live")) === "polite",
    "banner is a polite status",
  );
  await hpPanel(page).getByRole("textbox", { name: "Amount of HP" }).fill("7");
  await hpPanel(page)
    .getByRole("button", { name: "Damage", exact: true })
    .click();
  check(
    (await hpText(page)).startsWith("21 of 31 HP"),
    "offline: damage works on the phone (21/31)",
  );
  check(
    (await serverHp(memberPath)) === 28,
    "offline: the server still has 28",
  );
  // The banner covers no buttons: the Back link sits below it.
  await page.evaluate(() => window.scrollTo(0, 0));
  const bb = await banner(page).boundingBox();
  const back = await page.locator(".screen-header .back").boundingBox();
  check(
    back.y >= bb.y + bb.height - 1,
    `banner covers nothing at the top (banner ends ${Math.round(bb.y + bb.height)}px, Back starts ${Math.round(back.y)}px)`,
  );
  await topShot(page, "3-character-offline");
  await shot(page, "3b-character-offline-hp", hpPanel(page));
  await noSideScroll(page, "character page with the banner");

  // Party table while offline (the player's own phone).
  await partyPanel(page).getByRole("link", { name: "Party table" }).click();
  await page
    .getByRole("heading", { name: "At the table" })
    .waitFor({ timeout: 10000 });
  const tTable = await timeUntil(() => bannerShown(page));
  check(
    tTable < 5000,
    `offline: the banner shows on the party table in ${tTable} ms`,
  );
  await topShot(page, "4-party-table-offline");
  await noSideScroll(page, "party table with the banner");

  // The DM loses signal too: banner on the DM's table.
  await dm.context.setOffline(true);
  const tDm = await timeUntil(() => bannerShown(dm.page));
  check(tDm < 5000, `DM offline: banner on the DM's party table in ${tDm} ms`);
  await topShot(dm.page, "5-dm-table-offline");
  await dm.context.setOffline(false);
  const tDmGone = await timeUntil(
    () => bannerShown(dm.page).then((s) => !s),
    20000,
  );
  check(tDmGone < 20000, `DM back online: banner gone in ${tDmGone} ms`);

  // 4. Signal back: the change syncs and the banner goes away.
  await player.context.setOffline(false);
  const tSync = await timeUntil(
    async () => (await serverHp(memberPath)) === 21,
    20000,
  );
  check(
    tSync < 20000,
    `signal back: the offline change reached the party in ${tSync} ms`,
  );
  const tGone = await timeUntil(() => bannerShown(page).then((s) => !s), 20000);
  check(
    tGone < 20000,
    `signal back: banner gone from the party table in ${tGone} ms`,
  );
  await dm.page.getByText("21/31 HP").first().waitFor({ timeout: 10000 });
  await topShot(page, "6-party-table-reconnected");
  await topShot(dm.page, "7-dm-table-reconnected");
  await page.goBack();
  await hpPanel(page).waitFor();
  await page.waitForTimeout(4000);
  check(
    !(await bannerShown(page)),
    "back on the character page, online and synced: no banner",
  );
  check(
    (await hpText(page)).startsWith("21 of 31 HP"),
    "character page still 21/31",
  );
  await topShot(page, "8-character-reconnected");

  // Side by side, for the PR.
  for (const [file, left, right] of [
    ["side-by-side-offline", "3-character-offline", "4-party-table-offline"],
    [
      "side-by-side-reconnected",
      "8-character-reconnected",
      "6-party-table-reconnected",
    ],
  ]) {
    const [a, b] = await Promise.all(
      [left, right].map((f) =>
        sharp(`${outDir}${f}.png`).resize(390).toBuffer(),
      ),
    );
    await sharp({
      create: { width: 796, height: 844, channels: 3, background: "#3b2a1a" },
    })
      .composite([
        { input: a, left: 0, top: 0 },
        { input: b, left: 406, top: 0 },
      ])
      .png({ palette: true, quality: 85, compressionLevel: 9 })
      .toFile(`${outDir}${file}.png`);
  }
} catch (e) {
  failures.push(String(e?.stack ?? e));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (failures.length) {
  console.error(`\n${failures.length} problem(s):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\nScreenshots in ${outDir}`);
