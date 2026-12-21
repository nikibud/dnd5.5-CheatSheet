// #74: tips for the PHB 2024 Paladin, Ranger and Rogue subclasses added in #67. Sample characters
// of each subclass see real subclass tips in every group at the key levels, only for cards they
// have; the Beast Master's companion tips follow the beast the player picked, and the Arcane
// Trickster's spell tips follow its own spell table.
import { describe, expect, it } from 'vitest';
import { characterCards } from '../character/characterTabs.ts';
import { data } from '../character/testData.ts';
import type { CharacterRecord } from '../character/schema.ts';
import { ownedCards, tacticsFor } from './engine.ts';
import { tipCards, type TacticsFile } from './tacticsSchema.ts';
import { COMPANION, SUBCLASS_SAMPLES_74 as SAMPLES, beastOf, subclassSample74, type SubclassSample74 } from './testSubclasses74.ts';

const files = Object.values(import.meta.glob<TacticsFile>('../../data/tactics/*.json', { eager: true, import: 'default' }));
const sample = (s: SubclassSample74, level: number, override: Partial<SubclassSample74> = {}) => subclassSample74(data, s, level, override);
const find = (id: string) => SAMPLES.find((s) => s.subclassId === id)!;

const groupsFor = (r: CharacterRecord) =>
  tacticsFor(files.find((f) => f.classId === r.classId), r, ownedCards(characterCards(r, data)), data.cards);
const ids = (r: CharacterRecord) => groupsFor(r).flatMap((g) => g.tips.map((t) => t.tip.id));

describe('tips for the new Paladin, Ranger and Rogue subclasses (#74)', () => {
  for (const s of SAMPLES)
    for (const level of [3, 5, 7, 9, 11, 13, 17, 20])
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

  it('Beast Master companion tips follow the beast the player picked', () => {
    const bm = find('beast-master');
    const pick = (kind: 'land' | 'sea' | 'sky') => ids(sample(bm, 3, { options: { [COMPANION]: [beastOf(kind)] } }));
    expect(pick('land')).toEqual(expect.arrayContaining(['beast-open-land-charge', 'beast-turn-land-prone', 'beast-trouble-land-climb']));
    expect(pick('sea')).toEqual(expect.arrayContaining(['beast-open-sea-grab', 'beast-turn-sea-hold', 'beast-trouble-sea-land']));
    expect(pick('sky')).toEqual(expect.arrayContaining(['beast-open-sky-backline', 'beast-turn-sky-flyby', 'beast-ooc-sky-scout']));
    for (const kind of ['land', 'sea', 'sky'] as const) {
      const others = (['land', 'sea', 'sky'] as const).filter((k) => k !== kind);
      expect(pick(kind).filter((id) => others.some((o) => id.includes(`-${o}-`))), kind).toEqual([]);
      // Tips for the companion in general show whatever the beast.
      expect(pick(kind)).toEqual(expect.arrayContaining(['beast-open-front', 'beast-turn-mark-or-command', 'beast-trouble-revive']));
    }
  });

  it('Arcane Trickster spell tips follow its own spell table (Invisibility at 7, Hypnotic Pattern at 13)', () => {
    const at = find('arcane-trickster');
    expect(ids(sample(at, 3))).toEqual(expect.arrayContaining(['trickster-open-sleep', 'trickster-trouble-shield', 'trickster-turn-familiar']));
    expect(ids(sample(at, 6)).filter((id) => ['trickster-open-invisible', 'trickster-trouble-mirror'].includes(id))).toEqual([]);
    expect(ids(sample(at, 7))).toEqual(expect.arrayContaining(['trickster-open-invisible', 'trickster-trouble-mirror']));
    expect(ids(sample(at, 12))).not.toContain('trickster-open-pattern');
    expect(ids(sample(at, 13))).toContain('trickster-open-pattern');
    // Without the spell prepared, its tips don't show.
    expect(ids(sample(at, 7, { prepared: [] }))).not.toContain('trickster-open-invisible');
  });

  it('Paladin oath tips unlock with their features: Alacrity at 7, Glorious Defense at 15', () => {
    const glory = find('oath-of-glory');
    expect(ids(sample(glory, 3))).toEqual(expect.arrayContaining(['glory-turn-inspiring-smite', 'glory-trouble-grappled']));
    expect(ids(sample(glory, 6))).not.toContain('glory-open-alacrity');
    expect(ids(sample(glory, 7))).toContain('glory-open-alacrity');
    expect(ids(sample(glory, 14))).not.toContain('glory-trouble-glorious-defense');
    expect(ids(sample(glory, 15))).toContain('glory-trouble-glorious-defense');
  });
});
