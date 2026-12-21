// #66: PHB 2024 Druid, Fighter and Monk subclasses: Eldritch Knight spellcasting (a subclass's
// own third-caster table), Battle Master maneuvers, subclass resources and always-prepared spells.
import { describe, expect, it } from 'vitest';
import { data } from './testData.ts';
import { buildRecord, casting, emptyDraft, optionGroups, spellOptions, stepProblems, stepsFor, type Draft } from './rules.ts';
import { applyLevelUp, levelUpDraft, levelUpSteps, numberChanges } from './levelUp.ts';
import { derivePools, longRest, shortRest, cardUse, findPool } from './resources.ts';
import { character } from './testLevels.ts';
import { characterCards } from './characterTabs.ts';
import { findClass } from '../data/rules.ts';

const draft = (over: Partial<Draft>): Draft => ({ ...emptyDraft(), name: 'Test', speciesId: 'human', backgroundId: 'soldier', ...over });
const NOW = new Date('2026-12-21T10:00:00Z');

describe('Eldritch Knight spellcasting (third caster)', () => {
  const ek = (level: number) => casting(data.rules, 'fighter', level, undefined, 'eldritch-knight');

  it('casts Wizard spells with Intelligence from Fighter 3, with its own slot table', () => {
    expect(ek(3)).toMatchObject({ ability: 'int', kind: 'third', list: 'wizard', cantrips: 2, prepared: 3, maxSpellLevel: 1, slots: [{ level: 1, count: 2 }] });
    expect(ek(7)?.slots).toEqual([{ level: 1, count: 4 }, { level: 2, count: 2 }]);
    expect(ek(10)).toMatchObject({ cantrips: 3, prepared: 7 });
    expect(ek(19)).toMatchObject({ prepared: 12, maxSpellLevel: 4 });
    expect(ek(20)?.prepared).toBe(13);
  });

  it('is not a caster below level 3, as another subclass, or without a subclass', () => {
    expect(ek(2)).toBeUndefined();
    expect(casting(data.rules, 'fighter', 5, undefined, 'champion')).toBeUndefined();
    expect(casting(data.rules, 'fighter', 5)).toBeUndefined();
    // A full caster is unchanged.
    expect(casting(data.rules, 'wizard', 3, undefined, 'evoker')).toMatchObject({ kind: 'full', list: 'wizard' });
  });

  it('creation asks for Wizard cantrips and prepared spells and saves them', () => {
    const d = draft({ classId: 'fighter', level: 3, subclassId: 'eldritch-knight', choices: { ...emptyDraft().choices, weaponMasteries: ['longsword', 'shortbow', 'dagger'] } });
    expect(stepsFor(data, d, false)).toContain('spells');
    expect(stepProblems('spells', data, d, false)).toEqual(['Pick 2 more cantrips.', 'Pick 3 more spells.']);
    const opts = spellOptions(data.spells, 'wizard', 1, false);
    d.spells = { cantrips: opts.cantrips.slice(0, 2).map((s) => s.id), prepared: opts.spells.slice(0, 3).map((s) => s.id), extra: [] };
    expect(stepProblems('spells', data, d, false)).toEqual([]);
    const r = buildRecord(data, d, { id: 'ek', now: NOW });
    expect(r.spells.cantrips).toHaveLength(2);
    expect(r.spells.prepared).toHaveLength(3);
    // Champion has no spells step.
    expect(stepsFor(data, draft({ classId: 'fighter', level: 3, subclassId: 'champion' }), false)).not.toContain('spells');
  });

  it('a level 3 Eldritch Knight has two level 1 slots that come back on a Long Rest only', () => {
    const d = draft({ classId: 'fighter', level: 3, subclassId: 'eldritch-knight' });
    const r = buildRecord(data, d, { id: 'ek', now: NOW });
    const pools = derivePools(r, data);
    const slots = pools.find((p) => p.key === 'slots:1')!;
    expect(slots.max).toBe(2);
    expect(slots.shortRest).toBe(0);
  });

  it('Level Up 2 → 3 into Eldritch Knight adds the spells step; 6 → 7 shows the new level 2 slots', () => {
    const r2 = buildRecord(data, draft({ classId: 'fighter', level: 2 }), { id: 'ek', now: NOW });
    const before = { ...levelUpDraft(r2), level: 2 };
    const after = { ...levelUpDraft(r2), subclassId: 'eldritch-knight' };
    expect(levelUpSteps(data, before, after, false)).toEqual(expect.arrayContaining(['subclass', 'spells']));
    const r6 = buildRecord(data, draft({ classId: 'fighter', level: 6, subclassId: 'eldritch-knight' }), { id: 'ek', now: NOW });
    const up = levelUpDraft(r6);
    expect(numberChanges(data, { ...up, level: 6 }, up)).toEqual(
      expect.arrayContaining([
        { label: 'Prepared spells', from: '4', to: '5' },
        { label: 'Level 2 slots', from: '0', to: '2' },
      ]),
    );
    expect(applyLevelUp(data, r6, up, NOW).features).toContain('feature-eldritch-knight-war-magic');
  });
});

