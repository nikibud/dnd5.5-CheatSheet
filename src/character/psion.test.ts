// #69: the Psion (Unearthed Arcana playtest, October 2025) and its Psykinetic subclass: a whole
// class from data/extra/psion.json, Psionic Energy Dice, Psionic Disciplines picked like Battle
// Master maneuvers, Mage Hand from Subtle Telekinesis, the Psion spell list with playtest spells.
import { describe, expect, it } from 'vitest';
import { data } from './testData.ts';
import { buildRecord, casting, emptyDraft, optionGroups, spellOptions, stepProblems, stepsFor, tableNumbers, type Draft } from './rules.ts';
import { levelUpChoiceFilter, levelUpDraft, levelUpSteps, swapLimits } from './levelUp.ts';
import { cardUse, derivePools, findPool, longRest, shortRest } from './resources.ts';
import { character } from './testLevels.ts';
import { characterCards } from './characterTabs.ts';
import { findClass } from '../data/rules.ts';
import { sourceTag } from '../components/cardFormat.ts';
import { CLASS_LABELS } from '../components/classLabels.ts';

const draft = (over: Partial<Draft>): Draft => ({ ...emptyDraft(), name: 'Barbengal', speciesId: 'githzerai', backgroundId: 'sage', ...over });
const PED = 'feature-psion-psionic-power';
const DISCIPLINES = 'feature-psion-psionic-discipline';
const psion = (level: number, over: Partial<Draft> = {}) => character('psion', level, { subclassId: level >= 3 ? 'psykinetic' : undefined, ...over });

describe('Psion class (playtest)', () => {
  it('is the 13th class, tagged "Playtest" in the class picker', () => {
    const cls = findClass(data.rules, 'psion');
    expect(data.rules.classes.at(-1)?.id).toBe('psion');
    expect(CLASS_LABELS.psion).toBe('Psion');
    expect(sourceTag(cls)).toBe('Playtest');
    expect(cls).toMatchObject({ hitDie: 6, primaryAbility: 'Intelligence', savingThrows: ['int', 'wis'], subclasses: ['psykinetic'], spellcasting: { ability: 'int', kind: 'full' } });
    expect(cls.skillChoices.from).toHaveLength(7);
  });

  it('casts like a full caster: 2/3/4 cantrips, 4 → 22 prepared spells', () => {
    const at = (level: number) => casting(data.rules, 'psion', level)!;
    expect(at(1)).toMatchObject({ list: 'psion', cantrips: 2, prepared: 4, slots: [{ level: 1, count: 2 }] });
    expect([at(4).cantrips, at(10).cantrips, at(20).prepared, at(17).maxSpellLevel]).toEqual([3, 4, 22, 9]);
  });

  it('creation: Mage Hand comes free from Subtle Telekinesis and is not one of the 2 chosen cantrips', () => {
    const opts = spellOptions(data.spells, 'psion', 1, false);
    const d = draft({ classId: 'psion', level: 1, spells: { cantrips: ['spell-mind-sliver', 'spell-telekinetic-fling'], prepared: opts.spells.slice(0, 4).map((s) => s.id), extra: [] } });
    expect(stepProblems('spells', data, d, false).filter((p) => !p.startsWith('Magic Initiate'))).toEqual([]);
    const r = buildRecord(data, d, { id: 'b', now: new Date('2026-12-21T10:00:00Z') });
    expect(r.spells.extra).toContainEqual({ source: 'feature-psion-subtle-telekinesis', list: 'psion', cantrips: ['spell-mage-hand'], spells: [] });
    expect(r.spells.cantrips).toEqual(['spell-mind-sliver', 'spell-telekinetic-fling']);
  });

  it('Psionic Energy Dice: 4/6/8/10/12 by level, d6 → d8 → d10 → d12; Short Rest gives 1 back, Long Rest all', () => {
    const at = (level: number) => findPool(derivePools(psion(level), data), PED)!;
    expect([1, 4, 5, 9, 11, 13, 17, 20].map((l) => at(l).max)).toEqual([4, 4, 6, 8, 8, 10, 12, 12]);
    expect(at(1).unit).toBe('Psionic Energy Dice');
    expect(at(1).shortRest).toBe(1);
    const die = (level: number) => tableNumbers(data.rules, 'psion', level).find((n) => n.label === 'Psionic Die')?.value;
    expect([1, 5, 10, 11, 17].map(die)).toEqual(['d6', 'd8', 'd8', 'd10', 'd12']);
    const r = psion(5);
    const spent = { [PED]: { spent: 4 } };
    const pools = derivePools(r, data, spent);
    expect(shortRest(spent, pools).counters).toEqual({ [PED]: { spent: 3 } });
    expect(longRest(spent, pools).counters).toEqual({});
  });

  it('Telekinetic Propel, Telepathic Connection and every discipline spend a Psionic Energy Die', () => {
    const pools = derivePools(psion(2), data);
    for (const id of ['feature-psion-telekinetic-propel', 'feature-psion-telepathic-connection', 'feature-psion-discipline-psionic-backlash'])
      expect(cardUse(data.cards.get(id)!, pools)?.spends[0]?.pool.key, id).toBe(PED);
  });

  it('Psionic Disciplines: 2 at level 2, then 3/4/5/6 at 5/10/13/17, out of 11', () => {
    const group = (level: number) => optionGroups(data, draft({ classId: 'psion', level, subclassId: 'psykinetic' }), false).find((g) => g.feature === DISCIPLINES);
    expect(group(1)).toBeUndefined();
    expect([2, 4, 5, 9, 10, 13, 17, 20].map((l) => group(l)?.count)).toEqual([2, 2, 3, 3, 4, 5, 6, 6]);
    expect(group(2)!.options).toHaveLength(11);
    for (const c of group(2)!.options) expect(c).toMatchObject({ source: 'UA 2025', classes: ['psion'] });
    expect(stepsFor(data, draft({ classId: 'psion', level: 2 }), false)).toContain('choices');
  });

  it('Level Up asks for one more discipline at 5 and lets one be swapped at any level', () => {
    const r4 = psion(4, { choices: { ...emptyDraft().choices, classOptions: { [DISCIPLINES]: ['feature-psion-discipline-id-insinuation', 'feature-psion-discipline-psionic-backlash'] } } });
    const up = levelUpDraft(r4);
    expect(levelUpSteps(data, { ...up, level: 4 }, up, false)).toContain('choices');
    expect(stepProblems('choices', data, up, false, levelUpChoiceFilter(data, { ...up, level: 4 }, up, false))).toContain('Psionic Discipline: pick 3 (2 picked).');
    const r5 = psion(5);
    const up6 = levelUpDraft(r5);
    expect(levelUpChoiceFilter(data, { ...up6, level: 5 }, up6, false)(DISCIPLINES)).toBe(true);
    expect(swapLimits('psion')).toEqual({ cantrips: 1, prepared: 1 });
  });

  it('takes ASI feats at 4/8/12/16 and an Epic Boon at 19', () => {
    const groups = optionGroups(data, draft({ classId: 'psion', level: 19, subclassId: 'psykinetic' }), false);
    expect(groups.filter((g) => g.name.startsWith('Ability Score Improvement')).map((g) => g.name)).toHaveLength(4);
    expect(groups.find((g) => g.feature === 'feature-psion-epic-boon')?.options.length).toBeGreaterThanOrEqual(12);
  });
});

