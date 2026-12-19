// One small icon per card type, so type is never shown by colour alone (WCAG 1.4.1).
// Inline SVG with currentColor: no downloads, crisp at any size, tinted by CSS.
import type { CardType } from '../data/cardSchema.ts';

const PATHS: Record<CardType, string> = {
  // four-point sparkle
  spell: 'M12 1.5l2.4 8.1 8.1 2.4-8.1 2.4L12 22.5l-2.4-8.1L1.5 12l8.1-2.4z',
  // sword
  action:
    'M21.5 2.5v3.2L11 16.2 7.8 13 18.3 2.5zM4.6 13.1l6.3 6.3-1.6 1.6-1.9-1.9-3 3-1.6-1.6 3-3-1.9-1.9z',
  // lightning bolt
  'bonus-action': 'M13.5 1.5L4 13.5h6.5L9 22.5l10-12.5h-6.5z',
  // shield
  reaction: 'M12 1.5l8.5 3.2v6.1c0 5.4-3.6 10-8.5 11.7-4.9-1.7-8.5-6.3-8.5-11.7V4.7z',
  // open eye (always-on)
  passive:
    'M12 4.5C6.4 4.5 2.4 8.6 1 12c1.4 3.4 5.4 7.5 11 7.5s9.6-4.1 11-7.5c-1.4-3.4-5.4-7.5-11-7.5zm0 12.3a4.8 4.8 0 1 1 0-9.6 4.8 4.8 0 0 1 0 9.6zm0-2.6a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z',
};

export function TypeIcon(props: { type: CardType; size?: number }) {
  const size = props.size ?? 20;
  return (
    <svg
      class="type-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[props.type]} fill="currentColor" fill-rule="evenodd" />
    </svg>
  );
}
