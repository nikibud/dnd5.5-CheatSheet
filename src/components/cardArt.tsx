// Small illustration on the card front (#4 review): a round medallion with line art, picked
// by spell school, by a few signature features, or else by card type.
//
// All art is original, hand-drawn for this app as plain SVG paths on a 32×32 grid (no icon
// set, no third-party images). Three tones only: the type colour (currentColor) for lines,
// gold for accents and the parchment for fills, set from CSS so it follows the card theme
// and forced-colours mode. Decorative: aria-hidden, the card text says the same thing.
import type { JSX } from 'preact';
import type { Card, CardType, SpellSchool } from '../data/cardSchema.ts';

export type ArtKey =
  | SpellSchool
  | Exclude<CardType, 'spell'>
  | 'spell'
  | 'wild-shape'
  | 'rage'
  | 'channel-divinity'
  | 'focus'
  | 'darkvision';

// Shorthands: `l` = type-colour line, `g` = gold fill, `gl` = gold line, `f` = filled in type colour.
const l = 'art-line';
const g = 'art-gold';
const gl = 'art-gold-line';
const f = 'art-fill';

const ART: Record<ArtKey, JSX.Element> = {
  // Shield with a gold cross-rune: protection.
  abjuration: (
    <>
      <path class={l} d="M16 3.5l10 3.6V15c0 6.2-4.3 10.8-10 13.5C10.3 25.8 6 21.2 6 15V7.1z" />
      <path class={gl} d="M16 8.5v15M10.5 14h11" />
      <path class={l} d="M16 6.8l7.2 2.6V15c0 4.6-3 8.3-7.2 10.4" />
    </>
  ),
  // Summoning circle: two rings, a triangle and three gold sparks.
  conjuration: (
    <>
      <circle class={l} cx="16" cy="17" r="11" />
      <circle class={l} cx="16" cy="17" r="7.5" stroke-dasharray="2 2.2" />
      <path class={gl} d="M16 6l9.5 16.5h-19z" />
      <circle class={g} cx="16" cy="17" r="2.2" />
      <path class={g} d="M16 1.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </>
  ),
  // An open eye with a gold iris and rays: seeing what is hidden.
  divination: (
    <>
      <path class={l} d="M3 17c3.5-5.5 8-8 13-8s9.5 2.5 13 8c-3.5 5.5-8 8-13 8s-9.5-2.5-13-8z" />
      <circle class={g} cx="16" cy="17" r="5" />
      <circle class={f} cx="16" cy="17" r="2.2" />
      <path class={gl} d="M16 2.5v3.5M8 4.5l1.8 3M24 4.5l-1.8 3" />
    </>
  ),
  // A heart wrapped in a gold spiral: charm.
  enchantment: (
    <>
      <path
        class={l}
        d="M16 27C7.5 21.2 3.8 15.6 5.6 10.6 7.2 6.4 12.9 5.6 16 10c3.1-4.4 8.8-3.6 10.4.6 1.8 5-1.9 10.6-10.4 16.4z"
      />
      <path class={gl} d="M16 19.5c-2.4 0-3.6-1.8-3.2-3.5.4-1.8 2.6-2.6 4.2-1.6 1.4.9 1.3 2.8 0 3.3" />
      <path class={g} d="M26.5 2.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" />
    </>
  ),
  // A flame with a gold core: raw energy.
  evocation: (
    <>
      <path
        class={l}
        d="M16 2.5c1.5 5.5 8.8 8.6 8.5 16.4-.2 5.6-4 9.6-8.5 9.6s-8.3-4-8.5-9c-.2-4.6 2.6-7 4-10.2 1.3 2.4 1.6 4.2 2.8 5.2.8-3.6 2.3-7.4 1.7-12z"
      />
      <path
        class={g}
        d="M16 14.5c1.6 3.2 4.6 5 4.2 8.6-.3 2.5-2 3.9-4.2 3.9s-3.9-1.5-4-3.6c-.1-2.6 2.7-4.4 4-8.9z"
      />
    </>
  ),
  // A masquerade mask on a gold ribbon: things are not what they seem.
  illusion: (
    <>
      <path
        class={l}
        d="M3.5 11.5c4.5-2.6 9-2.3 12.5 0 3.5-2.3 8-2.6 12.5 0 .4 6.6-3 10.4-7.2 10-3-.3-3.5-3.2-5.3-3.2s-2.3 2.9-5.3 3.2c-4.2.4-7.6-3.4-7.2-10z"
      />
      <path class={f} d="M7.5 14.3c1.6-1.3 4-1.3 5.4.2-1.4 1.5-3.8 1.5-5.4-.2zM24.5 14.3c-1.6-1.3-4-1.3-5.4.2 1.4 1.5 3.8 1.5 5.4-.2z" />
      <path class={gl} d="M3.6 12.5C2 17 3 22 1.8 26.5M28.4 12.5c1.6 4.5.6 9.5 1.8 14" />
      <path class={g} d="M16 3.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </>
  ),
  // A skull: death and undeath.
  necromancy: (
    <>
      <path
        class={l}
        d="M16 3.5c-6.4 0-10 4.4-10 10 0 3.4 1.6 5.6 4 6.8V25h12v-4.7c2.4-1.2 4-3.4 4-6.8 0-5.6-3.6-10-10-10z"
      />
      <circle class={f} cx="11.8" cy="14" r="2.6" />
      <circle class={f} cx="20.2" cy="14" r="2.6" />
      <path class={f} d="M16 17.2l1.6 2.8h-3.2z" />
      <path class={gl} d="M13.2 22v3M16 22v3M18.8 22v3M7 29h18" />
    </>
  ),
  // An alchemist's flask with gold liquid and bubbles: change.
  transmutation: (
    <>
      <path class={g} d="M9.8 20h12.4l3 5.6c.6 1.3-.3 2.6-1.7 2.6H8.5c-1.4 0-2.3-1.3-1.7-2.6z" />
      <path class={l} d="M12.5 3.5h7M14 3.5v8.2L6.5 25.6c-.8 1.6.3 3.4 2.1 3.4h14.8c1.8 0 2.9-1.8 2.1-3.4L18 11.7V3.5" />
      <circle class={l} cx="16" cy="15.5" r="1.2" />
      <circle class={l} cx="18.4" cy="11" r="0.9" />
      <path class={gl} d="M24 6.5c2 .4 3 1.6 3 3.3M5 9.8c0-1.7 1-2.9 3-3.3" />
    </>
  ),
  // Fallback for any other spell: the four-point sparkle from the type pill.
  spell: (
    <>
      <path class={l} d="M16 3l2.6 10.4L29 16l-10.4 2.6L16 29l-2.6-10.4L3 16l10.4-2.6z" />
      <circle class={g} cx="16" cy="16" r="2.6" />
    </>
  ),
  // Two crossed swords with gold guards.
  action: (
    <>
      <path class={l} d="M5 4.5l15.5 15.5M27 4.5L11.5 20" />
      <path class={l} d="M5 4.5h2.6M5 4.5v2.6M27 4.5h-2.6M27 4.5v2.6" />
      <path class={gl} d="M16.5 24.5l8-8M7.5 16.5l8 8" />
      <path class={l} d="M21.5 21.5l5 5M10.5 21.5l-5 5" />
      <circle class={g} cx="27.5" cy="27.5" r="1.8" />
      <circle class={g} cx="4.5" cy="27.5" r="1.8" />
    </>
  ),
  // A gold lightning bolt: quick, extra.
  'bonus-action': (
    <>
      <path class={g} d="M18.5 2.5L7.5 18h7.2L12.5 29.5 24.5 13h-7.3z" />
      <path class={l} d="M18.5 2.5L7.5 18h7.2L12.5 29.5 24.5 13h-7.3z" />
      <path class={gl} d="M4 8.5l3 1.2M27 21l2.6 1.4M25.5 5.5l2.2-2" />
    </>
  ),
  // A round shield raised against a blow (impact lines): reacting.
  reaction: (
    <>
      <circle class={l} cx="18" cy="16" r="10" />
      <circle class={l} cx="18" cy="16" r="6.5" />
      <circle class={g} cx="18" cy="16" r="2.6" />
      <path class={gl} d="M5 9.5c-1.6 4-1.6 9 0 13M2 12.5c-.7 2.4-.7 4.6 0 7" />
    </>
  ),
  // A laurel wreath round a gold star: always on.
  passive: (
    <>
      <path class={l} d="M10 27C4.5 23.5 3 16.5 6 9.5M22 27c5.5-3.5 7-10.5 4-17.5" />
      <path
        class={l}
        d="M5.2 21.5c-2-.2-3-1.7-3-3.4 1.8.1 3 1.4 3 3.4zM4.2 15.5c-1.7-.7-2.2-2.5-1.7-4 1.6.6 2.3 2.2 1.7 4zM8.5 25.5c-1.6.9-3.4.4-4.3-1 1.5-.8 3.3-.5 4.3 1zM26.8 21.5c2-.2 3-1.7 3-3.4-1.8.1-3 1.4-3 3.4zM27.8 15.5c1.7-.7 2.2-2.5 1.7-4-1.6.6-2.3 2.2-1.7 4zM23.5 25.5c1.6.9 3.4.4 4.3-1-1.5-.8-3.3-.5-4.3 1z"
      />
      <path class={g} d="M16 7l2.4 5 5.4.6-4 3.7 1.1 5.4L16 19l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z" />
    </>
  ),
  // Wild Shape: a beast's paw print.
  'wild-shape': (
    <>
      <path class={l} d="M16 15.5c-4.3 0-8 4.6-8 8.4 0 2.6 2 3.8 4 3.4 1.6-.3 2.6-1 4-1s2.4.7 4 1c2 .4 4-.8 4-3.4 0-3.8-3.7-8.4-8-8.4z" />
      <ellipse class={g} cx="6.5" cy="14" rx="2.4" ry="3.2" transform="rotate(-25 6.5 14)" />
      <ellipse class={g} cx="12" cy="8" rx="2.5" ry="3.4" transform="rotate(-8 12 8)" />
      <ellipse class={g} cx="20" cy="8" rx="2.5" ry="3.4" transform="rotate(8 20 8)" />
      <ellipse class={g} cx="25.5" cy="14" rx="2.4" ry="3.2" transform="rotate(25 25.5 14)" />
    </>
  ),
  // Rage: a bearded battle-axe.
  rage: (
    <>
      <path class={l} d="M12 3.5v25.5" />
      <path class={g} d="M12 7c4.5 0 8-1.6 10.5-4 4.4 5.4 4.4 15.6 0 21-2.5-2.4-6-4-10.5-4z" />
      <path class={l} d="M12 7c4.5 0 8-1.6 10.5-4 4.4 5.4 4.4 15.6 0 21-2.5-2.4-6-4-10.5-4z" />
      <path class={l} d="M12 9.5L6.5 13 12 16.5" />
      <path class={gl} d="M10 24.5h4M10 27.5h4" />
    </>
  ),
  // Channel Divinity: a radiant sun disc (a generic holy symbol, no real-world religion).
  'channel-divinity': (
    <>
      <circle class={g} cx="16" cy="16" r="6" />
      <circle class={l} cx="16" cy="16" r="6" />
      <path
        class={l}
        d="M16 2.5v5M16 24.5v5M2.5 16h5M24.5 16h5M6.5 6.5l3.5 3.5M22 22l3.5 3.5M25.5 6.5L22 10M10 22l-3.5 3.5"
      />
      <circle class={f} cx="16" cy="16" r="1.8" />
    </>
  ),
  // Monk Focus: an open palm with a ki swirl.
  focus: (
    <>
      <path
        class={l}
        d="M9 29v-5.5L5.2 17c-.8-1.4.9-2.8 2.1-1.7L10 18V7.5c0-1.6 2.4-1.6 2.4 0V15V5c0-1.6 2.4-1.6 2.4 0v10V5.8c0-1.6 2.4-1.6 2.4 0V15V8c0-1.6 2.4-1.6 2.4 0v12.5c0 3-1.4 4.6-3 6V29"
      />
      <path class={gl} d="M26.5 5.5c-2.5-.5-4 1.5-3 3.3s3.6 1.3 3.4-.7c-.1-1-1.2-1.4-1.8-.8" />
      <path class={gl} d="M23 14.5c2 0 4 1 5 3" />
    </>
  ),
  // Darkvision: a crescent moon with an eye-like star — seeing in the dark.
  darkvision: (
    <>
      <path class={l} d="M20 4.5A12 12 0 1 0 27.5 22 9.5 9.5 0 0 1 20 4.5z" />
      <path class={g} d="M23.5 8l1 2.8 2.8 1-2.8 1-1 2.8-1-2.8-2.8-1 2.8-1z" />
      <circle class={g} cx="27.5" cy="4.5" r="1.2" />
    </>
  ),
};

