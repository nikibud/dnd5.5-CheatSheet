import { describe, expect, it } from 'vitest';
import {
  isLowHp,
  CONDITIONS,
  CONDITION_IDS,
  EMPTY_HEALTH,
  addTempHp,
  damage,
  exhaustionEffects,
  heal,
  healthState,
  hpLabel,
  longRestHealth,
  normalizeHealth,
  readHealth,
  sameHealth,
  setCondition,
  setDeathSaves,
  setExhaustion,
  setMaxHp,
  showsDeathSaves,
  toggleCondition,
  type Health,
} from './hp.ts';

const at = (hp: number, max = 31, more: Partial<Health> = {}): Health => ({ ...normalizeHealth({ maxHp: max, hp }), ...more });

describe('reading health', () => {
  it('a character saved before #30 (no health) reads as "max HP not set"', () => {
    expect(readHealth({})).toEqual({ ...EMPTY_HEALTH, deathSaves: { successes: 0, failures: 0 }, conditions: [] });
    expect(healthState(readHealth({}))).toBe('unset');
    expect(hpLabel(readHealth({}))).toBe('Max HP not set');
  });

  it('clamps bad numbers and drops unknown conditions', () => {
    const h = normalizeHealth({ maxHp: 20, hp: 50, tempHp: -3, deathSaves: { successes: 9, failures: 'x' }, conditions: ['prone', 'nope', 'blinded', 'prone'], exhaustion: 8 });
    expect(h).toEqual({ maxHp: 20, hp: 20, tempHp: 0, deathSaves: { successes: 3, failures: 0 }, conditions: ['blinded', 'prone'], exhaustion: 6 });
  });

  it('has the 14 conditions of the 2024 rules, plus Exhaustion with levels', () => {
    expect(CONDITIONS.map((c) => c.name)).toEqual([
      'Blinded',
      'Charmed',
      'Deafened',
      'Frightened',
      'Grappled',
      'Incapacitated',
      'Invisible',
      'Paralyzed',
      'Petrified',
      'Poisoned',
      'Prone',
      'Restrained',
      'Stunned',
      'Unconscious',
    ]);
    expect(CONDITIONS.map((c) => c.id)).toEqual([...CONDITION_IDS]);
    expect(CONDITIONS.every((c) => c.icon && c.summary)).toBe(true);
  });
});

describe('max HP', () => {
  it('the first time, HP start full', () => {
    expect(setMaxHp(readHealth({}), 31)).toMatchObject({ maxHp: 31, hp: 31 });
  });
  it('at full HP a new max keeps you full; damaged HP only drop if above the new max', () => {
    expect(setMaxHp(at(31), 38)).toMatchObject({ maxHp: 38, hp: 38 });
    expect(setMaxHp(at(20), 38)).toMatchObject({ maxHp: 38, hp: 20 });
    expect(setMaxHp(at(20), 15)).toMatchObject({ maxHp: 15, hp: 15 });
    expect(setMaxHp(at(20), 0).maxHp).toBe(1);
    expect(setMaxHp(at(20), 5000).maxHp).toBe(999);
  });
});

describe('damage (2024)', () => {
  it('takes temporary HP first', () => {
    const r = damage(at(31, 31, { tempHp: 5 }), 7);
    expect(r).toMatchObject({ fromTemp: 5, fromHp: 2, failuresAdded: 0, instantDeath: false });
    expect(r.health).toMatchObject({ hp: 29, tempHp: 0 });
    expect(damage(at(31, 31, { tempHp: 8 }), 3).health).toMatchObject({ hp: 31, tempHp: 5 });
  });

  it('never goes below 0; reaching 0 shows death saves (none failed yet)', () => {
    const r = damage(at(5), 12);
    expect(r.health.hp).toBe(0);
    expect(r.failuresAdded).toBe(0);
    expect(showsDeathSaves(r.health)).toBe(true);
    expect(healthState(r.health)).toBe('dying');
  });

  it('damage at 0 HP is a death save failure (two from a Critical Hit)', () => {
    const down = at(0, 31, { deathSaves: { successes: 1, failures: 1 } });
    expect(damage(down, 3).health.deathSaves).toEqual({ successes: 1, failures: 2 });
    expect(damage(down, 3, { critical: true }).health.deathSaves).toEqual({ successes: 1, failures: 3 });
    expect(damage(at(0, 31, { deathSaves: { successes: 0, failures: 2 } }), 3, { critical: true }).failuresAdded).toBe(1);
  });

  it('massive damage: what is left after 0 HP ≥ max HP kills outright', () => {
    const r = damage(at(10, 20), 30);
    expect(r.instantDeath).toBe(true);
    expect(r.health.deathSaves.failures).toBe(3);
    expect(healthState(r.health)).toBe('dead');
    expect(damage(at(10, 20), 29).instantDeath).toBe(false);
    expect(damage(at(0, 20), 20).instantDeath).toBe(true);
  });

  it('0 or a not-set max changes nothing', () => {
    const h = at(10);
    expect(damage(h, 0).health).toBe(h);
    expect(damage(readHealth({}), 5).health).toEqual(readHealth({}));
  });
});