describe('#66 subclass catalogue', () => {
  it('Druid, Fighter and Monk each offer their four PHB subclasses', () => {
    expect(findClass(data.rules, 'druid').subclasses).toEqual(['circle-of-the-land', 'circle-of-the-moon', 'circle-of-the-sea', 'circle-of-the-stars']);
    expect(findClass(data.rules, 'fighter').subclasses).toEqual(['champion', 'battle-master', 'eldritch-knight', 'psi-warrior']);
    expect(findClass(data.rules, 'monk').subclasses).toEqual(['warrior-of-the-open-hand', 'warrior-of-mercy', 'warrior-of-shadow', 'warrior-of-the-elements']);
  });

  it.each([
    ['druid', 'circle-of-the-sea', [3, 6, 10, 14]],
    ['druid', 'circle-of-the-stars', [3, 6, 10, 14]],
    ['fighter', 'battle-master', [3, 7, 10, 15, 18]],
    ['fighter', 'eldritch-knight', [3, 7, 10, 15, 18]],
    ['fighter', 'psi-warrior', [3, 7, 10, 15, 18]],
    ['monk', 'warrior-of-mercy', [3, 6, 11, 17]],
    ['monk', 'warrior-of-shadow', [3, 6, 11, 17]],
    ['monk', 'warrior-of-the-elements', [3, 6, 11, 17]],
  ] as const)('%s %s: features at levels %j, every card exists and is PHB 2024', (classId, id, levels) => {
    const sub = data.rules.subclasses.find((s) => s.id === id)!;
    expect(Object.keys(sub.features).map(Number)).toEqual(levels);
    for (const [lvl, ids] of Object.entries(sub.features))
      for (const fid of ids) expect(data.cards.get(fid), fid).toMatchObject({ level: +lvl, source: 'PHB 2024', classes: [classId] });
    // On the character page at the last feature level, every feature is there.
    const r = character(classId, levels[levels.length - 1], { subclassId: id });
    const cards = characterCards(r, data).map((c) => c.id);
    expect(cards).toEqual(expect.arrayContaining(Object.values(sub.features).flat()));
  });
});

describe('Battle Master', () => {
  it('picks 3/5/7/9 maneuvers at Fighter 3/7/10/15 in the Class choices step', () => {
    const count = (level: number) => optionGroups(data, draft({ classId: 'fighter', level, subclassId: 'battle-master' }), false).find((g) => g.feature === 'feature-battle-master-combat-superiority')?.count;
    expect([count(3), count(6), count(7), count(10), count(15), count(20)]).toEqual([3, 3, 5, 7, 9, 9]);
    const g = optionGroups(data, draft({ classId: 'fighter', level: 3, subclassId: 'battle-master' }), false).find((x) => x.feature === 'feature-battle-master-combat-superiority')!;
    expect(g.options.length).toBeGreaterThanOrEqual(16);
  });

  it('Level Up reopens the maneuvers so one can be swapped (3 → 4) and asks for two more at 7', () => {
    for (const level of [3, 6]) {
      const r = character('fighter', level, { subclassId: 'battle-master' });
      const up = levelUpDraft(r);
      expect(levelUpSteps(data, { ...up, level }, up, false)).toContain('choices');
    }
  });

  it('Superiority Dice: 4 → 5 at 7 → 6 at 15, all back on a Short Rest; a maneuver spends one', () => {
    const at = (level: number) => findPool(derivePools(character('fighter', level, { subclassId: 'battle-master' }), data), 'feature-battle-master-combat-superiority')!;
    expect([at(3).max, at(7).max, at(15).max]).toEqual([4, 5, 6]);
    const p = at(3);
    expect(p.unit).toBe('Superiority Dice');
    expect(p.shortRest).toBe(p.max);
    const r = character('fighter', 3, { subclassId: 'battle-master' });
    const spent = { 'feature-battle-master-combat-superiority': { spent: 3 } };
    expect(shortRest(spent, derivePools(r, data, spent)).counters).toEqual({});
    const pools = derivePools(r, data);
    expect(cardUse(data.cards.get('feature-battle-master-maneuver-ambush')!, pools)?.spends[0]?.pool.key).toBe('feature-battle-master-combat-superiority');
  });
});