describe('Psykinetic', () => {
  const sub = data.rules.subclasses.find((s) => s.id === 'psykinetic')!;

  it('has features at 3, 6, 10 and 14, all playtest cards', () => {
    expect(Object.keys(sub.features).map(Number)).toEqual([3, 6, 10, 14]);
    for (const [lvl, ids] of Object.entries(sub.features))
      for (const id of ids) expect(data.cards.get(id), id).toMatchObject({ level: +lvl, source: 'UA 2025', classes: ['psion'] });
    const cards = characterCards(psion(14), data).map((c) => c.id);
    expect(cards).toEqual(expect.arrayContaining(Object.values(sub.features).flat()));
    expect(characterCards(psion(5), data).map((c) => c.id)).not.toContain('feature-psykinetic-destructive-trance');
  });

  it('always has its spells prepared from 3/5/7/9, including the playtest Telekinetic Crush', () => {
    const spells = (level: number) => psion(level).spells.extra.find((e) => e.source === 'feature-psykinetic-psykinetic-spells')?.spells ?? [];
    expect(spells(3)).toEqual(['spell-cloud-of-daggers', 'spell-levitate', 'spell-shield', 'spell-thunderwave']);
    expect(spells(5)).toEqual(expect.arrayContaining(['spell-slow', 'spell-telekinetic-crush']));
    expect(spells(9)).toHaveLength(10);
  });

  it('Heightened Telekinesis spends 4 dice; Destructive Trance spends 1', () => {
    const pools = derivePools(psion(14), data);
    expect(cardUse(data.cards.get('feature-psykinetic-heightened-telekinesis')!, pools)?.spends[0]).toMatchObject({ amount: 4 });
    expect(cardUse(data.cards.get('feature-psykinetic-destructive-trance')!, pools)?.spends[0]).toMatchObject({ amount: 1 });
  });
});

describe('Psion spells', () => {
  it('the playtest spells carry the Playtest tag and sit on the Psion list', () => {
    for (const id of ['spell-telekinetic-fling', 'spell-telekinetic-crush', 'spell-psionic-blast', 'spell-tashas-mind-whip']) {
      const c = data.cards.get(id)!;
      expect(sourceTag(c), id).toBe('Playtest');
      expect(c.classes, id).toEqual(['psion']);
    }
    const opts = spellOptions(data.spells, 'psion', 9, false);
    expect(opts.cantrips.map((c) => c.name)).toEqual(expect.arrayContaining(['Mage Hand', 'Mind Sliver', 'Telekinetic Fling']));
    expect(opts.spells.find((c) => c.name === 'Hideous Laughter')).toBeTruthy();
  });
});
