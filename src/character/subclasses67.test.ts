// #67: PHB 2024 Paladin, Ranger and Rogue subclasses: Oath and Ranger subclass spells (always
// prepared), Channel Divinity options, Arcane Trickster spellcasting (third caster + Mage Hand),
// Soulknife Psionic Energy Dice, the Beast Master companion stat block cards and per-rest uses.
import { describe, expect, it } from 'vitest';
import { data } from './testData.ts';
import { buildRecord, casting, emptyDraft, optionGroups, spellOptions, stepProblems, stepsFor, type Draft } from './rules.ts';
import { levelUpDraft, levelUpSteps } from './levelUp.ts';
import { cardUse, derivePools, findPool, longRest, shortRest } from './resources.ts';
import { character } from './testLevels.ts';
import { characterCards } from './characterTabs.ts';
import { findClass } from '../data/rules.ts';

const draft = (over: Partial<Draft>): Draft => ({ ...emptyDraft(), name: 'Test', speciesId: 'human', backgroundId: 'soldier', ...over });
const NOW = new Date('2026-12-21T10:00:00Z');
const ids = (classId: Draft['classId'] & string, level: number, subclassId: string) =>
  characterCards(character(classId, level, { subclassId }), data).map((c) => c.id);
const spendsFrom = (cardId: string, r: ReturnType<typeof character>) => cardUse(data.cards.get(cardId)!, derivePools(r, data))?.spends[0]?.pool.key;

describe('#67 subclass catalogue', () => {
  it('Paladin, Ranger and Rogue each offer their four PHB subclasses', () => {
    expect(findClass(data.rules, 'paladin').subclasses).toEqual(['oath-of-devotion', 'oath-of-glory', 'oath-of-the-ancients', 'oath-of-vengeance']);
    expect(findClass(data.rules, 'ranger').subclasses).toEqual(['hunter', 'beast-master', 'fey-wanderer', 'gloom-stalker']);
    expect(findClass(data.rules, 'rogue').subclasses).toEqual(['thief', 'arcane-trickster', 'assassin', 'soulknife']);
  });

  it.each([
    ['paladin', 'oath-of-glory', [3, 7, 15, 20]],
    ['paladin', 'oath-of-the-ancients', [3, 7, 15, 20]],
    ['paladin', 'oath-of-vengeance', [3, 7, 15, 20]],
    ['ranger', 'beast-master', [3, 7, 11, 15]],
    ['ranger', 'fey-wanderer', [3, 7, 11, 15]],
    ['ranger', 'gloom-stalker', [3, 7, 11, 15]],
    ['rogue', 'arcane-trickster', [3, 9, 13, 17]],
    ['rogue', 'assassin', [3, 9, 13, 17]],
    ['rogue', 'soulknife', [3, 9, 13, 17]],
  ] as const)('%s %s: features at levels %j, every card exists and is PHB 2024', (classId, id, levels) => {
    const sub = data.rules.subclasses.find((s) => s.id === id)!;
    expect(Object.keys(sub.features).map(Number)).toEqual(levels);
    for (const [lvl, fids] of Object.entries(sub.features))
      for (const fid of fids) expect(data.cards.get(fid), fid).toMatchObject({ level: +lvl, source: 'PHB 2024', classes: [classId] });
    // On the character page at the last feature level, every feature is there; none before level 3.
    expect(ids(classId, levels[levels.length - 1], id)).toEqual(expect.arrayContaining(Object.values(sub.features).flat()));
    expect(ids(classId, 2, id).some((c) => c.startsWith(`feature-${id}-`))).toBe(false);
  });

  it('Level Up 2 → 3 asks for the subclass, then adds its level 3 features', () => {
    const r2 = character('paladin', 2);
    const up = { ...levelUpDraft(r2), subclassId: 'oath-of-vengeance' };
    expect(levelUpSteps(data, { ...levelUpDraft(r2), level: 2 }, up, false)).toContain('subclass');
    const r3 = buildRecord(data, up, { id: 'p', now: NOW });
    expect(r3.features).toEqual(expect.arrayContaining(['feature-oath-of-vengeance-spells', 'feature-oath-of-vengeance-vow-of-enmity']));
  });
});

