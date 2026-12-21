// #64: Tabaxi and Githzerai (Monsters of the Multiverse 2022) from data/extra/motm-2022-species.json.
import { describe, expect, it } from 'vitest';
import { data, rules } from './testData.ts';
import { buildRecord, emptyDraft, findSpecies, speciesSpells, stepProblems, type Draft } from './rules.ts';
import { applyLevelUp, levelUpDraft } from './levelUp.ts';
import { derivePools, findPool, freeCastKey, longRest, shortRest, spend } from './resources.ts';
import { sourceTag } from '../components/cardFormat.ts';

const PSIONICS = 'species-githzerai-githzerai-psionics';
const draft = (over: Partial<Draft>): Draft => ({ ...emptyDraft(), name: 'Test', ...over });
const gith = (level: number, ability = 'Intelligence') =>
  buildRecord(
    data,
    draft({ classId: 'fighter', level, speciesId: 'githzerai', backgroundId: 'sage', choices: { ...emptyDraft().choices, species: { [PSIONICS]: ability } } }),
    { id: 'gith', now: new Date('2026-12-21T10:00:00Z') },
  );

describe('#64 Tabaxi and Githzerai', () => {
  it('are species with a "2022" tag and no ability score increases', () => {
    for (const id of ['tabaxi', 'githzerai']) {
      const s = findSpecies(rules, id)!;
      expect(s.source).toBe('MotM 2022');
      expect(sourceTag(s)).toBe('2022');
      expect(s.notes).toMatch(/background gives your ability score increases/);
      for (const t of s.traits) expect(data.cards.get(t)?.source, t).toBe('MotM 2022');
    }
  });

  it('Tabaxi: Small/Medium choice; Cat\'s Claws is an unarmed attack action; Feline Agility shows its recharge', () => {
    const s = findSpecies(rules, 'tabaxi')!;
    expect(s.choices).toEqual([{ card: 'species-tabaxi-size', name: 'Size', options: ['Medium', 'Small'], detail: true }]);
    expect(stepProblems('species', data, draft({ speciesId: 'tabaxi' }), false)).toEqual(['Pick your Size.']);
    const claws = data.cards.get('species-tabaxi-cats-claws')!;
    expect(claws).toMatchObject({ type: 'action', actionCost: 'action' });
    expect(claws.summary).toMatch(/Unarmed Strike.*1d6.*Slashing.*Climb Speed/);
    expect(data.cards.get('species-tabaxi-feline-agility')!.summary).toMatch(/Recharge: move 0 feet/);
  });

  it('Githzerai Psionics: Mage Hand at 1, Shield at 3, Detect Thoughts at 5, as one spell group', () => {
    expect(gith(1).spells.extra).toEqual([{ source: PSIONICS, list: 'wizard', cantrips: ['spell-mage-hand'], spells: [] }]);
    expect(gith(3).spells.extra[0].spells).toEqual(['spell-shield']);
    expect(gith(5, 'Wisdom').spells.extra).toEqual([
      { source: PSIONICS, list: 'cleric', cantrips: ['spell-mage-hand'], spells: ['spell-shield', 'spell-detect-thoughts'] },
    ]);
    expect(stepProblems('species', data, draft({ speciesId: 'githzerai' }), false)).toEqual(['Pick your Spellcasting ability for Githzerai Psionics.']);
    expect(speciesSpells(data, draft({ speciesId: 'tabaxi', level: 20 }))).toEqual([]);
  });

  it('a Level Up to 5 adds Detect Thoughts without duplicating the group', () => {
    const r = gith(4);
    const next = applyLevelUp(data, r, levelUpDraft(r), new Date('2026-12-22T10:00:00Z'));
    expect(next.spells.extra).toHaveLength(1);
    expect(next.spells.extra[0].spells).toEqual(['spell-shield', 'spell-detect-thoughts']);
    expect(next.levelHistory.at(-1)!.gained).toContain('spell-detect-thoughts');
  });

  it('each leveled spell has one free cast that only a Long Rest gives back', () => {
    const r = gith(5);
    const pools = derivePools(r, data);
    expect(pools.filter((p) => p.key.startsWith('free-cast:')).map((p) => [p.title, p.max, p.shortRest])).toEqual([
      ['Shield (free cast)', 1, 0],
      ['Detect Thoughts (free cast)', 1, 0],
    ]);
    expect(findPool(derivePools(gith(4), data), freeCastKey('spell-detect-thoughts'))).toBeUndefined();
    const shield = findPool(pools, freeCastKey('spell-shield'))!;
    const spent = spend(r.resources, shield);
    if (!spent.ok) throw new Error(spent.hint);
    const after = { ...r, resources: spent.counters };
    expect(findPool(derivePools(after, data), shield.key)!.left).toBe(0);
    const short = shortRest(after.resources, derivePools(after, data)).counters;
    expect(findPool(derivePools({ ...r, resources: short }, data), shield.key)!.left).toBe(0);
    const long = longRest(after.resources, derivePools(after, data)).counters;
    expect(findPool(derivePools({ ...r, resources: long }, data), shield.key)!.left).toBe(1);
  });
});
