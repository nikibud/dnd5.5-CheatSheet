// 4-digit character PINs and the DM master PIN (#7), stored only as a salted PBKDF2 hash.
//
// This is a lock against friends casually editing each other's characters, not real
// security: there are only 10,000 four-digit PINs, so anyone with the phone and some time
// could try them all. Hashing still means the PIN itself is never readable in storage or in
// an exported file. PBKDF2 (Web Crypto, built into every current browser, no library) with a
// random 16-byte salt per PIN; iterations are modest so unlocking stays instant on old phones.
import type { PinHash } from './schema.ts';

export const PIN_LENGTH = 4;
export const PIN_ALGORITHM = 'PBKDF2-SHA-256';
export const PIN_ITERATIONS = 100_000;
const HASH_BITS = 256;

/** Exactly four digits 0–9. */
export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

/** Keep only digits and at most four of them (what a PIN box accepts as you type). */
export function cleanPinInput(value: string): string {
  return value.replace(/\D/g, '').slice(0, PIN_LENGTH);
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, HASH_BITS);
  return new Uint8Array(bits);
}

/** Hash a PIN with a fresh random salt. Throws if the PIN is not four digits. */
export async function hashPin(pin: string, iterations = PIN_ITERATIONS): Promise<PinHash> {
  if (!isValidPin(pin)) throw new Error('A PIN is exactly 4 digits.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt, iterations);
  return { algorithm: PIN_ALGORITHM, salt: toBase64(salt), iterations, hash: toBase64(hash) };
}

/** True when `pin` matches the stored hash. Never throws on a damaged or unknown record. */
export async function verifyPin(pin: string, stored: PinHash | null | undefined): Promise<boolean> {
  if (!stored || stored.algorithm !== PIN_ALGORITHM || !isValidPin(pin)) return false;
  try {
    const expected = fromBase64(stored.hash);
    const actual = await derive(pin, fromBase64(stored.salt), stored.iterations);
    return sameBytes(actual, expected);
  } catch {
    return false;
  }
}

/** Compare every byte (no early exit), so the time taken doesn't hint at how close a guess was. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