/** Signature features that get their own art, matched on the card name (case-insensitive).
 *  Checked in order; spells never use these (they go by school). */
const FEATURE_ART: [RegExp, ArtKey][] = [
  [/\bwild shape\b/i, 'wild-shape'],
  [/\brage\b/i, 'rage'],
  [/\bchannel divinity\b/i, 'channel-divinity'],
  [/\b(focus points?|flurry of blows|patient defense|step of the wind|ki)\b/i, 'focus'],
  [/\bdarkvision\b/i, 'darkvision'],
];

export function artKey(card: Pick<Card, 'type' | 'name' | 'spell'>): ArtKey {
  if (card.type === 'spell') return card.spell?.school ?? 'spell';
  return FEATURE_ART.find(([re]) => re.test(card.name))?.[1] ?? card.type;
}

/** Round medallion in the card's ornate style: type-colour ring, gold inner ring, art. */
export function CardArt({ card }: { card: Pick<Card, 'type' | 'name' | 'spell'> }) {
  return <ArtMedallion art={artKey(card)} />;
}

/** The medallion for a given art key, e.g. the paw print on beast cards (#71). */
export function ArtMedallion({ art: key }: { art: ArtKey }) {
  return (
    <svg
      class="card-art"
      viewBox="0 0 64 64"
      width="68"
      height="68"
      aria-hidden="true"
      focusable="false"
      data-art={key}
    >
      <circle class="art-medal" cx="32" cy="32" r="29" />
      <circle class="art-ring-gold" cx="32" cy="32" r="25.5" />
      <g transform="translate(10 10) scale(1.375)">{ART[key]}</g>
    </svg>
  );
}
