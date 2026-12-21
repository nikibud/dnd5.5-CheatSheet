// The spent point goes down only after the scroll (#50, PR 56 review: "first do the scroll and
// then take one point off the spell slot so the user could see the point go down").
//
// The spend itself is never delayed: tracker.cast / tracker.spend change the record and storage on
// the tap, so nothing is lost if the player leaves during the wait, and every Use button's grey
// state stays right. Only the *display* of that counter (the slot row's pips and "2 of 2", or the
// feature's "Uses & rests" row) is held at the old value here, until the page has scrolled back
// (returnToPage.ts: dropHeld), and then animates down to the real value.
//
// A hold always ends:
//  - on the reveal (dropHeld, with the pip / number animation);
//  - on cancel or unmount (releaseHeld: the Tactics sheet closed by hand, the page left);
//  - after HOLD_SAFETY_MS (5 s after the last Use), whatever happened;
//  - at once when the real value changes in a way this Use didn't (a party sync, the DM, Undo, a
//    rest): heldUsed then shows the real value and drops the hold.
// Screen readers always get the real value (the counters keep it in their visually hidden text).
// Reduce motion / Animations off: nothing is held (useReturnToPage only holds with full motion).
import { useEffect, useReducer } from "preact/hooks";

/** The longest a counter may show an old value, from the last Use. */
export const HOLD_SAFETY_MS = 5000;

interface Hold {
  /** The `used` value still shown (from before the first held Use). */
  shown: number;
  /** The real `used` value these Uses lead to; any other real value ends the hold. */
  expected: number;
  timer: ReturnType<typeof setTimeout>;
}

const holds = new Map<string, Hold>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/**
 * A Use spent `key` (a pool key: "slots:3", "pact-slots", a card id) from `before` to `after`
 * used: keep showing the old value. Another Use during the hold keeps the first old value.
 */
export function holdCounter(key: string, before: number, after: number): void {
  const old = holds.get(key);
  if (old) clearTimeout(old.timer);
  holds.set(key, {
    shown: old ? old.shown : before,
    expected: after,
    timer: setTimeout(() => releaseHeld(key), HOLD_SAFETY_MS),
  });
  if (!old) notify();
}

/**
 * The `used` value to show for `key`, given the `real` one: the held old value while a hold
 * matches, else the real value (a change from somewhere else ends the hold at once).
 */
export function heldUsed(key: string, real: number): number {
  const h = holds.get(key);
  if (!h) return real;
  if (real === h.expected) return h.shown;
  // Changed by something other than these Uses: show the truth and drop the hold (after this render).
  queueMicrotask(() => {
    if (holds.get(key) === h) releaseHeld(key);
  });
  return real;
}

export const isHeld = (key: string) => holds.has(key);
export const heldKeys = () => [...holds.keys()];

/** Ends the hold of `key` (every hold with no key): the counter shows its real value. Returns the keys released. */
export function releaseHeld(key?: string): string[] {
  const keys = key === undefined ? heldKeys() : holds.has(key) ? [key] : [];
  for (const k of keys) {
    clearTimeout(holds.get(k)!.timer);
    holds.delete(k);
  }
  if (keys.length) notify();
  return keys;
}

export function subscribeHeld(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** For a counter component: re-renders when a hold starts or ends; returns heldUsed. */
export function useHeldCounters(): typeof heldUsed {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeHeld(() => bump(0)), []);
  return heldUsed;
}
