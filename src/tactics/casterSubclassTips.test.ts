// #75: tips for the PHB 2024 Sorcerer, Warlock and Wizard subclasses added in #68, and for the
// playtest Psion and its Psykinetic subclass (#69). Sample characters of each subclass see real
// subclass tips in every group at the key levels, only for cards they have; the Psion gets a
// Tactics file of its own (so the tab shows), and the party's Elie (Wild Magic) and Barbengal
// (Githzerai Psykinetic) see the tips written for them.
import { describe, expect, it } from 'vitest';
import { characterCards } from '../character/characterTabs.ts';
import { data, rules } from '../character/testData.ts';
import type { CharacterRecord } from '../character/schema.ts';
import { ownedCards, tacticsFor } from './engine.ts';
import { tipCards, type TacticsFile } from './tacticsSchema.ts';
import { earliestLevel } from './validateTactics.ts';
import { hasTactics } from './loadTactics.ts';
import { CASTER_SUBCLASS_SAMPLES, casterSubclassSample, type CasterSubclassSample } from './testCasterSubclasses.ts';

const files = Object.values(import.meta.glob<TacticsFile>('../../data/tactics/*.json', { eager: true, import: 'default' }));
const SAMPLES = CASTER_SUBCLASS_SAMPLES;
const sample = (s: CasterSubclassSample, level: number, override: Partial<CasterSubclassSample> = {}) => casterSubclassSample(data, s, level, override);
const find = (id: string) => SAMPLES.find((s) => s.subclassId === id)!;
const ctx = { rules, cards: data.cards };

const groupsFor = (r: CharacterRecord) =>
  tacticsFor(files.find((f) => f.classId === r.classId), r, ownedCards(characterCards(r, data)), data.cards);
const ids = (r: CharacterRecord) => groupsFor(r).flatMap((g) => g.tips.map((t) => t.tip.id));

