import { describe, expect, it } from 'vitest';
import { EMPTY_NUMBERS } from './model';
import { numbersLine } from './numbersText';

describe('numbersLine (#34)', () => {
  it('HP, temp, conditions, exhaustion, slots and uses', () => {
    expect(
      numbersLine({ ...EMPTY_NUMBERS, hp: { current: 24, max: 31, temp: 5 }, conditions: ['poisoned'], exhaustion: 1, slotsSpent: { '1': 2 }, resourcesSpent: { a: 1 } }),
    ).toBe('24/31 HP · +5 temp · Poisoned · Exhaustion 1 · 2 slots used · 1 use spent');
  });
  it('no max HP yet; death saves at 0 HP', () => {
    expect(numbersLine(EMPTY_NUMBERS)).toBe('HP not set');
    expect(numbersLine({ ...EMPTY_NUMBERS, hp: { current: 0, max: 10, temp: 0 }, deathSaves: { successes: 1, failures: 2 } })).toBe('0/10 HP · death saves 1✓ 2✗');
  });
});
