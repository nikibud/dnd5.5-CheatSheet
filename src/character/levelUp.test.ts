import { describe, expect, it } from 'vitest';
import { data } from './testData.ts';
import { asiKey, emptyDraft, extraSpellSources, optionGroups, spellOptions } from './rules.ts';
import {
  applyLevelUp,
  canLevelUp,
  lastLevelUp,
  levelUpChoiceFilter,
  levelUpDraft,
  levelUpProblems,
  levelUpSteps,
  numberChanges,
  draftFromRecord,
  undoLevelUp,
} from './levelUp.ts';
import { derivePools, findPool } from './resources.ts';
import { exportJson, parseExport } from './exportImport.ts';
import { monk5 } from './testCharacters.ts';
import { character } from './testLevels.ts';
import type { CharacterRecord } from './schema.ts';

const NOW = new Date('2026-12-19T12:00:00.000Z');

const plan = (r: CharacterRecord) => ({ before: draftFromRecord(r), after: levelUpDraft(r) });

describe('Level Up steps', () => {
  it('Druid 2 → 3 asks for the subclass first when none is chosen', () => {
    const r = character('druid', 2, { choices: { ...emptyDraft().choices, classOrders: { 'feature-druid-primal-order': 'Warden' } } });
    const { before, after } = plan(r);
    expect(after.level).toBe(3);
    const steps = levelUpSteps(data, before, after, false);
    expect(steps[0]).toBe('subclass');
    expect(steps).toEqual(['subclass', 'spells', 'review']);
    expect(levelUpProblems('subclass', data, before, after, false)).toEqual(['Pick a Druid subclass.']);
    const picked = { ...after, subclassId: 'circle-of-the-land' };
    expect(levelUpProblems('subclass', data, before, picked, false)).toEqual([]);
    const next = applyLevelUp(data, r, { ...picked, spells: { ...picked.spells, prepared: [...picked.spells.prepared, 'spell-moonbeam'] } }, NOW);
    expect(next.level).toBe(3);
    expect(next.subclassId).toBe('circle-of-the-land');
    expect(next.features).toContain('feature-druid-subclass');
    expect(next.features).toContain('feature-circle-of-the-land-spells');
    expect(next.levelHistory.at(-1)).toMatchObject({ level: 3, from: 2, at: NOW.toISOString() });
    expect(next.levelHistory.at(-1)!.gained).toEqual(expect.arrayContaining(['feature-druid-subclass', 'spell-moonbeam']));
  });

  it('no subclass step once one is chosen (Druid 3 → 4), but the level 4 ASI is asked', () => {
    const r = character('druid', 3, { subclassId: 'circle-of-the-land' });
    const { before, after } = plan(r);
    expect(levelUpSteps(data, before, after, false)).toEqual(['choices', 'spells', 'review']);
    const key = asiKey('feature-druid-ability-score-improvement', 4);
    expect(levelUpProblems('choices', data, before, after, false)).toEqual(['Ability Score Improvement (level 4): pick 1 (0 picked).']);
    const g = optionGroups(data, after, false).find((x) => x.feature === key)!;
    expect(g.options.map((o) => o.id)).toEqual(expect.arrayContaining(['feat-ability-score-improvement', 'feat-grappler', 'feat-alert', 'feat-magic-initiate']));
    expect(g.options[0].id).toBe('feat-ability-score-improvement');
    expect(g.options.some((o) => o.tags.includes('epic-boon') || o.tags.includes('fighting-style'))).toBe(false);
  });

  it('a monk with nothing to choose goes straight to the review', () => {
    const r = monk5(data);
    const { before, after } = plan(r);
    expect(levelUpSteps(data, before, after, false)).toEqual(['review']);
  });

  it('Fighter gets extra ASI levels (6) and the Rogue one at 10; earlier ASIs are not reopened', () => {
    const f = character('fighter', 5, { subclassId: 'champion' });
    const fp = plan(f);
    const only = levelUpChoiceFilter(data, fp.before, fp.after, false);
    expect(only(asiKey('feature-fighter-ability-score-improvement', 6))).toBe(true);
    expect(only(asiKey('feature-fighter-ability-score-improvement', 4))).toBe(false);
    expect(only('feature-fighter-fighting-style')).toBe(true); // may be replaced on a Fighter level
    const r = character('rogue', 9, { subclassId: 'thief' });
    const rp = plan(r);
    expect(levelUpChoiceFilter(data, rp.before, rp.after, false)(asiKey('feature-rogue-ability-score-improvement', 10))).toBe(true);
  });

  it('Epic Boon at 19', () => {
    const r = character('monk', 18, { subclassId: 'warrior-of-the-open-hand' });
    const { before, after } = plan(r);
    const only = levelUpChoiceFilter(data, before, after, false);
    expect(only('feature-monk-epic-boon')).toBe(true);
    expect(levelUpProblems('choices', data, before, after, false)).toEqual(['Epic Boon: pick 1 (0 picked).']);
  });

  it('Magic Initiate taken at an ASI level adds its spells to pick', () => {
    const r = character('fighter', 3, { subclassId: 'champion', choices: { ...emptyDraft().choices, classOptions: { 'feature-fighter-fighting-style': ['feat-defense'] } } });
    const { before, after } = plan(r);
    const key = asiKey('feature-fighter-ability-score-improvement', 4);
    const picked = { ...after, choices: { ...after.choices, classOptions: { ...after.choices.classOptions, [key]: ['feat-magic-initiate'] } } };
    expect(extraSpellSources(data, picked).map((s) => s.source)).toEqual([`feat-magic-initiate@${key}`]);
    expect(levelUpSteps(data, before, picked, false)).toContain('spells');
    expect(levelUpProblems('spells', data, before, picked, false)[0]).toMatch(/pick a spell list/);
  });
});

