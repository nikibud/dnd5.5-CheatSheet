// Tab icon of the Tactics tab (#49): a compass star, original SVG.
export function TacticsIcon({ size = 22 }: { size?: number }) {
  return (
    <svg class="type-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M12 1.5l2.6 7.9L22.5 12l-7.9 2.6L12 22.5l-2.6-7.9L1.5 12l7.9-2.6zm0 6.8a3.7 3.7 0 1 0 0 7.4 3.7 3.7 0 0 0 0-7.4zm0 2a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z"
      />
    </svg>
  );
}
