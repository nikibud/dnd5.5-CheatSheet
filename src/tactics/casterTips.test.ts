// #53: the caster tips seen by sample characters. A level 5 character of each caster class (and a
// Circle of the Land Druid) sees real tips in every group, its subclass tips first; a level 1
// character sees no subclass tips and nothing that needs a later level.
import { describe, expect, it } from 'vitest';
import { characterCards } from '../character/characterTabs.ts';
import { druid5 } from '../character/testCharacters.ts';
import { data } from '../character/testData.ts';
import type { CharacterRecord } from '../character/schema.ts';
import { ownedCards, tacticsFor } from './engine.ts';
import type { TacticsFile } from './tacticsSchema.ts';
import { casterRecord } from './testCasters.ts';

const files = Object.values(import.meta.glob<TacticsFile>('../../data/tactics/*.json', { eager: true, import: 'default' }));
const fileFor = (classId: string) => files.find((f) => f.classId === classId);

const groupsFor = (r: CharacterRecord) =>
  tacticsFor(fileFor(r.classId), { classId: r.classId, subclassId: r.subclassId, level: r.level }, ownedCards(characterCards(r, data)), data.cards);

const SAMPLES: [string, () => CharacterRecord][] = [
  ...['bard', 'cleric', 'sorcerer', 'warlock', 'wizard'].map((c) => [c, () => casterRecord(data, c)] as [string, () => CharacterRecord]),
  ['druid (Land)', () => druid5(data)],
];

describe('caster tips for sample characters (#53)', () => {
  it.each(SAMPLES)('a level 5 %s sees at least 2 real tips in every group, subclass tips included', (_, make) => {
    const r = make();
    const groups = groupsFor(r);
    expect(groups.map((g) => g.group)).toEqual(['opening', 'every-turn', 'trouble', 'out-of-combat']);
    for (const g of groups) expect(g.tips.length, `${g.group}: ${g.tips.map((t) => t.tip.id).join(', ')}`).toBeGreaterThanOrEqual(2);
    const sub = groups.flatMap((g) => g.tips).filter((t) => t.tip.subclass === r.subclassId);
    expect(sub.length).toBeGreaterThanOrEqual(4);
  });

  it.each(['bard', 'cleric', 'sorcerer', 'warlock', 'wizard'])('a level 1 %s sees no subclass tips and nothing above level 1', (classId) => {
    const r = casterRecord(data, classId, 1);
    const shown = groupsFor(r).flatMap((g) => g.tips.map((t) => t.tip));
    expect(shown.length).toBeGreaterThanOrEqual(6);
    expect(shown.filter((t) => t.subclass || t.minLevel > 1)).toEqual([]);
  });

  it('a Land Druid sees Land tips, not Moon tips', () => {
    const ids = groupsFor(druid5(data)).flatMap((g) => g.tips.map((t) => t.tip.id));
    expect(ids.some((id) => id.startsWith('land-'))).toBe(true);
    expect(ids.some((id) => id.startsWith('moon-'))).toBe(false);
  });

  it('a tip with a card the character lacks is hidden: a Warlock without Hex sees no Hex tip', () => {
    const r = casterRecord(data, 'warlock');
    const noHex = { ...r, spells: { ...r.spells, prepared: r.spells.prepared.filter((s) => s !== 'spell-hex') } };
    const text = (rec: CharacterRecord) => groupsFor(rec).flatMap((g) => g.tips.map((t) => t.tip.id));
    expect(text(r)).toContain('warlock-open-hex');
    expect(text(noHex).some((id) => id.includes('hex'))).toBe(false);
  });
});