describe('Spell slots, prepared spells and pools follow the level', () => {
  it('Wizard 2 → 3: level 2 slots, one more prepared spell, level 2 spells only from now', () => {
    const r = character('wizard', 2);
    const { before, after } = plan(r);
    expect(numberChanges(data, before, after)).toEqual(
      expect.arrayContaining([
        { label: 'Prepared spells', from: '5', to: '6' },
        { label: 'Level 1 slots', from: '3', to: '4' },
        { label: 'Level 2 slots', from: '0', to: '2' },
      ]),
    );
    expect(levelUpProblems('spells', data, before, after, false)).toEqual(['Pick 1 more spell.']);
    // A level 3 spell is not allowed yet; a level 2 one is.
    const fireball = { ...after, spells: { ...after.spells, prepared: [...after.spells.prepared, 'spell-fireball'] } };
    expect(levelUpProblems('spells', data, before, fireball, false)).toContain('Some picked spells are not on your list any more. Remove them.');
    const ok = { ...after, spells: { ...after.spells, prepared: [...after.spells.prepared, 'spell-misty-step'] } };
    expect(levelUpProblems('spells', data, before, ok, false)).toEqual([]);
    const next = applyLevelUp(data, r, ok, NOW);
    const slots = derivePools(next, data).filter((p) => p.kind === 'slots').map((p) => [p.slotLevel, p.max]);
    expect(slots).toEqual([[1, 4], [2, 2]]);
    expect(next.spells.prepared).toHaveLength(6);
  });

  it('Cleric 4 → 5: level 3 slots and 7 → 9 prepared spells; may change any prepared spell', () => {
    const r = character('cleric', 4, { subclassId: 'life-domain', choices: { ...emptyDraft().choices, classOrders: { 'feature-cleric-divine-order': 'Protector' } } });
    const { before, after } = plan(r);
    const changes = numberChanges(data, before, after);
    expect(changes).toContainEqual({ label: 'Prepared spells', from: '7', to: '9' });
    expect(changes).toContainEqual({ label: 'Level 3 slots', from: '0', to: '2' });
    const opts = spellOptions(data.spells, 'cleric', 3, false).spells.filter((s) => !after.spells.prepared.includes(s.id));
    // Swap out three old spells and add five new ones: allowed for a Cleric.
    const prepared = [...after.spells.prepared.slice(3), ...opts.slice(0, 5).map((s) => s.id)];
    expect(levelUpProblems('spells', data, before, { ...after, spells: { ...after.spells, prepared } }, false)).toEqual([]);
    const next = applyLevelUp(data, r, { ...after, spells: { ...after.spells, prepared } }, NOW);
    expect(derivePools(next, data).find((p) => p.key === 'slots:3')?.max).toBe(2);
  });

  it('Sorcerer: only one prepared spell and one cantrip may be swapped', () => {
    const r = character('sorcerer', 3, { subclassId: 'draconic-sorcery' });
    const { before, after } = plan(r);
    const opts = spellOptions(data.spells, 'sorcerer', 2, false);
    const freshS = opts.spells.filter((s) => !after.spells.prepared.includes(s.id)).map((s) => s.id);
    const freshC = opts.cantrips.filter((s) => !after.spells.cantrips.includes(s.id)).map((s) => s.id);
    const withSpells = (cantrips: string[], prepared: string[]) => ({ ...after, spells: { ...after.spells, cantrips, prepared } });
    // Level 4: +1 cantrip, +1 prepared.
    const base = withSpells([...after.spells.cantrips, freshC[0]], [...after.spells.prepared, freshS[0]]);
    expect(levelUpProblems('spells', data, before, base, false)).toEqual([]);
    const swapOne = withSpells(base.spells.cantrips, [...base.spells.prepared.slice(1), freshS[1]]);
    expect(levelUpProblems('spells', data, before, swapOne, false)).toEqual([]);
    const swapTwo = withSpells(base.spells.cantrips, [...base.spells.prepared.slice(2), freshS[1], freshS[2]]);
    expect(levelUpProblems('spells', data, before, swapTwo, false)).toEqual([
      'You can swap only one of your prepared spells when you gain a level. Put the others back.',
    ]);
    const twoCantrips = withSpells([...base.spells.cantrips.slice(2), freshC[1], freshC[2]], base.spells.prepared);
    expect(levelUpProblems('spells', data, before, twoCantrips, false)).toEqual([
      'You can swap only one of your cantrips when you gain a level. Put the others back.',
    ]);
  });

  it('Warlock: invocations grow 3 → 5 at level 5 and only one earlier one may be replaced', () => {
    const inv = (n: string) => `feature-warlock-invocation-${n}`;
    const r = character('warlock', 4, {
      subclassId: 'fiend-patron',
      choices: { ...emptyDraft().choices, classOptions: { 'feature-warlock-eldritch-invocations': [inv('agonizing-blast'), inv('armor-of-shadows'), inv('devils-sight')], [asiKey('feature-warlock-ability-score-improvement', 4)]: ['feat-ability-score-improvement'] } },
    });
    const { before, after } = plan(r);
    expect(levelUpSteps(data, before, after, false)).toEqual(['choices', 'spells', 'review']);
    expect(levelUpProblems('choices', data, before, after, false)).toEqual(['Eldritch Invocations: pick 5 (3 picked).']);
    const set = (ids: string[]) => ({ ...after, choices: { ...after.choices, classOptions: { ...after.choices.classOptions, 'feature-warlock-eldritch-invocations': ids } } });
    expect(levelUpProblems('choices', data, before, set([inv('agonizing-blast'), inv('armor-of-shadows'), inv('devils-sight'), inv('eldritch-mind'), inv('fiendish-vigor')]), false)).toEqual([]);
    expect(levelUpProblems('choices', data, before, set([inv('agonizing-blast'), inv('eldritch-spear'), inv('mask-of-many-faces'), inv('eldritch-mind'), inv('fiendish-vigor')]), false)).toEqual([
      'Eldritch Invocations: you can replace only one of your earlier picks when you gain a level.',
    ]);
    expect(numberChanges(data, before, after)).toContainEqual({ label: 'Pact slots', from: '2 × level 2', to: '2 × level 3' });
  });

  it('Monk 5 → 6: Focus Points max goes 5 → 6 and the spent count stays', () => {
    const r = { ...monk5(data), resources: { 'feature-monk-monks-focus': { spent: 2 } } };
    expect(findPool(derivePools(r, data), 'feature-monk-monks-focus')).toMatchObject({ max: 5, used: 2, left: 3 });
    const next = applyLevelUp(data, r, levelUpDraft(r), NOW);
    expect(next.resources).toEqual({ 'feature-monk-monks-focus': { spent: 2 } });
    expect(findPool(derivePools(next, data), 'feature-monk-monks-focus')).toMatchObject({ max: 6, used: 2, left: 4 });
    expect(next.features).toContain('feature-monk-empowered-strikes');
    expect(next.levelHistory.at(-1)!.gained).toEqual(['feature-monk-empowered-strikes', 'feature-warrior-of-the-open-hand-wholeness-of-body']);
    // Inventory, custom cards and the PIN are untouched.
    expect(next.inventory).toBe(r.inventory);
    expect(next.pin).toBe(r.pin);
  });
});

