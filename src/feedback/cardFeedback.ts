// Card Use feedback (#50, F2): after every successful Use / Cast (CardUseButtons fires
// CARD_USED_EVENT and calls this), the card glows in its colour, a short burst of sparks flies
// out of the button that was tapped (about 0.5 s), and Android phones vibrate briefly.
//
// How it animates: the Web Animations API (element.animate), not CSS classes toggled on and
// off. Compared on issue #50:
//  A) CSS @keyframes + toggling a class, restarted with a forced reflow and cleaned up on
//     animationend. Keyframes stay in CSS, but a second `animation` on the card (or on a party
//     table card that already has its deal-in animation) replaces the first, a class removed and
//     added in the same frame doesn't restart, and animationend never comes if the element is
//     hidden, so it needs a timer as well.
//  B) element.animate(): restarts cleanly on every tap, never touches the element's own CSS
//     animations, gives a `finished` promise for cleanup, and lets each spark get its own path
//     without generating CSS. Card.tsx already flips cards this way.
// We use B. Only transform/opacity are animated (compositor-friendly); the look (colours,
// shapes) stays in feedback.css. Reduce motion: no sparks, the glow just fades in and out.
import type { Card, SpellSchool } from '../data/cardSchema.ts';
import { canAnimate, prefersReducedMotion } from './motion.ts';
import { getFeedbackPref } from './prefs.ts';
import { VIBRATION, vibrate } from './vibrate.ts';
import './feedback.css';

/** Our own colour per spell school (the card border shows its type; the glow shows its school). */
export const SCHOOL_COLOURS: Record<SpellSchool, string> = {
  abjuration: '#2f7bd0',
  conjuration: '#d99a12',
  divination: '#3fa3b8',
  enchantment: '#d0459a',
  evocation: '#e2511f',
  illusion: '#8a5ad6',
  necromancy: '#6c9a2a',
  transmutation: '#c27a3a',
};

/** Same values as the card borders in components/Card.css (--type-*). */
export const TYPE_COLOURS: Record<string, string> = {
  spell: '#5b3a8c',
  action: '#a1262b',
  'bonus-action': '#9a4a00',
  reaction: '#1d5c8c',
  passive: '#2e6b3c',
};

/** The glow colour: a spell's school, else the card's type colour. */
export function cardColour(card: Pick<Card, 'type'> & { spell?: { school?: SpellSchool } }): string {
  const school = card.spell?.school;
  if (school && SCHOOL_COLOURS[school]) return SCHOOL_COLOURS[school];
  return TYPE_COLOURS[card.type] ?? TYPE_COLOURS.spell;
}

export const BURST_MS = 520;
const SPARKS = 12;

/** Where each spark flies (px from the button's centre). Fixed jitter, so every burst looks alike. */
export function sparkPaths(n = SPARKS): { x: number; y: number; delay: number; size: number }[] {
  const jitter = [0.13, -0.21, 0.08, 0.27, -0.12, 0.19, -0.06, 0.24, -0.18, 0.05, 0.16, -0.25];
  return Array.from({ length: n }, (_, i) => {
    const j = jitter[i % jitter.length];
    const angle = (i / n) * Math.PI * 2 + j;
    const dist = 58 + (i % 3) * 16 + j * 24;
    return { x: Math.round(Math.cos(angle) * dist), y: Math.round(Math.sin(angle) * dist * 0.8), delay: (i % 4) * 18, size: i % 3 === 0 ? 14 : i % 2 ? 7 : 10 };
  });
}

const glows = new WeakMap<Element, HTMLElement>();

function remove(el: Element) {
  el.parentNode?.removeChild(el);
}

/** The card's glow ring: fades in and out (also the whole effect with reduce motion). */
function glow(card: HTMLElement, colour: string, reduce: boolean): Animation {
  glows.get(card)?.remove();
  const ring = document.createElement('span');
  ring.className = 'fx-card-glow';
  ring.setAttribute('aria-hidden', 'true');
  ring.style.setProperty('--fx-colour', colour);
  card.appendChild(ring);
  glows.set(card, ring);
  const anim = ring.animate(
    reduce ? [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0.85, offset: 0.6 }, { opacity: 0 }],
    { duration: reduce ? 420 : BURST_MS + 80, easing: 'ease-out' },
  );
  anim.finished.then(
    () => remove(ring),
    () => remove(ring),
  );
  return anim;
}

/** The burst of sparks, from the centre of `from` (the button), inside the card. */
function sparks(card: HTMLElement, from: Element, colour: string): Animation[] {
  const c = card.getBoundingClientRect();
  const b = from.getBoundingClientRect();
  const layer = document.createElement('span');
  layer.className = 'fx-sparks';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.setProperty('--fx-colour', colour);
  layer.style.left = `${b.left - c.left + b.width / 2}px`;
  layer.style.top = `${b.top - c.top + b.height / 2}px`;
  const anims = sparkPaths().map((p, i) => {
    const s = document.createElement('span');
    s.className = `fx-spark${i % 3 === 0 ? ' fx-spark--star' : ''}`;
    s.style.width = s.style.height = `${p.size}px`;
    layer.appendChild(s);
    return s.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 1 },
        { transform: `translate(calc(-50% + ${p.x * 0.7}px), calc(-50% + ${p.y * 0.7}px)) scale(1.15)`, opacity: 1, offset: 0.55 },
        { transform: `translate(calc(-50% + ${p.x}px), calc(-50% + ${p.y}px)) scale(0.2)`, opacity: 0 },
      ],
      { duration: BURST_MS - p.delay, delay: p.delay, easing: 'cubic-bezier(.15,.7,.3,1)', fill: 'backwards' },
    );
  });
  // A ring that flares out from the button under the sparks.
  const flare = document.createElement('span');
  flare.className = 'fx-flare';
  layer.prepend(flare);
  anims.push(
    flare.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.2)', opacity: 0.9 },
        { transform: 'translate(-50%, -50%) scale(1.6)', opacity: 0 },
      ],
      { duration: 380, easing: 'cubic-bezier(.2,.8,.3,1)' },
    ),
  );
  card.appendChild(layer);
  Promise.all(anims.map((a) => a.finished)).then(
    () => remove(layer),
    () => remove(layer),
  );
  return anims;
}

/**
 * Plays the Use feedback for the button `from` (inside its card). Returns what it did, for tests.
 * Vibrates even where nothing can animate; animates even where nothing can vibrate (iPhone).
 */
export function playCardUse(from: Element | null, card: Pick<Card, 'type'> & { spell?: { school?: SpellSchool } }): { vibrated: boolean; animated: boolean; sparks: boolean } {
  const vibrated = vibrate(VIBRATION.use);
  const el = from?.closest('article') ?? null;
  if (!getFeedbackPref('animations') || !canAnimate(el) || !from) return { vibrated, animated: false, sparks: false };
  const colour = cardColour(card);
  const reduce = prefersReducedMotion();
  glow(el, colour, reduce);
  if (!reduce) sparks(el, from, colour);
  return { vibrated, animated: true, sparks: !reduce };
}
