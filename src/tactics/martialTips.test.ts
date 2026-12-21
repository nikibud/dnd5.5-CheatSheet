// What sample characters of the martial classes see on the Tactics tab (#52): every group has a
// real tip (not only a general idea) at the key levels, and no tip shows before its features.
import { describe, expect, it } from 'vitest';
import { characterCards } from '../character/characterTabs.ts';
import { data } from '../character/testData.ts';
import type { CharacterRecord } from '../character/schema.ts';
import { ownedCards, tacticsFor } from './engine.ts';
import { tipCards, type TacticsFile } from './tacticsSchema.ts';
import { MARTIAL_CLASSES, martialSample } from './testMartial.ts';

const files = Object.values(import.meta.glob<TacticsFile>('../../data/tactics/*.json', { eager: true, import: 'default' }));
const fileFor = (classId: string) => files.find((f) => f.classId === classId)!;
const groupsFor = (r: CharacterRecord) => tacticsFor(fileFor(r.classId), r, ownedCards(characterCards(r, data)), data.cards);
const shownIds = (r: CharacterRecord) => groupsFor(r).flatMap((g) => g.tips.map((t) => t.tip.id));

describe('martial tips for sample characters', () => {
  for (const classId of MARTIAL_CLASSES)
    for (const level of [1, 2, 3, 5, 7, 11, 15, 20])
      it(`${classId} ${level}: a real tip in every group, only cards they have, nothing above their level`, () => {
        const record = martialSample(data, classId, level);
        const owned = new Set(characterCards(record, data).map((c) => c.id));
        for (const g of groupsFor(record)) {
          expect(g.tips.length, `${g.group} at level ${level}`).toBeGreaterThan(0);
          for (const { tip } of g.tips) {
            expect(tip.minLevel, tip.id).toBeLessThanOrEqual(level);
            if (tip.subclass) expect(tip.subclass, tip.id).toBe(record.subclassId);
            for (const id of tipCards(tip)) expect(owned.has(id), `${tip.id} → ${id}`).toBe(true);
          }
        }
      });

  it('level 1 characters see no tips for features they get later', () => {
    expect(shownIds(martialSample(data, 'barbarian', 1)).filter((id) => /reckless|berserker/.test(id))).toEqual([]);
    expect(shownIds(martialSample(data, 'fighter', 1)).filter((id) => /surge|champion/.test(id))).toEqual([]);
    expect(shownIds(martialSample(data, 'paladin', 1)).filter((id) => /smite-crit|one-slot|devotion|aura/.test(id))).toEqual([]);
    expect(shownIds(martialSample(data, 'monk', 1)).filter((id) => /flurry|patient|stun/.test(id))).toEqual([]);
  });

  it('spell tips show only with the spell prepared, and the group falls back to a card type', () => {
    const paladin = martialSample(data, 'paladin', 1);
    expect(shownIds(paladin)).toContain('paladin-open-bless');
    const noSpells = { ...paladin, spells: { ...paladin.spells, prepared: [] } };
    const ids = shownIds(noSpells);
    expect(ids).not.toContain('paladin-open-bless');
    expect(ids).not.toContain('paladin-turn-searing');
    // Weapon Mastery still gives an opening tip without spells.
    expect(ids).toContain('paladin-open-mastery');
  });

  it("Hunter's Mark tips use the Favored Enemy feature every Ranger has, not a spell pick", () => {
    const ids = shownIds(martialSample(data, 'ranger', 3));
    expect(ids).toEqual(expect.arrayContaining(['ranger-open-mark', 'ranger-turn-move-mark', 'hunter-open-lore']));
  });
});
