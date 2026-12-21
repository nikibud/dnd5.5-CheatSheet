import { describe, expect, it } from 'vitest';
import { data } from './testData.ts';
import { asiKey, emptyDraft, masteryCardIds, type Draft } from './rules.ts';
import { featKey } from './feats.ts';
import { applyEdit, editChanges, editDraft, editFields, editProblems, editSections, withEditFields } from './edit.ts';
import { applyLevelUp, levelUpDraft, undoLevelUp } from './levelUp.ts';
import { readHealth, setBaseMaxHp } from './hp.ts';
import { druid5 } from './testCharacters.ts';
import { character } from './testLevels.ts';
import type { CharacterRecord } from './schema.ts';
import { numbersFromRecord } from '../party/fromRecord.ts';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const ASI_DRUID = asiKey('feature-druid-ability-score-improvement', 4);
const FEY = featKey('feat-fey-touched', ASI_DRUID);

const withAsi = (d: Draft, feat: string, featChoices?: Draft['choices']['featChoices']): Draft => ({
  ...d,
  choices: { ...d.choices, classOptions: { ...d.choices.classOptions, [ASI_DRUID]: [feat] }, ...(featChoices && { featChoices }) },
});

/** Druid 5 with Fey-Touched (Wisdom, Bless) at level 4. */
function feyDruid(): CharacterRecord {
  const r = druid5(data);
  return applyEdit(data, r, withAsi(editDraft(r), 'feat-fey-touched', { [FEY]: { ability: ['wis'], spell: ['spell-bless'] } }), NOW);
}

describe('Edit sections (#76)', () => {
  it('a Druid 5 edits feats and spells; a Fighter 1 feats and weapons; a Monk 1 nothing', () => {
    expect(editSections(data, editDraft(druid5(data)), false)).toEqual(['feats', 'spells']);
    const fighter = character('fighter', 1, { choices: { ...emptyDraft().choices, speciesFeats: { 'species-human-versatile': 'feat-alert' } } });
    expect(editSections(data, editDraft(fighter), false)).toEqual(['feats', 'weapons']);
    const monk = character('monk', 1, { speciesId: 'dwarf', backgroundId: 'soldier' });
    expect(editSections(data, editDraft(monk), false)).toEqual([]);
  });
});

describe('Edit spells (#76)', () => {
  it('a level 5 Druid swaps a prepared spell for another Druid spell up to level 3', () => {
    const r = druid5(data);
    const d = editDraft(r);
    const swapped: Draft = { ...d, spells: { ...d.spells, prepared: d.spells.prepared.map((id) => (id === 'spell-entangle' ? 'spell-plant-growth' : id)) } };
    expect(editProblems('spells', data, swapped, false)).toEqual([]);
    const next = applyEdit(data, r, swapped, NOW);
    expect(next.spells.prepared).toContain('spell-plant-growth');
    expect(next.spells.prepared).not.toContain('spell-entangle');
    expect(editChanges(r, next)).toEqual({ added: ['spell-plant-growth'], removed: ['spell-entangle'] });
    // No Level Up swap limit: every prepared spell can change at once.
    const all: Draft = { ...d, spells: { ...d.spells, prepared: d.spells.prepared.slice(0, 8).concat('spell-plant-growth') } };
    expect(editProblems('spells', data, all, false)).toEqual([]);
  });

  it('keeps the creation checks: level 4 spells, too many spells, spells of another list', () => {
    const d = editDraft(druid5(data));
    const add = (id: string) => ({ ...d, spells: { ...d.spells, prepared: [...d.spells.prepared.slice(1), id] } });
    expect(editProblems('spells', data, add('spell-ice-storm'), false)).toContain('Some picked spells are not on your list any more. Remove them.');
    expect(editProblems('spells', data, add('spell-fireball'), false)).toContain('Some picked spells are not on your list any more. Remove them.');
    expect(editProblems('spells', data, { ...d, spells: { ...d.spells, prepared: [...d.spells.prepared, 'spell-plant-growth'] } }, false)).toContain(
      'Remove 1 spell.',
    );
  });

  it('changes the Magic Initiate spells from the background', () => {
    const r = druid5(data);
    const d = editDraft(r);
    const mi = d.spells.extra.find((e) => e.source === 'feat-magic-initiate')!;
    const changed: Draft = { ...d, spells: { ...d.spells, extra: [{ ...mi, spells: ['spell-magic-missile'] }] } };
    expect(editProblems('spells', data, changed, false)).toEqual([]);
    const next = applyEdit(data, r, changed, NOW);
    expect(editChanges(r, next)).toEqual({ added: ['spell-magic-missile'], removed: ['spell-shield'] });
  });
});