describe('Psi Warrior', () => {
  it('Psionic Energy Dice: 4/6/8/10/12; a Long Rest restores all, a Short Rest one', () => {
    const r = (level: number) => character('fighter', level, { subclassId: 'psi-warrior' });
    const at = (level: number) => findPool(derivePools(r(level), data), 'feature-psi-warrior-psionic-power')!;
    expect([3, 5, 9, 13, 17].map((l) => at(l).max)).toEqual([4, 6, 8, 10, 12]);
    expect(at(3).shortRest).toBe(1);
    const spent = { 'feature-psi-warrior-psionic-power': { spent: 3 } };
    const pools = derivePools(r(3), data, spent);
    expect(shortRest(spent, pools).counters).toEqual({ 'feature-psi-warrior-psionic-power': { spent: 2 } });
    expect(longRest(spent, pools).counters).toEqual({});
  });
});

describe('Monk subclasses', () => {
  it('Warrior of Shadow: Shadow Arts adds Darkness (1 Focus Point) and the Darkvision extension, Darkness and Minor Illusion always prepared', () => {
    const r = character('monk', 3, { subclassId: 'warrior-of-shadow' });
    const ids = characterCards(r, data).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['feature-warrior-of-shadow-darkness', 'feature-warrior-of-shadow-darkvision', 'spell-darkness', 'spell-minor-illusion']));
    expect(data.cards.get('feature-warrior-of-shadow-darkvision')!.summary).toMatch(/60 ft/);
    const pools = derivePools(r, data);
    expect(cardUse(data.cards.get('feature-warrior-of-shadow-darkness')!, pools)?.spends[0]?.pool.key).toBe('feature-monk-monks-focus');
    expect(characterCards(character('monk', 2), data).map((c) => c.id)).not.toContain('spell-darkness');
  });

  it('Warrior of the Elements knows Elementalism; Mercy\'s Hand of Harm spends Focus Points', () => {
    expect(characterCards(character('monk', 3, { subclassId: 'warrior-of-the-elements' }), data).map((c) => c.id)).toContain('spell-elementalism');
    const r = character('monk', 3, { subclassId: 'warrior-of-mercy' });
    expect(cardUse(data.cards.get('feature-warrior-of-mercy-hand-of-harm')!, derivePools(r, data))?.spends[0]?.pool.key).toBe('feature-monk-monks-focus');
  });
});

describe('Druid subclasses', () => {
  it('Wrath of the Sea and Starry Form spend Wild Shape; Sea spells grow with level', () => {
    const sea = character('druid', 5, { subclassId: 'circle-of-the-sea' });
    const pools = derivePools(sea, data);
    expect(cardUse(data.cards.get('feature-circle-of-the-sea-wrath-of-the-sea')!, pools)?.spends[0]?.pool.key).toBe('feature-druid-wild-shape');
    expect(characterCards(sea, data).map((c) => c.id)).toEqual(expect.arrayContaining(['spell-fog-cloud', 'spell-lightning-bolt']));
    const stars = character('druid', 3, { subclassId: 'circle-of-the-stars' });
    expect(cardUse(data.cards.get('feature-circle-of-the-stars-starry-form')!, derivePools(stars, data))?.spends[0]?.pool.key).toBe('feature-druid-wild-shape');
    expect(characterCards(stars, data).map((c) => c.id)).toEqual(expect.arrayContaining(['spell-guidance', 'spell-guiding-bolt']));
  });
});