describe('history, undo and export', () => {
  it('Undo last level up puts the character back exactly (spent uses stay)', () => {
    const r = character('druid', 2, { choices: { ...emptyDraft().choices, classOrders: { 'feature-druid-primal-order': 'Magician' } } });
    const after = { ...levelUpDraft(r), subclassId: 'circle-of-the-land' };
    const up = { ...applyLevelUp(data, r, after, NOW), resources: { 'feature-druid-wild-shape': { spent: 1 } } };
    expect(lastLevelUp(up)?.from).toBe(2);
    const back = undoLevelUp(up, new Date('2026-12-19T13:00:00.000Z'))!;
    const { updatedAt: _a, ...restBack } = back;
    const { updatedAt: _b, ...restOrig } = { ...r, resources: { 'feature-druid-wild-shape': { spent: 1 } } };
    void _a;
    void _b;
    expect(restBack).toEqual(restOrig);
    expect(lastLevelUp(back)).toBeUndefined(); // the creation entry can't be undone
    expect(undoLevelUp(back, NOW)).toBeUndefined();
  });

  it('keeps card ids this app does not know (from a newer app)', () => {
    const r = { ...monk5(data), features: [...monk5(data).features, 'feature-from-the-future'] };
    expect(applyLevelUp(data, r, levelUpDraft(r), NOW).features).toContain('feature-from-the-future');
  });

  it('levelHistory, including the undo snapshot, survives export → import', () => {
    const r = character('wizard', 2);
    const after = levelUpDraft(r);
    const up = applyLevelUp(data, r, { ...after, spells: { ...after.spells, prepared: [...after.spells.prepared, 'spell-misty-step'] } }, NOW);
    const back = parseExport(exportJson(up, NOW));
    expect(back.levelHistory).toEqual(up.levelHistory);
    expect(back.levelHistory[1]).toMatchObject({ level: 3, from: 2 });
    expect(back.levelHistory[1].undo?.level).toBe(2);
    expect(undoLevelUp(back, NOW)?.spells).toEqual(r.spells);
  });

  it('a damaged undo snapshot is refused on import', () => {
    const up = applyLevelUp(data, monk5(data), levelUpDraft(monk5(data)), NOW);
    const bad = JSON.parse(exportJson(up, NOW)) as { character: { levelHistory: { undo: { level: number } }[] } };
    bad.character.levelHistory[1].undo.level = 99;
    expect(() => parseExport(JSON.stringify(bad))).toThrow();
  });

  it('no Level Up past 20', () => {
    expect(canLevelUp(character('barbarian', 19, { subclassId: 'path-of-the-berserker' }))).toBe(true);
    expect(canLevelUp(character('barbarian', 20, { subclassId: 'path-of-the-berserker' }))).toBe(false);
  });
});