describe('tips for the new Sorcerer, Warlock and Wizard subclasses and the Psion (#75)', () => {
  it('covers every Sorcerer, Warlock, Wizard and Psion subclass in the rules', () => {
    const subs = rules.subclasses.filter((s) => ['sorcerer', 'warlock', 'wizard', 'psion'].includes(s.classId)).map((s) => s.id);
    const withTips = new Set(files.flatMap((f) => f.tips.map((t) => t.subclass)));
    expect(subs.filter((s) => !withTips.has(s))).toEqual([]);
  });

  for (const s of SAMPLES)
    for (const level of [3, 6, 7, 11, 17])
      it(`${s.subclassId} ${level}: a subclass tip in every group, only cards they have, nothing above their level`, () => {
        const r = sample(s, level);
        const owned = new Set(characterCards(r, data).map((c) => c.id));
        const groups = groupsFor(r);
        expect(groups).toHaveLength(4);
        for (const g of groups) {
          expect(g.tips.filter((t) => t.tip.subclass === s.subclassId).length, `${g.group} at level ${level}`).toBeGreaterThan(0);
          for (const { tip } of g.tips) {
            expect(tip.minLevel, tip.id).toBeLessThanOrEqual(level);
            if (tip.subclass) expect(tip.subclass, tip.id).toBe(s.subclassId);
            for (const id of tipCards(tip)) expect(owned.has(id), `${tip.id} → ${id}`).toBe(true);
          }
        }
      });

  it('each new subclass has 15–25 tips', () => {
    for (const s of SAMPLES) {
      const n = files.find((f) => f.classId === s.classId)!.tips.filter((t) => t.subclass === s.subclassId).length;
      expect(n, s.subclassId).toBeGreaterThanOrEqual(15);
      expect(n, s.subclassId).toBeLessThanOrEqual(25);
    }
  });

  it('the Psion has a tips file, so a level 1 Psion already sees class tips in every group', () => {
    expect(files.find((f) => f.classId === 'psion')).toBeTruthy();
    expect(hasTactics('psion')).toBe(true);
    const r = sample(find('psykinetic'), 1);
    for (const g of groupsFor(r)) expect(g.tips.length, g.group).toBeGreaterThan(0);
    expect(ids(r).filter((id) => id.startsWith('psyk-'))).toEqual([]);
  });

  it('Psionic Discipline tips follow the disciplines the player picked, from level 2', () => {
    const barb = find('psykinetic');
    expect(ids(sample(barb, 1))).not.toContain('psion-turn-inerrant');
    const picked = ids(sample(barb, 2, { options: { feature: 'feature-psion-psionic-discipline', ids: ['feature-psion-discipline-inerrant-aim', 'feature-psion-discipline-psionic-backlash'], count: () => 2 } }));
    expect(picked).toEqual(expect.arrayContaining(['psion-turn-inerrant', 'psion-trouble-backlash']));
    expect(picked).not.toContain('psion-turn-destructive');
    expect(picked).not.toContain('psion-trouble-guards');
  });

  it('Barbengal (Githzerai Psykinetic) sees Propel techniques at 3, his free Githzerai Shield, and Rebounding Field from 6', () => {
    const barb = find('psykinetic');
    expect(ids(sample(barb, 3))).toEqual(expect.arrayContaining(['psyk-turn-bolt', 'psyk-open-daggers-propel', 'psyk-trouble-gith-shield', 'psion-ooc-githzerai', 'psyk-ooc-mage-hand']));
    expect(ids(sample(barb, 3)).filter((id) => /trance|rebound/.test(id))).toEqual([]);
    expect(ids(sample(barb, 6))).toEqual(expect.arrayContaining(['psyk-open-trance', 'psyk-trouble-rebound', 'psyk-turn-trance-damage']));
    expect(ids(sample(barb, 14))).toContain('psyk-turn-heightened-tk');
    // Another species doesn't see the Githzerai tips.
    expect(ids(sample(barb, 6, { speciesId: 'human', species: {} })).filter((id) => /gith/.test(id))).toEqual([]);
  });

  it('Elie (Wild Magic) sees Tides of Chaos tips at 3 and Bend Luck from 6', () => {
    const elie = find('wild-magic-sorcery');
    expect(ids(sample(elie, 3))).toEqual(expect.arrayContaining(['wild-open-tides-initiative', 'wild-turn-tides-cycle', 'wild-trouble-hurt-no-surge', 'wild-ooc-recharge-safe']));
    expect(ids(sample(elie, 3)).filter((id) => /bend/.test(id))).toEqual([]);
    expect(ids(sample(elie, 6))).toEqual(expect.arrayContaining(['wild-open-bend-their-save', 'wild-turn-bend-ally', 'wild-trouble-bend-death-save']));
    expect(ids(sample(elie, 14))).toContain('wild-turn-controlled');
    expect(ids(sample(elie, 18))).toEqual(expect.arrayContaining(['wild-open-tamed-pick', 'wild-trouble-tamed-save']));
  });

  it('levels: disciplines count from Psionic Discipline (2), Psykinetic spells from their subclass level', () => {
    expect(earliestLevel('feature-psion-discipline-inerrant-aim', 'psion', undefined, ctx)).toBe(2);
    expect(earliestLevel('feature-psion-discipline-inerrant-aim', 'wizard', undefined, ctx)).toMatch(/not a Wizard feature/);
    expect(earliestLevel('spell-cloud-of-daggers', 'psion', 'psykinetic', ctx)).toBe(3);
    expect(earliestLevel('spell-slow', 'psion', 'psykinetic', ctx)).toBe(5);
    expect(earliestLevel('spell-wall-of-force', 'psion', 'psykinetic', ctx)).toBe(9);
    expect(earliestLevel('spell-slow', 'psion', undefined, ctx)).toMatch(/not on the Psion spell list/);
    expect(earliestLevel('spell-mage-hand', 'psion', undefined, ctx)).toBe(1);
    expect(earliestLevel('feature-psykinetic-rebounding-field', 'psion', 'psykinetic', ctx)).toBe(6);
  });
});
