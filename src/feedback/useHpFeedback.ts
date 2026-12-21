// Watches the HP a screen shows and plays the hit / heal feedback when it changes (#50).
// One watcher per HP display: the character page's ring (HealthPanel) and the player's own card
// on the party table (PartyTable). Never on mount, never when the character changes (`key`).
import { useEffect, useRef } from 'preact/hooks';
import type { Health } from '../character/hp.ts';
import { hpFeedbackFor, playHpFeedback } from './hpFeedback.ts';

export function useHpFeedback(
  ref: { current: Element | null },
  health: Health | null,
  { key = '', enabled = true, shape = 'ring' }: { key?: string; enabled?: boolean; shape?: 'ring' | 'box' } = {},
): void {
  const last = useRef<{ key: string; health: Health | null } | null>(null);
  useEffect(() => {
    const before = last.current;
    last.current = { key, health };
    if (!enabled || !before || before.key !== key) return;
    const kind = hpFeedbackFor(before.health, health);
    if (kind) playHpFeedback(ref.current, kind, shape);
  }, [health?.hp, health?.tempHp, health?.maxHp, health?.deathSaves.failures, key, enabled]);
}
