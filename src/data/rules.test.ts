import { describe, expect, it } from 'vitest';
import type { Uses } from './cardSchema.ts';
import type { RulesFile } from './rulesSchema.ts';
import { classLevel, featuresAt, featuresUpTo, proficiencyBonus, shortRestRegain, usesMax } from './rules.ts';

const rules = {
  schemaVersion: 1,
  attribution: ['x'],
  classes: [
    {
      id: 'monk',
      levels: Array.from({ length: 20 }, (_, i) => ({
        level: i + 1,
        proficiencyBonus: proficiencyBonus(i + 1),
        features: i === 0 ? ['a'] : i === 1 ? ['b', 'a'] : [],
        ...(i === 2 ? { subclassFeature: true } : {}),
      })),
    },
  ],
  subclasses: [{ id: 'open-hand', classId: 'monk', features: { '3': ['s3'] } }],
  species: [],
  backgrounds: [],
} as unknown as RulesFile;

describe('usesMax', () => {
  it('handles every kind of max', () => {
    expect(usesMax({ max: 2, recharge: 'long-rest' }, { level: 1 })).toBe(2);
    expect(usesMax({ max: 'proficiency-bonus', recharge: 'long-rest' }, { level: 9 })).toBe(4);
    expect(usesMax({ max: 'proficiency-bonus', recharge: 'long-rest' }, { level: 9, proficiencyBonus: 5 })).toBe(5);
    const table: Uses = { max: { byLevel: { '2': 2, '6': 3, '17': 4 } }, recharge: 'long-rest' };
    expect([1, 2, 5, 6, 16, 17, 20].map((level) => usesMax(table, { level }))).toEqual([undefined, 2, 2, 3, 3, 4, 4]);
    const mod: Uses = { max: { abilityModifier: 'cha', min: 1 }, recharge: 'long-rest' };
    expect(usesMax(mod, { level: 1 })).toBeUndefined();
    expect(usesMax(mod, { level: 1, abilityModifiers: { cha: 4 } })).toBe(4);
    expect(usesMax(mod, { level: 1, abilityModifiers: { cha: -2 } })).toBe(1);
  });
});

describe('shortRestRegain', () => {
  it('follows recharge, regainOnShortRest and shortRestFromLevel', () => {
    expect(shortRestRegain({ max: 3, recharge: 'short-rest' }, { level: 1 })).toBe(3);
    expect(shortRestRegain({ max: 3, recharge: 'long-rest' }, { level: 1 })).toBe(0);
    expect(shortRestRegain({ max: 3, recharge: 'long-rest', regainOnShortRest: 1 }, { level: 1 })).toBe(1);
    const bardic: Uses = { max: 3, recharge: 'long-rest', shortRestFromLevel: 5 };
    expect(shortRestRegain(bardic, { level: 4 })).toBe(0);
    expect(shortRestRegain(bardic, { level: 5 })).toBe(3);
  });
});

describe('level tables', () => {
  it('proficiencyBonus follows the character level', () => {
    expect([1, 4, 5, 8, 9, 13, 17, 20].map(proficiencyBonus)).toEqual([2, 2, 3, 3, 4, 5, 6, 6]);
  });

  it('classLevel returns the row and rejects bad input', () => {
    expect(classLevel(rules, 'monk', 2).features).toEqual(['b', 'a']);
    expect(() => classLevel(rules, 'monk', 0)).toThrow('1–20');
    expect(() => classLevel(rules, 'wizard', 1)).toThrow('Unknown class');
  });

  it('featuresAt adds subclass features; featuresUpTo removes repeats', () => {
    expect(featuresAt(rules, 'monk', 3)).toEqual([]);
    expect(featuresAt(rules, 'monk', 3, 'open-hand')).toEqual(['s3']);
    expect(() => featuresAt(rules, 'monk', 3, 'nope')).toThrow('subclass');
    expect(featuresUpTo(rules, 'monk', 3, 'open-hand')).toEqual(['a', 'b', 's3']);
  });
});