describe('Oath spells and Channel Divinity', () => {
  it('Oath spells are always prepared and grow at Paladin 5, 9, 13 and 17', () => {
    const at3 = ids('paladin', 3, 'oath-of-the-ancients');
    expect(at3).toEqual(expect.arrayContaining(['spell-ensnaring-strike', 'spell-speak-with-animals']));
    expect(at3).not.toContain('spell-moonbeam');
    expect(ids('paladin', 17, 'oath-of-the-ancients')).toEqual(expect.arrayContaining(['spell-moonbeam', 'spell-stoneskin', 'spell-tree-stride']));
    expect(ids('paladin', 17, 'oath-of-glory')).toEqual(expect.arrayContaining(['spell-guiding-bolt', 'spell-yolandes-regal-presence']));
    const r = character('paladin', 9, { subclassId: 'oath-of-vengeance' });
    expect(r.spells.extra).toEqual([
      { source: 'feature-oath-of-vengeance-spells', list: 'paladin', cantrips: [], spells: ['spell-bane', 'spell-hunters-mark', 'spell-hold-person', 'spell-misty-step', 'spell-haste', 'spell-protection-from-energy'] },
    ]);
  });

  it.each([
    ['oath-of-the-ancients', 'natures-wrath'],
    ['oath-of-glory', 'inspiring-smite'],
    ['oath-of-glory', 'peerless-athlete'],
    ['oath-of-vengeance', 'vow-of-enmity'],
  ])('%s %s spends a Channel Divinity use', (sub, feature) => {
    expect(spendsFrom(`feature-${sub}-${feature}`, character('paladin', 3, { subclassId: sub }))).toBe('feature-paladin-channel-divinity');
  });

  it('capstones and Undying Sentinel are once per Long Rest; Glorious Defense uses the Charisma modifier', () => {
    const r = character('paladin', 20, { subclassId: 'oath-of-glory' });
    const pools = derivePools(r, data);
    expect(findPool(pools, 'feature-oath-of-glory-living-legend')).toMatchObject({ max: 1, shortRest: 0 });
    expect(findPool(pools, 'feature-oath-of-glory-glorious-defense')?.askMax).toMatchObject({ ability: 'cha', min: 1 });
    const anc = derivePools(character('paladin', 20, { subclassId: 'oath-of-the-ancients' }), data);
    for (const f of ['undying-sentinel', 'elder-champion']) expect(findPool(anc, `feature-oath-of-the-ancients-${f}`)).toMatchObject({ max: 1, shortRest: 0 });
  });
});

describe('Arcane Trickster spellcasting (third caster)', () => {
  const at = (level: number) => casting(data.rules, 'rogue', level, undefined, 'arcane-trickster');

  it('casts Wizard spells with Intelligence from Rogue 3 with the third-caster table', () => {
    expect(at(2)).toBeUndefined();
    expect(at(3)).toMatchObject({ ability: 'int', kind: 'third', list: 'wizard', cantrips: 2, prepared: 3, maxSpellLevel: 1, slots: [{ level: 1, count: 2 }] });
    expect(at(10)).toMatchObject({ cantrips: 3, prepared: 7 });
    expect(at(19)).toMatchObject({ prepared: 12, maxSpellLevel: 4 });
    expect(casting(data.rules, 'rogue', 5, undefined, 'assassin')).toBeUndefined();
  });

  it('creation asks for Wizard spells; Mage Hand is always prepared on top of them', () => {
    const d = draft({ classId: 'rogue', level: 3, subclassId: 'arcane-trickster' });
    expect(stepsFor(data, d, false)).toContain('spells');
    expect(stepProblems('spells', data, d, false)).toEqual(['Pick 2 more cantrips.', 'Pick 3 more spells.']);
    const opts = spellOptions(data.spells, 'wizard', 1, false);
    const cantrips = opts.cantrips.filter((s) => s.id !== 'spell-mage-hand').slice(0, 2).map((s) => s.id);
    d.spells = { cantrips, prepared: opts.spells.slice(0, 3).map((s) => s.id), extra: [] };
    expect(stepProblems('spells', data, d, false)).toEqual([]);
    const r = buildRecord(data, d, { id: 'at', now: NOW });
    expect(r.spells.cantrips).toEqual(cantrips);
    expect(r.spells.extra).toEqual([{ source: 'feature-arcane-trickster-spellcasting', list: 'rogue', cantrips: ['spell-mage-hand'], spells: [] }]);
    expect(characterCards(r, data).map((c) => c.id)).toContain('spell-mage-hand');
    expect(findPool(derivePools(r, data), 'slots:1')).toMatchObject({ max: 2, shortRest: 0 });
    // Thief has no spells step.
    expect(stepsFor(data, draft({ classId: 'rogue', level: 3, subclassId: 'thief' }), false)).not.toContain('spells');
  });

  it('Spell Thief is once per Long Rest', () => {
    expect(findPool(derivePools(character('rogue', 17, { subclassId: 'arcane-trickster' }), data), 'feature-arcane-trickster-spell-thief')).toMatchObject({ max: 1 });
  });
});

