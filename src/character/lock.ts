// Who is unlocked right now, the DM master PIN, and the wrong-PIN pause (#7).
// - Unlocked characters are remembered in sessionStorage: a reload doesn't ask again, but
//   closing the tab/app (or pressing "Lock") does.
// - The master PIN is device-wide and kept (hashed) in localStorage, so it never travels in a
//   character export and is separate from the character database.
// - After 5 wrong PINs in a row the PIN box pauses for 30 seconds (per character, this tab).
import type { PinHash } from './schema.ts';
import { PIN_ALGORITHM, hashPin, verifyPin } from './pin.ts';

const UNLOCKED_KEY = 'dnd55.unlocked';
const MASTER_KEY = 'dnd55.masterPin';
const ATTEMPTS_KEY = 'dnd55.pinAttempts';

export const MAX_WRONG_TRIES = 5;
export const WAIT_SECONDS = 30;

function readJson<T>(storage: Storage | undefined, key: string, fallback: T): T {
  try {
    const raw = storage?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage: Storage | undefined, key: string, value: unknown): void {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked (private mode): the lock just asks again next time.
  }
}

const session = () => (typeof sessionStorage === 'undefined' ? undefined : sessionStorage);
const local = () => (typeof localStorage === 'undefined' ? undefined : localStorage);

// ---------- Unlocked for this session ----------

export function isUnlocked(id: string): boolean {
  return readJson<string[]>(session(), UNLOCKED_KEY, []).includes(id);
}

export function markUnlocked(id: string): void {
  const ids = readJson<string[]>(session(), UNLOCKED_KEY, []);
  if (!ids.includes(id)) writeJson(session(), UNLOCKED_KEY, [...ids, id]);
}

export function lockCharacter(id: string): void {
  writeJson(
    session(),
    UNLOCKED_KEY,
    readJson<string[]>(session(), UNLOCKED_KEY, []).filter((x) => x !== id),
  );
}

// ---------- DM master PIN ----------

export function getMasterPin(): PinHash | null {
  const stored = readJson<PinHash | null>(local(), MASTER_KEY, null);
  return stored && stored.algorithm === PIN_ALGORITHM ? stored : null;
}

export const hasMasterPin = () => getMasterPin() !== null;

export async function verifyMasterPin(pin: string): Promise<boolean> {
  return verifyPin(pin, getMasterPin());
}

/** Set, change or (with `next` null) remove the master PIN. Needs the current one if set. */
export async function changeMasterPin(current: string | null, next: string | null): Promise<'ok' | 'wrong-current'> {
  if (hasMasterPin() && !(current !== null && (await verifyMasterPin(current)))) return 'wrong-current';
  if (next === null) local()?.removeItem(MASTER_KEY);
  else writeJson(local(), MASTER_KEY, await hashPin(next));
  return 'ok';
}

// ---------- Wrong-PIN pause ----------

interface Attempts {
  wrong: number;
  /** Epoch ms until which entry is paused. */
  until: number;
}

const allAttempts = () => readJson<Record<string, Attempts>>(session(), ATTEMPTS_KEY, {});

/** Seconds left before another try is allowed (0 = may try now). */
export function waitSecondsLeft(id: string, now = Date.now()): number {
  const a = allAttempts()[id];
  return a && a.until > now ? Math.ceil((a.until - now) / 1000) : 0;
}

/** Record a wrong PIN; returns the seconds to wait (0 when not paused yet). */
export function recordWrongPin(id: string, now = Date.now()): number {
  const all = allAttempts();
  const wrong = (all[id]?.wrong ?? 0) + 1;
  const paused = wrong >= MAX_WRONG_TRIES;
  all[id] = { wrong: paused ? 0 : wrong, until: paused ? now + WAIT_SECONDS * 1000 : 0 };
  writeJson(session(), ATTEMPTS_KEY, all);
  return paused ? WAIT_SECONDS : 0;
}

export function wrongTriesSoFar(id: string): number {
  return allAttempts()[id]?.wrong ?? 0;
}

export function clearWrongPins(id: string): void {
  const all = allAttempts();
  delete all[id];
  writeJson(session(), ATTEMPTS_KEY, all);
}