describe('Edit feats (#76)', () => {
  it('swapping Fey-Touched for Alert removes its card, Misty Step and the picked spell', () => {
    const r = feyDruid();
    expect(r.features).toContain('feat-fey-touched');
    expect(r.spells.extra.some((e) => e.spells.includes('spell-misty-step') && e.spells.includes('spell-bless'))).toBe(true);
    const next = applyEdit(data, r, withAsi(editDraft(r), 'feat-alert'), NOW);
    expect(next.features).toContain('feat-alert');
    expect(next.features).not.toContain('feat-fey-touched');
    expect(next.spells.extra.flatMap((e) => e.spells)).not.toContain('spell-misty-step');
    expect(next.choices.featChoices).toBeUndefined();
    expect(editChanges(r, next).removed).toEqual(expect.arrayContaining(['feat-fey-touched', 'spell-misty-step', 'spell-bless']));
  });

  it('re-checks prerequisites and the feat’s own choices', () => {
    const d = editDraft(druid5(data));
    expect(editProblems('feats', data, withAsi(d, 'feat-heavily-armored'), false)).toEqual(['Heavily Armored: Needs Medium armor training.']);
    expect(editProblems('feats', data, withAsi(d, 'feat-fey-touched'), false).length).toBeGreaterThan(0);
    expect(editProblems('feats', data, withAsi(d, 'feat-fey-touched', { [FEY]: { ability: ['wis'], spell: ['spell-bless'] } }), false)).toEqual([]);
  });

  it('spent uses of a removed card go; slots and other uses stay', () => {
    const r: CharacterRecord = {
      ...feyDruid(),
      resources: { 'feat-fey-touched': { spent: 1 }, 'free-cast:spell-misty-step': { spent: 1 }, 'slots:1': { spent: 2 }, 'feature-druid-wild-shape': { spent: 1 } },
    };
    const next = applyEdit(data, r, withAsi(editDraft(r), 'feat-alert'), NOW);
    const saved = withEditFields(r, editFields(next));
    expect(saved.resources).toEqual({ 'slots:1': { spent: 2 }, 'feature-druid-wild-shape': { spent: 1 } });
  });

  it('taking Tough raises max HP by 2 per level; dropping it lowers it; damage taken stays', () => {
    const r0 = druid5(data);
    const r: CharacterRecord = { ...r0, health: { ...setBaseMaxHp(readHealth(r0), 38, 0), hp: 30 } };
    const tough = withEditFields(r, editFields(applyEdit(data, r, withAsi(editDraft(r), 'feat-tough'), NOW)));
    expect(readHealth(tough).maxHp).toBe(48);
    expect(readHealth(tough).hp).toBe(30);
    const back = withEditFields(tough, editFields(applyEdit(data, tough, withAsi(editDraft(tough), 'feat-alert'), NOW)));
    expect(readHealth(back).maxHp).toBe(38);
  });
});

describe('Edit weapons (#76)', () => {
  it('swapping a mastered weapon updates the mastery property cards', () => {
    const r = character('fighter', 1, { choices: { ...emptyDraft().choices, weaponMasteries: ['greatsword', 'handaxe', 'longsword'] } });
    expect(r.features).toEqual(expect.arrayContaining(['weapon-mastery-graze', 'weapon-mastery-vex', 'weapon-mastery-sap']));
    const d = editDraft(r);
    const swapped: Draft = { ...d, choices: { ...d.choices, weaponMasteries: ['greatsword', 'longsword', 'longbow'] } };
    expect(editProblems('weapons', data, swapped, false)).toEqual([]);
    const next = applyEdit(data, r, swapped, NOW);
    expect(masteryCardIds(data, swapped)).toEqual(expect.arrayContaining(['weapon-mastery-slow']));
    expect(next.features).toContain('weapon-mastery-slow');
    expect(next.features).not.toContain('weapon-mastery-vex');
    expect(next.choices.weaponMasteries).toEqual(['greatsword', 'longsword', 'longbow']);
    expect(editProblems('weapons', data, { ...d, choices: { ...d.choices, weaponMasteries: ['greatsword'] } }, false)).toEqual(['Pick 2 more weapons.']);
  });
});

