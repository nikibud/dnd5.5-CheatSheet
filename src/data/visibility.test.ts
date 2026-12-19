import { describe, expect, it } from 'vitest';
import type { Card } from './cardSchema.ts';
import type { SpeciesInfo } from './rulesSchema.ts';
import { getShow2014, isHiddenByDefault, isVisible, setShow2014 } from './visibility.ts';

const card = (extra: Partial<Card>) => ({ tags: [], ...extra }) as Card;
const species = (extra: Partial<SpeciesInfo>) => ({ tags: [], ...extra }) as SpeciesInfo;

describe('visibility', () => {
  it('hides replaced, tagged and flagged items by default', () => {
    expect(isHiddenByDefault(card({ replacedBy: 'spell-befuddlement' }))).toBe(true);
    expect(isHiddenByDefault(card({ tags: ['2014', 'hidden-by-default'] }))).toBe(true);
    expect(isHiddenByDefault(species({ hiddenByDefault: true }))).toBe(true);
    expect(isHiddenByDefault(card({ tags: ['2014'] }))).toBe(false);
  });
  it('shows everything when show2014 is on', () => {
    const c = card({ replacedBy: 'x' });
    expect(isVisible(c, false)).toBe(false);
    expect(isVisible(c, true)).toBe(true);
  });
  it('stores the switch', () => {
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(getShow2014(s)).toBe(false);
    setShow2014(true, s);
    expect(getShow2014(s)).toBe(true);
  });
});
