// #73: tips for the PHB 2024 Druid, Fighter and Monk subclasses added in #66. Sample characters of
// each subclass see real subclass tips in every group at the key levels, only for cards they have,
// and the Battle Master's maneuver tips follow the maneuvers the player picked.
import { describe, expect, it } from 'vitest';
import { characterCards } from '../character/characterTabs.ts';
import { data } from '../character/testData.ts';
import type { CharacterRecord } from '../character/schema.ts';
import { ownedCards, tacticsFor } from './engine.ts';
import { tipCards, type TacticsFile } from './tacticsSchema.ts';
import { SUBCLASS_SAMPLES, subclassSample, type SubclassSample } from './testSubclasses.ts';

const files = Object.values(import.meta.glob<TacticsFile>('../../data/tactics/*.json', { eager: true, import: 'default' }));
const SAMPLES = SUBCLASS_SAMPLES;
const sample = (s: SubclassSample, level: number, override: Partial<SubclassSample> = {}) => subclassSample(data, s, level, override);

const groupsFor = (r: CharacterRecord) =>
  tacticsFor(files.find((f) => f.classId === r.classId), r, ownedCards(characterCards(r, data)), data.cards);

describe('tips for the new Druid, Fighter and Monk subclasses (#73)', () => {
  for (const s of SAMPLES)
    for (const level of [3, 6, 7, 11, 17])
      it(`${s.subclassId} ${level}: a subclass tip in every group, only cards they have, nothing above their level`, () => {
        const r = sample(s, level);
        const owned = new Set(characterCards(r, data).map((c) => c.id));
        for (const g of groupsFor(r)) {
          expect(g.tips.filter((t) => t.tip.subclass === s.subclassId).length, `${g.group} at level ${level}`).toBeGreaterThan(0);
          for (const { tip } of g.tips) {
            expect(tip.minLevel, tip.id).toBeLessThanOrEqual(level);
            if (tip.subclass) expect(tip.subclass, tip.id).toBe(s.subclassId);
            for (const id of tipCards(tip)) expect(owned.has(id), `${tip.id} → ${id}`).toBe(true);
          }
        }
      });

  it('each new subclass has 15–30 tips', () => {
    for (const s of SAMPLES) {
      const n = files.find((f) => f.classId === s.classId)!.tips.filter((t) => t.subclass === s.subclassId).length;
      expect(n, s.subclassId).toBeGreaterThanOrEqual(15);
      expect(n, s.subclassId).toBeLessThanOrEqual(30);
    }
  });

  it('Battle Master maneuver tips follow the maneuvers the player picked', () => {
    const bm = SAMPLES.find((s) => s.subclassId === 'battle-master')!;
    const ids = (r: CharacterRecord) => groupsFor(r).flatMap((g) => g.tips.map((t) => t.tip.id));
    const picked = ids(sample(bm, 3, { maneuvers: ['feature-battle-master-maneuver-trip-attack', 'feature-battle-master-maneuver-riposte', 'feature-battle-master-maneuver-parry'] }));
    expect(picked).toEqual(expect.arrayContaining(['battle-master-open-trip', 'battle-master-turn-riposte', 'battle-master-trouble-parry']));
    expect(picked).not.toContain('battle-master-turn-precision');
    expect(picked).not.toContain('battle-master-trouble-rally');
  });

  it('a Warrior of Shadow (the party has one) sees Darkness tips at 3 and Shadow Step tips from 6', () => {
    const shadow = SAMPLES.find((s) => s.subclassId === 'warrior-of-shadow')!;
    const ids = (level: number) => groupsFor(sample(shadow, level)).flatMap((g) => g.tips.map((t) => t.tip.id));
    expect(ids(3)).toEqual(expect.arrayContaining(['shadow-open-darkness-casters', 'shadow-turn-move-darkness', 'shadow-trouble-ally-pinned', 'shadow-ooc-darkvision']));
    expect(ids(3).filter((id) => /step|cloak/.test(id))).toEqual([]);
    expect(ids(6)).toEqual(expect.arrayContaining(['shadow-open-step-caster', 'shadow-trouble-grappled']));
    expect(ids(17)).toEqual(expect.arrayContaining(['shadow-open-cloak', 'shadow-turn-cloak-flurry']));
  });
});
