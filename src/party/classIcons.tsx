// #35: one small original icon per class for the party table (simple shapes drawn for this app,
// no game art). Inline SVG with currentColor: no downloads, tinted by CSS. Decorative: the
// class is always written in the card's accessible name and in the details.
import type { JSX } from 'preact';

const S = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;
const F = { fill: 'currentColor' } as const;

const ICONS: Record<string, () => JSX.Element> = {
  // double-bladed axe
  barbarian: () => (
    <>
      <path {...S} d="M12 3v18" />
      <path {...F} d="M12 5.5c-2.5-2-5.5-2.2-7.5-1 .9 2 .9 5 0 7 2 1.2 5 1 7.5-1zM12 5.5c2.5-2 5.5-2.2 7.5-1-.9 2-.9 5 0 7-2 1.2-5 1-7.5-1z" />
    </>
  ),
  // lute
  bard: () => (
    <>
      <ellipse {...F} cx="9" cy="15" rx="5.2" ry="5.6" transform="rotate(-40 9 15)" />
      <path {...S} d="M12.5 11.5l7-7M18 3.5l2.5 2.5" />
      <circle cx="9" cy="15" r="1.5" fill="var(--oxblood, #5b2a1a)" />
    </>
  ),
  // sun disc
  cleric: () => (
    <>
      <circle {...F} cx="12" cy="12" r="4.2" />
      <path {...S} d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
    </>
  ),
  // leaf
  druid: () => (
    <>
      <path {...F} d="M19.5 4.5C11 4 4.5 8.5 5 17.5c8.5.5 14.5-4.5 14.5-13z" />
      <path {...S} stroke="var(--oxblood, #5b2a1a)" d="M5 19.5l9-9" />
    </>
  ),
  // sword
  fighter: () => (
    <>
      <path {...F} d="M19.8 3.2l-.6 3.4-8.6 8.6-2.8-2.8 8.6-8.6z" />
      <path {...S} d="M6.2 12.2l5.6 5.6M8.3 15.7l-4.1 4.1" />
    </>
  ),
  // open hand with a circle (balance)
  monk: () => (
    <>
      <circle {...S} cx="12" cy="12" r="8.5" />
      <path {...F} d="M12 3.5a4.25 4.25 0 0 1 0 8.5 4.25 4.25 0 0 0 0 8.5 8.5 8.5 0 0 1 0-17z" />
    </>
  ),
  // shield with a cross
  paladin: () => (
    <>
      <path {...F} d="M12 2.5l8 3v6c0 5-3.4 8.8-8 10.4-4.6-1.6-8-5.4-8-10.4v-6z" />
      <path {...S} stroke="var(--oxblood, #5b2a1a)" d="M12 7v10M8.5 10.5h7" />
    </>
  ),
  // bow and arrow
  ranger: () => (
    <>
      <path {...S} d="M6 3.5c7 2 11.5 6.5 14.5 14.5M6 3.5L20.5 18" />
      <path {...S} d="M3.5 20.5l11-11M14.5 9.5h-3M14.5 9.5v3" />
    </>
  ),
  // dagger
  rogue: () => (
    <>
      <path {...F} d="M18.5 3.5l-1.2 4.5-6.2 6.2-2.3-2.3 6.2-6.2z" />
      <path {...S} d="M7.3 11.6l5.1 5.1M9.6 14.4l-5.1 5.1" />
    </>
  ),
  // flame
  sorcerer: () => (
    <path
      {...F}
      d="M12 2.5c1 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.5 1.2-4 2.5-5 .2 2 1 3 2 3.5-.6-3.5.3-7 1-9.5z"
    />
  ),
  // watching eye
  warlock: () => (
    <>
      <path {...S} d="M2.5 12c2.5-4.2 5.7-6.3 9.5-6.3s7 2.1 9.5 6.3c-2.5 4.2-5.7 6.3-9.5 6.3S5 16.2 2.5 12z" />
      <circle {...F} cx="12" cy="12" r="3.2" />
    </>
  ),
  // pointed hat with a star
  wizard: () => (
    <>
      <path {...F} d="M13 2.5l5 14H6z" />
      <path {...S} d="M3 18.5c3 1.3 15 1.3 18 0" />
      <path fill="var(--oxblood, #5b2a1a)" d="M12 9.5l.8 1.6 1.7.2-1.3 1.2.3 1.7-1.5-.8-1.5.8.3-1.7-1.3-1.2 1.7-.2z" />
    </>
  ),
  // #69: a mind giving off waves (head outline with ripples)
  psion: () => (
    <>
      <circle {...F} cx="12" cy="12" r="3.4" />
      <path {...S} d="M6.8 7.2a7 7 0 0 0 0 9.6M17.2 7.2a7 7 0 0 1 0 9.6" />
      <path {...S} d="M3.8 4.6a11 11 0 0 0 0 14.8M20.2 4.6a11 11 0 0 1 0 14.8" />
    </>
  ),
};

// unknown class: a die
const FALLBACK = () => (
  <>
    <path {...S} d="M12 2.5l8.5 5v9L12 21.5l-8.5-5v-9z" />
    <path {...S} d="M12 7.5l4 7H8z" />
  </>
);

export function ClassIcon({ classId, size = 18 }: { classId: string; size?: number }) {
  const Icon = ICONS[classId] ?? FALLBACK;
  return (
    <svg class="class-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <Icon />
    </svg>
  );
}

export const CLASS_ICON_IDS = Object.keys(ICONS);
