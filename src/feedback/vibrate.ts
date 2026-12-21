// Short vibrations (#50). The Vibration API exists in Chrome / Firefox / Samsung Internet on
// Android but not in Safari on iPhone or iPad (no WebKit browser has it), so it is
// feature-checked and simply skipped there. Chrome also refuses vibrate() until the person has
// tapped the page once (sticky user activation) and logs a warning; we check
// navigator.userActivation first where it exists, so a DM's damage that arrives before any tap
// just doesn't vibrate. Some Android browsers ignore it while the page is in the background
// (accepted in the spec).
import { getFeedbackPref } from './prefs.ts';

/** Patterns in ms (vibrate, pause, vibrate…). Kept short: feedback, not an alarm. */
export const VIBRATION = {
  /** Using a card. */
  use: 35,
  /** Taking damage: two quick pulses. */
  hit: [70, 50, 70],
} as const;

type Nav = { vibrate?: (pattern: number | number[]) => boolean; userActivation?: { hasBeenActive: boolean } };

/** Vibrates when supported, allowed by the setting, and the page has been tapped. Returns whether it asked. */
export function vibrate(pattern: number | readonly number[], nav: Nav | undefined = globalThis.navigator as Nav | undefined): boolean {
  if (!nav || typeof nav.vibrate !== 'function') return false;
  if (!getFeedbackPref('vibration')) return false;
  if (nav.userActivation && !nav.userActivation.hasBeenActive) return false;
  try {
    return nav.vibrate(typeof pattern === 'number' ? pattern : [...pattern]);
  } catch {
    return false;
  }
}
