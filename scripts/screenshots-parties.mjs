// Real-flow check of #32 (Parties: create, list, join code, DM code) in Chrome against the
// Firestore + Auth emulators, plus screenshots. Usage (Java 21+, no Firebase login):
//   npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-parties.mjs"
// Two browser contexts are two devices (each its own anonymous user): the DM's phone and the
// DM's tablet. A third "player" joins from Node with the Firebase SDK (the join UI is #33), so
// the DM sees a character at the table and deleting the party can be checked to remove it.
// Saves compressed PNGs (390px wide) to docs/screenshots/issue-32/ and checks 360px for
// sideways scroll. Set CHROME_PATH for another browser.
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import sharp from 'sharp';
import { mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import {
  arrayUnion,
  connectFirestoreEmulator,
  doc,
  getDoc,
  initializeFirestore,
  memoryLocalCache,
  serverTimestamp,
  terminate,
  writeBatch,
} from 'firebase/firestore';

const EMU = process.env.FIRESTORE_EMULATOR_HOST;
if (!EMU) {
  console.error('Run under: npx firebase emulators:exec --only firestore,auth --project demo-dnd55 "node scripts/screenshots-parties.mjs"');
  process.exit(1);
}
const AUTH_EMU = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const PROJECT = 'demo-dnd55';
const root = new URL('../', import.meta.url).pathname;
const outDir = process.env.SCREENSHOT_DIR ?? `${root}docs/screenshots/issue-32/`;
await mkdir(outDir, { recursive: true });
const executablePath =
  process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/opt/pw-browsers/chromium');

const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};
const save = async (page, file) => {
  await page.waitForTimeout(150);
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

/** Firestore REST as the emulator's admin ("Bearer owner" bypasses the rules). */
async function adminGet(path) {
  const r = await fetch(`http://${EMU}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, {
    headers: { Authorization: 'Bearer owner' },
  });
  return r.json();
}

// ---- build pointed at the emulator ---------------------------------------------------------
Object.assign(process.env, {
  VITE_FIREBASE_EMULATOR: EMU,
  VITE_FIREBASE_API_KEY: 'demo-key',
  VITE_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
  VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_APP_ID: '1:1:web:1',
});
const outBuild = `${root}.cache/parties-emulator`;
await rm(outBuild, { recursive: true, force: true });
await build({ root, logLevel: 'warn', build: { outDir: outBuild, emptyOutDir: true } });
const server = await preview({ root, build: { outDir: outBuild }, preview: { port: 4194, strictPort: true } });
const base = server.resolvedUrls.local[0];

const browser = await chromium.launch({ executablePath });
async function device(name) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => failures.push(`${name}: page error: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && console.log(`  [${name} console] ${m.text()}`));
  return { context, page };
}

/** A player device joining from Node (what #33's Join party will do). */
async function playerJoins(partyId, joinCode) {
  const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT, appId: '1:1:web:1' }, 'player');
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_EMU}`, { disableWarnings: true });
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  const [host, port] = EMU.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  const { user } = await signInAnonymously(auth);
  const lookup = await getDoc(doc(db, 'joinCodes', joinCode));
  if (lookup.data()?.partyId !== partyId) throw new Error('join code lookup failed');
  const b = writeBatch(db);
  b.update(doc(db, 'parties', partyId), { memberUids: arrayUnion(user.uid) });
  b.set(doc(db, 'parties', partyId, 'members', 'char-boris'), {
    ownerUid: user.uid,
    name: 'Boris',
    speciesId: 'species-dwarf',
    classId: 'fighter',
    subclassId: null,
    level: 3,
    hp: { current: 31, max: 31, temp: 0 },
    deathSaves: { successes: 0, failures: 0 },
    conditions: [],
    exhaustion: 0,
    slotsSpent: {},
    resourcesSpent: {},
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
  });
  await b.commit();
  // Players can't read the DM code.
  let dmCodeHidden = false;
  try {
    await getDoc(doc(db, 'parties', partyId, 'private', 'dm'));
  } catch (e) {
    dmCodeHidden = e.code === 'permission-denied';
  }
  check(dmCodeHidden, 'player: cannot read the DM code');
  await terminate(db);
}

const codeText = async (page, label) =>
  (await page.locator('.party-code', { has: page.getByText(label, { exact: true }) }).locator('code').textContent()).trim();

try {
  const phone = await device('phone');
  const tablet = await device('tablet');
  const { page } = phone;

  // Home › Parties
  await page.goto(`${base}#/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  check(await page.getByRole('link', { name: /Parties/ }).isVisible(), 'Home shows "Parties"');
  await save(page, 'home-parties-entry');
  await page.getByRole('link', { name: /Parties/ }).click();
  await page.getByRole('heading', { name: 'Parties', level: 1 }).waitFor();
  await page.getByText('No parties yet').waitFor({ timeout: 20000 });
  await save(page, 'parties-empty');
  await noSideScroll(page, 'Parties (empty)');

  // Create party
  await page.getByLabel('Party name').fill('Friday group');
  await page.getByRole('button', { name: 'Create party' }).click();
  await page.getByText('Party created').waitFor({ timeout: 20000 });
  check((await page.getByRole('heading', { level: 1 }).textContent()) === 'Friday group', 'create: lands on the party');
  const joinCode = await codeText(page, 'Join code');
  const dmCode = (await codeText(page, 'DM code')).replace('-', '');
  check(/^[A-HJ-NP-Z2-9]{6}$/.test(joinCode), `create: 6-letter join code, no look-alikes (${joinCode})`);
  check(/^[A-HJ-NP-Z2-9]{10}$/.test(dmCode), `create: DM code shown (${dmCode})`);
  const partyId = decodeURIComponent(page.url().split('#/party/')[1]);
  await page.getByRole('button', { name: 'Copy join code' }).click();
  await page.getByText('Join code copied.').waitFor();
  check((await page.evaluate(() => navigator.clipboard.readText())) === joinCode, 'Copy puts the join code on the clipboard');
  await page.getByRole('button', { name: 'Copy dm code' }).click();
  check((await page.evaluate(() => navigator.clipboard.readText())) === dmCode, 'Copy puts the DM code on the clipboard');
  await page.getByRole('button', { name: 'Copy join code' }).click();
  await save(page, 'create-party-codes');
  await noSideScroll(page, 'Party (just created)');

  // A second party, then the list
  await page.getByRole('link', { name: 'Back to Parties' }).click();
  await page.getByRole('heading', { name: 'Parties', level: 1 }).waitFor();
  await page.getByLabel('Party name').fill('Sunday one-shot');
  await page.getByRole('button', { name: 'Create party' }).click();
  await page.getByText('Party created').waitFor({ timeout: 20000 });
  await page.getByRole('link', { name: 'Back to Parties' }).click();
  await page.getByRole('link', { name: /Friday group/ }).waitFor();
  const names = await page.locator('.party-list-item strong').allTextContents();
  check(names.join('|') === 'Sunday one-shot|Friday group', `list: both parties, newest first (${names.join(', ')})`);
  await save(page, 'parties-list');
  await noSideScroll(page, 'Parties list');

  // Player joins (Node), DM sees them at the table
  await playerJoins(partyId, joinCode);
  await page.getByRole('link', { name: /Friday group/ }).click();
  await page.getByText('1 of 8 characters').waitFor({ timeout: 10000 });
  check(await page.getByText('Boris').isVisible(), 'party: the joined character is listed');
  check(!(await page.getByText('Party created').isVisible()), 'party: "Party created" is shown only once');
  await save(page, 'party-dm-view');

  // Tablet: wrong DM code, then the right one
  const t = tablet.page;
  await t.goto(`${base}#/parties`);
  await t.getByText('No parties yet').waitFor({ timeout: 20000 });
  await t.getByLabel('DM code').fill('ZZZZZ-99999');
  await t.getByRole('button', { name: 'Become DM' }).click();
  await t.getByRole('alert').filter({ hasText: "doesn't match any party" }).waitFor({ timeout: 10000 });
  check(t.url().endsWith('#/parties'), 'wrong DM code: stays on Parties');
  await t.getByRole('heading', { name: 'I’m the DM' }).scrollIntoViewIfNeeded();
  await save(t, 'dm-code-wrong');
  await noSideScroll(t, 'Wrong DM code');
  const partyDoc = await adminGet(`parties/${partyId}`);
  check(partyDoc.fields.dmUids.arrayValue.values.length === 1, 'wrong DM code: changes nothing (still one DM)');

  await t.getByLabel('DM code').fill(dmCode.toLowerCase());
  await t.getByRole('button', { name: 'Become DM' }).click();
  await t.getByText('This device is now a DM of Friday group').waitFor({ timeout: 10000 });
  check(await t.getByText('You’re the DM').isVisible(), 'tablet: is a DM now');
  check((await codeText(t, 'DM code')).replace('-', '') === dmCode, 'tablet: can read the DM code');
  await save(t, 'dm-code-claimed');
  await t.getByRole('link', { name: 'Back to Parties' }).click();
  await t.getByRole('link', { name: /Friday group/ }).waitFor();
  check((await t.locator('.party-list-item').count()) === 1, "tablet: lists only the party it's a DM of");

  // Rename on the tablet shows live on the phone
  await t.getByRole('link', { name: /Friday group/ }).click();
  await t.getByRole('heading', { name: 'Manage party' }).waitFor();
  await t.getByLabel('Party name').fill('Friday night group');
  await t.getByRole('button', { name: 'Rename' }).click();
  await page.getByRole('heading', { level: 1, name: 'Friday night group' }).waitFor({ timeout: 5000 });
  check(true, 'rename on the tablet shows on the phone');

  // Offline: Create party says it needs a connection
  await page.getByRole('link', { name: 'Back to Parties' }).click();
  await page.getByRole('heading', { name: 'Parties', level: 1 }).waitFor();
  await page.getByRole('link', { name: /Friday night group/ }).waitFor();
  await phone.context.setOffline(true);
  await page.getByLabel('Party name').fill('Offline party');
  await page.getByRole('button', { name: 'Create party' }).click();
  await page.getByRole('alert').filter({ hasText: 'Creating a party needs a connection' }).waitFor();
  check(await page.getByText('You’re offline. Your parties still open').isVisible(), 'offline: notice at the top');
  await save(page, 'create-offline');
  await phone.context.setOffline(false);
  await page.waitForTimeout(500);

  // Delete (phone), tablet sees "closed", member data and codes are gone
  await page.getByRole('link', { name: /Friday night group/ }).click();
  await page.getByRole('button', { name: 'Delete party' }).click();
  await page.getByRole('heading', { name: 'Delete Friday night group?' }).waitFor();
  await save(page, 'delete-confirm');
  await noSideScroll(page, 'Delete confirmation');
  await page.getByRole('button', { name: 'Yes, delete' }).click();
  await page.getByText('Deleted Friday night group.').waitFor({ timeout: 20000 });
  check((await page.locator('.party-list-item').count()) === 1, 'after delete: one party left in the list');
  await save(page, 'after-delete');
  await t.getByText('This party was closed').waitFor({ timeout: 10000 });
  check(true, 'tablet: shows "This party was closed"');
  const member = await adminGet(`parties/${partyId}/members/char-boris`);
  check(member.error?.code === 404, "delete: the member's online numbers are gone");
  const jc = await adminGet(`joinCodes/${joinCode}`);
  const dc = await adminGet(`dmCodes/${dmCode}`);
  check(jc.error?.code === 404 && dc.error?.code === 404, 'delete: join code and DM code are gone');

  await phone.context.close();
  await tablet.context.close();
} catch (e) {
  for (const ctx of browser.contexts()) for (const p of ctx.pages()) console.error(`--- ${p.url()}\n${(await p.locator('main').innerText({ timeout: 2000 }).catch(() => '')).slice(0, 1500)}`);
  throw e;
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
if (failures.length) {
  console.error(`\n${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nAll checks passed.');
process.exit(0);