describe('#70 Weapon Mastery on Level Up', () => {
  const masteries = (r: CharacterRecord) => r.choices.weaponMasteries ?? [];

  it('Fighter 3 → 4 asks for a 4th weapon and allows one swap', () => {
    const r = character('fighter', 3, { subclassId: 'champion' });
    expect(masteries(r)).toHaveLength(3);
    const { before, after } = plan(r);
    const steps = levelUpSteps(data, before, after, false);
    expect(steps).toContain('weapons');
    expect(levelUpProblems('weapons', data, before, after, false)).toEqual(['Pick 1 more weapon.']);
    const add = (d: typeof after, ids: string[]) => ({ ...d, choices: { ...d.choices, weaponMasteries: ids } });
    const four = add(after, [...masteries(r), 'greatsword']);
    expect(levelUpProblems('weapons', data, before, four, false)).toEqual([]);
    // One swap is fine…
    const swapOne = add(after, [...masteries(r).slice(1), 'greatsword', 'longsword']);
    expect(levelUpProblems('weapons', data, before, swapOne, false)).toEqual([]);
    // …two are not.
    const swapTwo = add(after, [masteries(r)[2], 'greatsword', 'longsword', 'maul']);
    expect(levelUpProblems('weapons', data, before, swapTwo, false)).toContain(
      'You can swap only one of your weapons when you gain a level. Put the others back.',
    );
    const next = applyLevelUp(data, r, four, NOW);
    expect(next.choices.weaponMasteries).toEqual([...masteries(r), 'greatsword']);
    expect(next.features).toContain('weapon-mastery-graze');
    expect(next.levelHistory.at(-1)!.gained).toContain('weapon-mastery-graze');
    expect(numberChanges(data, before, four)).toContainEqual({ label: 'Weapon Mastery', from: '3', to: '4' });
    const back = undoLevelUp(next, NOW)!;
    expect(back.choices.weaponMasteries).toEqual(masteries(r));
    expect(back.features).not.toContain('weapon-mastery-graze');
  });

  it('no Weapon Mastery step when the count stays the same (Fighter 4 → 5, Paladin 1 → 2)', () => {
    for (const r of [character('fighter', 4, { subclassId: 'champion' }), character('paladin', 1)]) {
      const { before, after } = plan(r);
      expect(levelUpSteps(data, before, after, false), r.classId).not.toContain('weapons');
    }
  });

  it('a character saved before #70 (no picks) is asked for all its weapons', () => {
    const r = character('rogue', 1);
    const legacy: CharacterRecord = { ...r, choices: { ...r.choices, weaponMasteries: undefined } };
    const { before, after } = plan(legacy);
    expect(levelUpSteps(data, before, after, false)).toContain('weapons');
    expect(levelUpProblems('weapons', data, before, after, false)).toEqual(['Pick 2 more weapons.']);
  });

  it('classes without Weapon Mastery never get the step', () => {
    for (const cls of ['wizard', 'monk', 'druid', 'bard'] as const) {
      const r = character(cls, 3, { subclassId: undefined });
      const { before, after } = plan(r);
      expect(levelUpSteps(data, before, after, false), cls).not.toContain('weapons');
      expect(r.choices.weaponMasteries).toBeUndefined();
    }
  });
});
