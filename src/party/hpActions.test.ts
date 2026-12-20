// #35 (PR 45): HP changes at the party table use #30's rules (hp.ts).
import { describe, expect, it } from 'vitest';
import { EMPTY_HEALTH, type Health } from '../character/hp';
import { clearTemp, deathSaveChange, hpChange, numbersWithHealth } from './hpActions';
import { EMPTY_NUMBERS } from './model';

const hp = (over: Partial<Health> = {}): Health => ({ ...EMPTY_HEALTH, maxHp: 30, hp: 20, ...over });
const next = (o: ReturnType<typeof hpChange>) => {
  if (!('next' in o)) throw new Error(`hint: ${o.hint}`);
  return o;
};

describe('hpChange', () => {
  it('damage eats temporary HP first', () => {
    const o = next(hpChange(hp({ tempHp: 5 }), 'damage', 8));
    expect(o.next).toMatchObject({ hp: 17, tempHp: 0 });
    expect(o.message).toBe('Took 8 damage (5 from temporary HP). 17/30 HP.');
  });
  it('damage to 0 HP: dying; at 0 HP: a death save failure; massive damage kills', () => {
    const down = next(hpChange(hp(), 'damage', 25));
    expect(down.next.hp).toBe(0);
    expect(down.message).toMatch(/Down to 0 HP/);
    const fail = next(hpChange(down.next, 'damage', 3));
    expect(fail.next.deathSaves.failures).toBe(1);
    expect(fail.message).toMatch(/1 death save failure/);
    const dead = next(hpChange(hp({ hp: 5 }), 'damage', 40));
    expect(dead.next.deathSaves.failures).toBe(3);
    expect(dead.message).toMatch(/Massive damage/);
  });
  it('heal caps at max and clears death saves at 0 HP', () => {
    expect(next(hpChange(hp(), 'heal', 50)).next.hp).toBe(30);
    const up = next(hpChange(hp({ hp: 0, deathSaves: { successes: 1, failures: 2 } }), 'heal', 4));
    expect(up.next).toMatchObject({ hp: 4, deathSaves: { successes: 0, failures: 0 } });
    expect(up.message).toMatch(/Death saves cleared/);
    expect(hpChange(hp({ hp: 30 }), 'heal', 3)).toEqual({ hint: 'Already at full HP.' });
  });
  it("temporary HP don't stack: the higher stays", () => {
    expect(next(hpChange(hp({ tempHp: 3 }), 'temp', 7)).next.tempHp).toBe(7);
    expect(hpChange(hp({ tempHp: 8 }), 'temp', 5)).toHaveProperty('hint');
    expect(next(clearTemp(hp({ tempHp: 8 }))).next.tempHp).toBe(0);
  });
  it('no max HP yet: a hint, nothing changes', () => {
    expect(hpChange({ ...EMPTY_HEALTH }, 'damage', 3)).toHaveProperty('hint');
  });
  it('death save pips', () => {
    const o = next(deathSaveChange(hp({ hp: 0 }), 'successes', 3));
    expect(o.next.deathSaves.successes).toBe(3);
    expect(o.message).toMatch(/Stable/);
  });
  it('numbersWithHealth keeps slots and uses', () => {
    const n = { ...EMPTY_NUMBERS, slotsSpent: { '1': 2 }, resourcesSpent: { x: 1 } };
    expect(numbersWithHealth(n, hp({ tempHp: 2, conditions: ['prone'] }))).toEqual({
      ...n,
      hp: { current: 20, max: 30, temp: 2 },
      deathSaves: { successes: 0, failures: 0 },
      conditions: ['prone'],
      exhaustion: 0,
    });
  });
});