describe('Soulknife', () => {
  it('Psionic Energy Dice: 4/6/8/10/12; a Short Rest gives back one, a Long Rest all', () => {
    const r = (level: number) => character('rogue', level, { subclassId: 'soulknife' });
    const at = (level: number) => findPool(derivePools(r(level), data), 'feature-soulknife-psionic-power')!;
    expect([3, 5, 9, 13, 17].map((l) => at(l).max)).toEqual([4, 6, 8, 10, 12]);
    expect(at(3)).toMatchObject({ unit: 'Psionic Energy Dice', shortRest: 1 });
    const spent = { 'feature-soulknife-psionic-power': { spent: 3 } };
    const pools = derivePools(r(3), data, spent);
    expect(shortRest(spent, pools).counters).toEqual({ 'feature-soulknife-psionic-power': { spent: 2 } });
    expect(longRest(spent, pools).counters).toEqual({});
  });

  it('Soul Blades spends a die; Psychic Veil and Rend Mind are once per Long Rest', () => {
    const r = character('rogue', 17, { subclassId: 'soulknife' });
    expect(spendsFrom('feature-soulknife-soul-blades', r)).toBe('feature-soulknife-psionic-power');
    const pools = derivePools(r, data);
    for (const f of ['psychic-veil', 'rend-mind']) expect(findPool(pools, `feature-soulknife-${f}`)).toMatchObject({ max: 1 });
  });
});

describe('Ranger subclasses', () => {
  const companion = (level: number) =>
    optionGroups(data, draft({ classId: 'ranger', level, subclassId: 'beast-master' }), false).find((g) => g.feature === 'feature-beast-master-primal-companion');

  it('Beast Master picks one companion of three; its stat block card goes on the character page', () => {
    const g = companion(3)!;
    expect(g.count).toBe(1);
    expect(g.options.map((o) => o.name)).toEqual(['Beast of the Land', 'Beast of the Sea', 'Beast of the Sky']);
    for (const o of g.options) expect(o.fullText).toMatch(/\| STR \| DEX \| CON \| INT \| WIS \| CHA \|/);
    const r = character('ranger', 3, {
      subclassId: 'beast-master',
      choices: { ...emptyDraft().choices, classOptions: { 'feature-beast-master-primal-companion': ['feature-beast-master-beast-of-the-sky'] } },
    });
    const cards = characterCards(r, data).map((c) => c.id);
    expect(cards).toContain('feature-beast-master-beast-of-the-sky');
    expect(cards).not.toContain('feature-beast-master-beast-of-the-land');
    // The beast can be changed at Level Up.
    const up = levelUpDraft(r);
    expect(levelUpSteps(data, { ...up, level: 3 }, up, false)).toContain('choices');
  });

  it('Fey Wanderer and Gloom Stalker spells are always prepared; their uses follow the Wisdom modifier', () => {
    expect(ids('ranger', 5, 'fey-wanderer')).toEqual(expect.arrayContaining(['spell-charm-person', 'spell-misty-step']));
    expect(ids('ranger', 17, 'gloom-stalker')).toEqual(expect.arrayContaining(['spell-disguise-self', 'spell-rope-trick', 'spell-fear', 'spell-greater-invisibility', 'spell-seeming']));
    const fey = derivePools(character('ranger', 15, { subclassId: 'fey-wanderer' }), data);
    expect(findPool(fey, 'feature-fey-wanderer-misty-wanderer')?.askMax).toMatchObject({ ability: 'wis' });
    expect(findPool(fey, 'feature-fey-wanderer-fey-reinforcements')).toMatchObject({ max: 1 });
    const gloom = derivePools(character('ranger', 3, { subclassId: 'gloom-stalker' }), data);
    expect(findPool(gloom, 'feature-gloom-stalker-dread-ambusher')?.askMax).toMatchObject({ ability: 'wis', min: 1 });
    expect(data.cards.get('feature-gloom-stalker-umbral-sight')!.summary).toMatch(/Darkvision 60 ft/);
  });
});
