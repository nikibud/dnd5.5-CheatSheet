// Card Use feedback (#50, F2): after every successful Use / Cast (CardUseButtons fires
// CARD_USED_EVENT and calls this), the card glows in its colour, a short burst of sparks flies
// out of the button that was tapped (about 0.5 s), then five-point stars in the card's border
// colour shoot out of the card and fade (the whole effect about 2 s, PR 56 review), and Android
// phones vibrate briefly.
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
// shapes) stays in feedback.css. Reduce motion: no sparks or stars, the glow just fades in and out.
import type { Card } from '../data/cardSchema.ts';
import { canAnimate, prefersReducedMotion } from './motion.ts';
import { getFeedbackPref } from './prefs.ts';
import { VIBRATION, vibrate } from './vibrate.ts';
import './feedback.css';

/** Same values as the card borders in components/Card.css (--type-*). */
export const TYPE_COLOURS: Record<string, string> = {
  spell: '#5b3a8c',
  action: '#a1262b',
  'bonus-action': '#9a4a00',
  reaction: '#1d5c8c',
  passive: '#2e6b3c',
};

/** The glow colour: the card's own border (type) colour, for spells and features alike (user's choice on PR 56). */
export function cardColour(card: Pick<Card, 'type'>): string {
  return TYPE_COLOURS[card.type] ?? TYPE_COLOURS.spell;
}

export const BURST_MS = 520;
const SPARKS = 12;
/** The whole Use effect (glow, sparks and stars), about 2 s: the page waits this long before it moves on. */
export const EFFECT_MS = 2000;
export const STARS = 10;

export interface StarPath {
  /** Where it ends, px from the button's centre. */
  x: number;
  y: number;
  delay: number;
  duration: number;
  size: number;
  /** Degrees it turns on the way. */
  spin: number;
}

/**
 * Where each star shoots (px from the button's centre): two waves, far enough to leave the card
 * (165–295 px), every one done before EFFECT_MS. Fixed jitter, so every Use looks alike.
 */
export function starPaths(n = STARS): StarPath[] {
  const jitter = [0.21, -0.14, 0.3, -0.27, 0.09, -0.05, 0.25, -0.2, 0.12, -0.31];
  return Array.from({ length: n }, (_, i) => {
    const j = jitter[i % jitter.length];
    // Mostly upwards and sideways (over the card), a few downwards.
    const angle = -Math.PI / 2 + ((i / n) * 2 - 1) * Math.PI * 0.85 + j;
    const dist = 170 + ((i * 37) % 100) * 1.2 + j * 20;
    const wave = i % 2;
    const delay = wave * 260 + (i % 5) * 40;
    return {
      x: Math.round(Math.cos(angle) * dist),
      y: Math.round(Math.sin(angle) * dist),
      delay,
      duration: Math.min(EFFECT_MS - 80 - delay, 1250 + (i % 3) * 140),
      size: 20 + (i % 3) * 5,
      spin: (i % 2 ? -1 : 1) * (150 + (i % 4) * 45),
    };
  });
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** A five-point star (original path), filled in the card's colour with a light outline. */
const STAR_PATH = 'M12 1.5l3.09 6.88 7.41.79-5.56 5.02 1.56 7.31L12 17.77 5.5 21.5l1.56-7.31L1.5 9.17l7.41-.79z';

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
    // Full motion: it glows while the stars fly (two soft pulses), then fades by EFFECT_MS.
    reduce
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }]
      : [{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 0.7, offset: 0.3 }, { opacity: 0.95, offset: 0.5 }, { opacity: 0.6, offset: 0.75 }, { opacity: 0 }],
    { duration: reduce ? 420 : EFFECT_MS - 60, easing: 'ease-out' },
  );
  anim.finished.then(
    () => remove(ring),
    () => remove(ring),
  );
  return anim;
}

/**
 * Stars that shoot out of the card from the button. They fly past the card's edges, so they live
 * on a layer fixed over the screen (clipped by it, never a sideways scroll), in the card's dialog
 * when the card is in the Tactics sheet (the top layer would hide them otherwise).
 */
function stars(card: HTMLElement, from: Element, colour: string): Animation[] {
  const b = from.getBoundingClientRect();
  const host = card.closest('dialog') ?? document.body;
  host.querySelector(':scope > .fx-stars')?.remove();
  const layer = document.createElement('div');
  layer.className = 'fx-stars';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.setProperty('--fx-colour', colour);
  const ox = b.left + b.width / 2;
  const oy = b.top + b.height / 2;
  const anims = starPaths().map((p) => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'fx-star');
    svg.setAttribute('width', String(p.size));
    svg.setAttribute('height', String(p.size));
    svg.style.left = `${ox}px`;
    svg.style.top = `${oy}px`;
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', STAR_PATH);
    path.setAttribute('fill', colour);
    svg.appendChild(path);
    layer.appendChild(svg);
    return svg.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.3) rotate(0deg)', opacity: 0 },
        { transform: `translate(calc(-50% + ${Math.round(p.x * 0.35)}px), calc(-50% + ${Math.round(p.y * 0.35)}px)) scale(1.2) rotate(${Math.round(p.spin * 0.3)}deg)`, opacity: 1, offset: 0.2 },
        { transform: `translate(calc(-50% + ${Math.round(p.x * 0.8)}px), calc(-50% + ${Math.round(p.y * 0.8)}px)) scale(1) rotate(${Math.round(p.spin * 0.75)}deg)`, opacity: 1, offset: 0.65 },
        { transform: `translate(calc(-50% + ${p.x}px), calc(-50% + ${p.y}px)) scale(0.5) rotate(${p.spin}deg)`, opacity: 0 },
      ],
      { duration: p.duration, delay: p.delay, easing: 'cubic-bezier(.2,.75,.35,1)', fill: 'backwards' },
    );
  });
  host.appendChild(layer);
  Promise.all(anims.map((a) => a.finished)).then(
    () => remove(layer),
    () => remove(layer),
  );
  return anims;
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
export function playCardUse(from: Element | null, card: Pick<Card, 'type'>): { vibrated: boolean; animated: boolean; sparks: boolean; stars: boolean } {
  const vibrated = vibrate(VIBRATION.use);
  const el = from?.closest('article') ?? null;
  if (!getFeedbackPref('animations') || !canAnimate(el) || !from) return { vibrated, animated: false, sparks: false, stars: false };
  const colour = cardColour(card);
  const reduce = prefersReducedMotion();
  glow(el, colour, reduce);
  if (!reduce) {
    sparks(el, from, colour);
    stars(el, from, colour);
  }
  return { vibrated, animated: true, sparks: !reduce, stars: !reduce };
}
