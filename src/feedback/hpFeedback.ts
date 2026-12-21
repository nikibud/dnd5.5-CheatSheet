// HP feedback (#50, F2): damage shakes the HP display, flashes it red and vibrates; healing and
// temporary HP make it glow green, with no vibration. Reduce motion: no shake, only the short
// colour flash. Same Web Animations approach as cardFeedback.ts; the shake animates the
// `translate` property, so it adds to a party-table card's own tilt (`transform: rotate`) instead
// of replacing it.
//
// Where it fires: not from the Damage / Heal buttons but from the HP the screen shows
// (useHpFeedback), so every way HP can change plays it exactly once: the character page's own
// buttons and Undo, a Long Rest, the player's own card on the party table, and a DM's change
// that arrives over the party sync (#34) while the player has the page or the table open.
import type { Health } from '../character/hp.ts';
import { canAnimate, prefersReducedMotion } from './motion.ts';
import { getFeedbackPref } from './prefs.ts';
import { VIBRATION, vibrate } from './vibrate.ts';
import './feedback.css';

export type HpFeedback = 'hit' | 'heal';
type HpLike = Pick<Health, 'hp' | 'maxHp' | 'tempHp'> & { deathSaves?: Health['deathSaves'] };

/**
 * What a change of HP looks like: 'hit' when HP (or temporary HP) went down or a death save
 * failure was added at 0 HP (damage while down), 'heal' when HP or temporary HP went up, null
 * otherwise (the first value, max HP set or changed, conditions, a death save success).
 */
export function hpFeedbackFor(before: HpLike | null | undefined, after: HpLike | null | undefined): HpFeedback | null {
  if (!before || !after || before.maxHp === null || after.maxHp === null || before.maxHp !== after.maxHp) return null;
  if (after.hp < before.hp) return 'hit';
  if (after.hp > before.hp) return 'heal';
  if (after.tempHp < before.tempHp) return 'hit';
  if (after.tempHp > before.tempHp) return 'heal';
  if (after.hp === 0 && (after.deathSaves?.failures ?? 0) > (before.deathSaves?.failures ?? 0)) return 'hit';
  return null;
}

export const HIT_MS = 460;
export const HEAL_MS = 700;
const SHAKE = ['0', '-8px', '7px', '-6px', '5px', '-3px', '2px', '0'];

const flashes = new WeakMap<Element, { overlay: HTMLElement; shake?: Animation }>();

/** `shape`: 'ring' for the round HP ring, 'box' for a party-table card. */
export function playHpFeedback(el: Element | null, kind: HpFeedback, shape: 'ring' | 'box' = 'ring'): { vibrated: boolean; animated: boolean; shook: boolean } {
  const vibrated = kind === 'hit' ? vibrate(VIBRATION.hit) : false;
  if (!getFeedbackPref('animations') || !canAnimate(el)) return { vibrated, animated: false, shook: false };
  const reduce = prefersReducedMotion();
  const old = flashes.get(el);
  old?.overlay.remove();
  old?.shake?.cancel();

  const overlay = document.createElement('span');
  overlay.className = `fx-hp fx-hp--${kind} fx-hp--${shape}`;
  overlay.setAttribute('aria-hidden', 'true');
  el.appendChild(overlay);
  const dur = reduce ? 380 : kind === 'hit' ? HIT_MS : HEAL_MS;
  const fade = overlay.animate(
    kind === 'hit' ? [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0.8, offset: 0.5 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }],
    { duration: dur, easing: 'ease-out' },
  );
  const gone = () => overlay.remove();
  fade.finished.then(gone, gone);

  let shake: Animation | undefined;
  if (kind === 'hit' && !reduce) {
    shake = el.animate(
      SHAKE.map((x) => ({ translate: x })),
      { duration: HIT_MS, easing: 'ease-in-out' },
    );
  }
  flashes.set(el, { overlay, shake });
  return { vibrated, animated: true, shook: !!shake };
}