describe('healing', () => {
  it('never above max', () => {
    expect(heal(at(28), 10)).toMatchObject({ healed: 3, health: { hp: 31 } });
  });
  it('healing at 0 HP clears the death saves', () => {
    const r = heal(at(0, 31, { deathSaves: { successes: 2, failures: 2 } }), 1);
    expect(r.health).toMatchObject({ hp: 1, deathSaves: { successes: 0, failures: 0 } });
    expect(showsDeathSaves(r.health)).toBe(false);
  });
  it('a Stable character (3 successes) shows Stable', () => {
    expect(healthState(setDeathSaves(at(0), 'successes', 3))).toBe('stable');
  });
});

describe('temporary HP', () => {
  it('don’t stack: the higher amount is kept', () => {
    expect(addTempHp(at(10), 5)).toMatchObject({ changed: true, health: { tempHp: 5 } });
    expect(addTempHp(at(10, 31, { tempHp: 8 }), 5)).toMatchObject({ changed: false, health: { tempHp: 8 } });
    expect(addTempHp(at(10, 31, { tempHp: 8 }), 12)).toMatchObject({ changed: true, health: { tempHp: 12 } });
  });
  it('don’t heal or clear death saves', () => {
    const h = addTempHp(at(0, 31, { deathSaves: { successes: 1, failures: 1 } }), 5).health;
    expect(h).toMatchObject({ hp: 0, tempHp: 5, deathSaves: { successes: 1, failures: 1 } });
  });
});

describe('conditions and Exhaustion', () => {
  it('adds and removes conditions, kept in rules order, no duplicates', () => {
    let h = toggleCondition(at(10), 'prone');
    h = toggleCondition(h, 'blinded');
    h = setCondition(h, 'prone', true);
    expect(h.conditions).toEqual(['blinded', 'prone']);
    expect(toggleCondition(h, 'prone').conditions).toEqual(['blinded']);
  });
  it('Exhaustion is 0–6: −2 × level to D20 Tests, −5 ft × level Speed, dead at 6', () => {
    expect(setExhaustion(at(10), 9).exhaustion).toBe(6);
    expect(setExhaustion(at(10), -1).exhaustion).toBe(0);
    expect(exhaustionEffects(2)).toEqual({ d20: -4, speedFt: -10, dead: false });
    expect(exhaustionEffects(6).dead).toBe(true);
    expect(healthState(setExhaustion(at(10), 6))).toBe('dead');
  });
});

describe('Long Rest', () => {
  it('HP to max, temp HP and death saves cleared, Exhaustion −1, conditions kept', () => {
    const h = at(0, 31, { tempHp: 4, deathSaves: { successes: 2, failures: 1 }, exhaustion: 3, conditions: ['poisoned'] });
    expect(longRestHealth(h)).toEqual({ maxHp: 31, hp: 31, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: ['poisoned'], exhaustion: 2 });
    expect(longRestHealth(at(31)).exhaustion).toBe(0);
  });
  it('sameHealth tells when nothing changed', () => {
    expect(sameHealth(at(31), longRestHealth(at(31)))).toBe(true);
    expect(sameHealth(at(30), longRestHealth(at(30)))).toBe(false);
  });
});

describe('isLowHp (ring flickers red at 8 HP or less)', () => {
  it('is true from 8 HP down to 0, false above 8 or with no max HP', () => {
    const at = (hp: number) => ({ ...EMPTY_HEALTH, maxHp: 30, hp });
    expect(isLowHp(at(9))).toBe(false);
    expect(isLowHp(at(8))).toBe(true);
    expect(isLowHp(at(0))).toBe(true);
    expect(isLowHp({ ...EMPTY_HEALTH, maxHp: null, hp: 0 })).toBe(false);
  });
});
