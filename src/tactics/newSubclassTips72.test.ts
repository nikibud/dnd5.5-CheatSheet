// #72: tips for the PHB 2024 Barbarian, Bard and Cleric subclasses added in #65. Sample characters
// of each subclass see real subclass tips in every group at the key levels, only for cards they
// have, and tips built on later features or domain spells unlock at the right level.
import { describe, expect, it } from 'vitest';
import { characterCards } from '../character/characterTabs.ts';
import { data } from '../character/testData.ts';
import type { CharacterRecord } from '../character/schema.ts';
import { ownedCards, tacticsFor } from './engine.ts';
import { tipCards, type TacticsFile } from './tacticsSchema.ts';
import { subclassSample, type SubclassSample } from './testSubclasses.ts';
import { SUBCLASS_SAMPLES_72 as SAMPLES } from './testSubclasses72.ts';

const files = Object.values(import.meta.glob<TacticsFile>('../../data/tactics/*.json', { eager: true, import: 'default' }));
const sample = (s: SubclassSample, level: number, override: Partial<SubclassSample> = {}) => subclassSample(data, s, level, override);
const bySub = (id: string) => SAMPLES.find((s) => s.subclassId === id)!;

const groupsFor = (r: CharacterRecord) =>
  tacticsFor(files.find((f) => f.classId === r.classId), r, ownedCards(characterCards(r, data)), data.cards);
const ids = (r: CharacterRecord) => groupsFor(r).flatMap((g) => g.tips.map((t) => t.tip.id));

describe('tips for the new Barbarian, Bard and Cleric subclasses (#72)', () => {
  for (const s of SAMPLES)
    for (const level of [3, 6, 7, 11, 17])
      it(`${s.subclassId} ${level}: a subclass tip in every group, only cards they have, nothing above their level`, () => {
        const r = sample(s, level);
        const owned = new Set(characterCards(r, data).map((c) => c.id));
        for (const g of groupsFor(r)) {
          expect(g.tips.filter((t) => t.tip.subclass === s.subclassId).length, `${g.group} at level ${level}`).toBeGreaterThan(0);
          for (const { tip } of g.tips) {
            expect(tip.minLevel, tip.id).toBeLessThanOrEqual(level);
            if (tip.maxLevel) expect(tip.maxLevel, tip.id).toBeGreaterThanOrEqual(level);
            if (tip.subclass) expect(tip.subclass, tip.id).toBe(s.subclassId);
            for (const id of tipCards(tip)) expect(owned.has(id), `${tip.id} → ${id}`).toBe(true);
          }
        }
      });

  it('each new subclass has 15–30 tips, with tips unlocking after level 3', () => {
    for (const s of SAMPLES) {
      const tips = files.find((f) => f.classId === s.classId)!.tips.filter((t) => t.subclass === s.subclassId);
      expect(tips.length, s.subclassId).toBeGreaterThanOrEqual(15);
      expect(tips.length, s.subclassId).toBeLessThanOrEqual(30);
      expect(tips.filter((t) => t.minLevel > 3).length, s.subclassId).toBeGreaterThanOrEqual(4);
    }
  });

  it('Wild Heart ritual tips show from 3 without spell picks; Power of the Wilds tips wait for 14', () => {
    const wh = bySub('path-of-the-wild-heart');
    expect(ids(sample(wh, 3))).toEqual(expect.arrayContaining(['wild-heart-ooc-speak-animals', 'wild-heart-ooc-beast-sense']));
    expect(ids(sample(wh, 13)).filter((id) => /falcon|ram|lion/.test(id))).toEqual([]);
    expect(ids(sample(wh, 14))).toEqual(expect.arrayContaining(['wild-heart-open-falcon', 'wild-heart-turn-ram', 'wild-heart-turn-lion']));
  });

  it('World Tree: Branches tips from 6, Battering Roots from 10, Travel from 14', () => {
    const wt = bySub('path-of-the-world-tree');
    const at = (l: number) => ids(sample(wt, l));
    expect(at(5).filter((id) => /branches|runner|healer/.test(id))).toEqual([]);
    expect(at(6)).toEqual(expect.arrayContaining(['world-tree-open-branches-caster', 'world-tree-trouble-runner']));
    expect(at(9)).not.toContain('world-tree-turn-topple');
    expect(at(10)).toContain('world-tree-turn-topple');
    expect(at(14)).toEqual(expect.arrayContaining(['world-tree-open-travel', 'world-tree-trouble-retreat']));
  });

  it('Light and War domain spell tips follow the domain spell levels', () => {
    const light = bySub('light-domain');
    expect(ids(sample(light, 4))).not.toContain('light-open-fireball');
    expect(ids(sample(light, 5))).toContain('light-open-fireball');
    expect(ids(sample(light, 9))).toEqual(expect.arrayContaining(['light-turn-flame-strike', 'light-ooc-scrying']));
    const war = bySub('war-domain');
    expect(ids(sample(war, 6))).toEqual(expect.arrayContaining(['war-open-shield-of-faith', 'war-open-spiritual-weapon']));
    expect(ids(sample(war, 9))).toEqual(expect.arrayContaining(['war-open-hold-monster', 'war-turn-steel-wind']));
  });

  it('Valor tips follow prepared spells and the pre-Extra Attack tip retires at 6', () => {
    const valor = bySub('college-of-valor');
    expect(ids(sample(valor, 5))).toContain('valor-turn-cantrip-early');
    expect(ids(sample(valor, 6))).not.toContain('valor-turn-cantrip-early');
    expect(ids(sample(valor, 6))).toContain('valor-open-hold-crit');
    expect(ids(sample(valor, 6, { prepared: ['spell-healing-word'] }))).not.toContain('valor-open-hold-crit');
  });
});