describe('What Edit can’t change (#76)', () => {
  it('species, background, class, subclass, level, ability boosts and Primal Order come from the record', () => {
    const r = druid5(data);
    const d = editDraft(r);
    const sneaky: Draft = {
      ...d,
      name: 'Other',
      speciesId: 'dwarf',
      classId: 'wizard',
      level: 9,
      subclassId: 'circle-of-the-moon',
      backgroundId: 'soldier',
      choices: {
        ...d.choices,
        species: {},
        abilityBoosts: { mode: 'one-one-one', bonuses: { int: 1, wis: 1, cha: 1 } },
        classOrders: { 'feature-druid-primal-order': 'Warden' },
      },
    };
    const next = applyEdit(data, r, sneaky, NOW);
    for (const k of ['name', 'speciesId', 'classId', 'level', 'subclassId', 'backgroundId'] as const) expect(next[k]).toEqual(r[k]);
    expect(next.choices.species).toEqual(r.choices.species);
    expect(next.choices.abilityBoosts).toEqual(r.choices.abilityBoosts);
    expect(next.choices.classOrders).toEqual(r.choices.classOrders);
    expect(next.features).toEqual(r.features);
  });

  it('keeps level history, PIN, inventory, custom cards and the party link', () => {
    const r: CharacterRecord = { ...druid5(data), party: { partyId: 'p1', name: 'Table', joinedAt: NOW.toISOString() }, inventory: [{ id: 'i', name: 'Rope', quantity: 1, notes: '', equipped: false }] };
    const next = withEditFields(r, editFields(applyEdit(data, r, withAsi(editDraft(r), 'feat-alert'), NOW)));
    expect(next.levelHistory).toBe(r.levelHistory);
    expect(next.party).toBe(r.party);
    expect(next.inventory).toBe(r.inventory);
    expect(next.pin).toBe(r.pin);
  });

  it('the party sees the new numbers: max HP from Tough, uses of the removed card gone', () => {
    const r0 = feyDruid();
    const r: CharacterRecord = {
      ...r0,
      health: setBaseMaxHp(readHealth(r0), 38, 0),
      resources: { 'feat-fey-touched': { spent: 1 }, 'slots:1': { spent: 1 } },
      party: { partyId: 'p1', name: 'Table', joinedAt: NOW.toISOString() },
    };
    const next = withEditFields(r, editFields(applyEdit(data, r, withAsi(editDraft(r), 'feat-tough'), NOW)));
    const n = numbersFromRecord(next);
    expect(n.hp.max).toBe(48);
    expect(n.resourcesSpent).toEqual({});
    expect(n.slotsSpent).toEqual({ 1: 1 });
  });
});

describe('Edit and Level Up (#76)', () => {
  it('Level Up keeps feat choices (Fey-Touched’s spell)', () => {
    const r = feyDruid();
    const up = applyLevelUp(data, r, { ...levelUpDraft(r), spells: { ...levelUpDraft(r).spells, prepared: [...r.spells.prepared, 'spell-plant-growth'] } }, NOW);
    expect(up.choices.featChoices?.[FEY]).toEqual({ ability: ['wis'], spell: ['spell-bless'] });
    expect(up.spells.extra.flatMap((e) => e.spells)).toContain('spell-bless');
  });

  it('Undo last level up after an edit goes back to the character before that Level Up', () => {
    const r = druid5(data);
    const up = applyLevelUp(data, r, { ...levelUpDraft(r), spells: { ...levelUpDraft(r).spells, prepared: [...r.spells.prepared, 'spell-plant-growth'] } }, NOW);
    const edited = applyEdit(data, up, withAsi(editDraft(up), 'feat-alert'), NOW);
    expect(edited.levelHistory).toEqual(up.levelHistory);
    const undone = undoLevelUp(edited, NOW)!;
    expect(undone.level).toBe(5);
    expect(undone.features).toEqual(r.features);
    expect(undone.spells).toEqual(r.spells);
  });
});
