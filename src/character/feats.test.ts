import { describe, expect, it } from 'vitest';
import { data } from './testData.ts';
import { asiKey, buildRecord, emptyDraft, featSlots, featUnmet, masteryCardIds, optionGroups, prereqContext, stepProblems, type Draft } from './rules.ts';
import { abilityPrerequisite, featChoiceLabels, featChoiceOptions, featKey, prerequisiteParts, prerequisiteProblem } from './feats.ts';
import { applyLevelUp, levelFields, levelUpDraft, levelUpProblems, numberChanges, undoLevelUp, withLevelFields } from './levelUp.ts';
import { baseMaxHp, featHpBonus, readHealth, setBaseMaxHp, withFeatHp } from './hp.ts';
import type { ClassId } from '../data/cardSchema.ts';

const feats = [...data.cards.values()].filter((c) => c.category === 'feat');
const card = (id: string) => data.cards.get(id)!;
const ASI = (cls: ClassId, level = 4) => asiKey(`feature-${cls}-ability-score-improvement`, level);

function draft(cls: ClassId, level: number, over: Partial<Draft['choices']> = {}, rest: Partial<Draft> = {}): Draft {
  return {
    ...emptyDraft(),
    name: 'Test',
    classId: cls,
    level,
    speciesId: 'dwarf',
    backgroundId: 'sage',
    choices: { ...emptyDraft().choices, ...over },
    ...rest,
  };
}

describe('feat catalogue (#61)', () => {
  it('has every PHB 2024 feat: 10 Origin, 43 General, 10 Fighting Style, 12 Epic Boons', () => {
    const count = (tag: string) => feats.filter((c) => c.tags.includes(tag)).length;
    expect(count('origin')).toBe(10);
    expect(count('general')).toBe(43);
    expect(count('fighting-style')).toBe(10);
    expect(count('epic-boon')).toBe(12);
  });

  it('every Fighting Style and Epic Boon is an option of its features', () => {
    for (const c of feats.filter((f) => f.tags.includes('fighting-style'))) expect(c.optionOf).toContain('feature-fighter-fighting-style');
    for (const c of feats.filter((f) => f.tags.includes('epic-boon'))) expect(c.optionOf).toContain('feature-wizard-epic-boon');
  });

  it('a level 19 Epic Boon group offers all 12 boons', () => {
    const g = optionGroups(data, draft('fighter', 19), false).find((x) => x.feature === 'feature-fighter-epic-boon')!;
    expect(g.options).toHaveLength(12);
  });

  it('splits prerequisites, keeping ability lists together', () => {
    expect(prerequisiteParts('Level 4+, Intelligence, Wisdom or Charisma 13+')).toEqual(['Level 4+', 'Intelligence, Wisdom or Charisma 13+']);
    expect(abilityPrerequisite(card('feat-ritual-caster'))).toBe('Intelligence, Wisdom or Charisma 13+');
    expect(abilityPrerequisite(card('feat-lightly-armored'))).toBeUndefined();
  });
});

describe('feat prerequisites (#61)', () => {
  it('checks spellcasting, armor training and Fighting Style', () => {
    const ctx = { level: 4, spellcasting: false, fightingStyle: false, armor: new Set<'light'>(['light']) };
    expect(prerequisiteProblem(card('feat-war-caster'), ctx)).toMatch(/Spellcasting/);
    expect(prerequisiteProblem(card('feat-heavily-armored'), ctx)).toBe('Needs Medium armor training');
    expect(prerequisiteProblem(card('feat-moderately-armored'), ctx)).toBeUndefined();
    expect(prerequisiteProblem(card('feat-shield-master'), ctx)).toBe('Needs Shield training');
    expect(prerequisiteProblem(card('feat-interception'), ctx)).toMatch(/Fighting Style/);
    expect(prerequisiteProblem(card('feat-boon-of-speed'), ctx)).toBe('Needs level 19');
  });

  it('a level 4 Wizard can take War Caster but not Heavily Armored; a Barbarian the other way round', () => {
    const wiz = draft('wizard', 4);
    expect(featUnmet(data, wiz, card('feat-war-caster'), ASI('wizard'))).toBeUndefined();
    expect(featUnmet(data, wiz, card('feat-heavily-armored'), ASI('wizard'))).toBe('Needs Medium armor training');
    const barb = draft('barbarian', 4);
    expect(featUnmet(data, barb, card('feat-war-caster'), ASI('barbarian'))).toMatch(/Spellcasting/);
    expect(featUnmet(data, barb, card('feat-heavily-armored'), ASI('barbarian'))).toBeUndefined();
  });

  it('an armor feat taken earlier counts, but a feat never qualifies itself', () => {
    const d = draft('wizard', 8, { classOptions: { [ASI('wizard')]: ['feat-moderately-armored'] } });
    expect(prereqContext(data, d).armor.has('medium')).toBe(true);
    expect(featUnmet(data, d, card('feat-heavily-armored'), ASI('wizard', 8))).toBeUndefined();
    expect(featUnmet(data, d, card('feat-heavily-armored'), ASI('wizard'))).toBe('Needs Medium armor training');
  });

  it('Divine Order: Protector gives Heavy armor training', () => {
    const d = draft('cleric', 4, { classOrders: { 'feature-cleric-divine-order': 'Protector' } });
    expect(featUnmet(data, d, card('feat-heavy-armor-master'), ASI('cleric'))).toBeUndefined();
    expect(featUnmet(data, draft('cleric', 4), card('feat-heavy-armor-master'), ASI('cleric'))).toBe('Needs Heavy armor training');
  });

  it('a feat can be taken once unless it is repeatable', () => {
    const d = draft('fighter', 6, { classOptions: { [ASI('fighter')]: ['feat-alert'], [ASI('fighter', 6)]: [] } }, { backgroundId: 'sage' });
    expect(featUnmet(data, d, card('feat-alert'), ASI('fighter', 6))).toBe('You already have this feat');
    expect(featUnmet(data, d, card('feat-magic-initiate'), ASI('fighter', 6))).toBeUndefined(); // sage's, but repeatable
  });

  it('Fighter ASI levels offer the Fighting Style feats; a Wizard’s do not', () => {
    const fighter = optionGroups(data, draft('fighter', 4), false).find((g) => g.feature === ASI('fighter'))!;
    expect(fighter.options.map((c) => c.id)).toContain('feat-blind-fighting');
    const wizard = optionGroups(data, draft('wizard', 4), false).find((g) => g.feature === ASI('wizard'))!;
    expect(wizard.options.map((c) => c.id)).not.toContain('feat-blind-fighting');
  });

  it('the choices step reports a picked feat whose prerequisite is not met', () => {
    const d = draft('barbarian', 4, { classOptions: { [ASI('barbarian')]: ['feat-war-caster'] } });
    expect(stepProblems('choices', data, d, false).join()).toMatch(/War Caster: Needs a Spellcasting/);
  });
});

describe('feat choices (#61)', () => {
  const env = { spells: data.spells, weapons: data.rules.weapons ?? [], savingThrows: ['str', 'con'] as const, show2014: false };

  it('Resilient leaves out the class’s saving throws', () => {
    const opts = featChoiceOptions(card('feat-resilient').choices![0], { ...env, savingThrows: ['str', 'con'] });
    expect(opts.map((o) => o.value)).toEqual(['dex', 'int', 'wis', 'cha']);
  });

  it('Fey-Touched offers level 1 Divination and Enchantment spells only', () => {
    const choice = card('feat-fey-touched').choices!.find((c) => c.kind === 'spell')!;
    const opts = featChoiceOptions(choice, { ...env, savingThrows: [] });
    expect(opts.map((o) => o.value)).toContain('spell-bless');
    expect(opts.map((o) => o.value)).toContain('spell-detect-magic');
    expect(opts.map((o) => o.value)).not.toContain('spell-magic-missile');
    for (const o of opts) expect(['divination', 'enchantment']).toContain(card(o.value).spell!.school);
  });

  it('asks for the choices, stores them and shows them on the card', () => {
    const key = featKey('feat-resilient', ASI('fighter'));
    const d = draft('fighter', 4, { classOptions: { [ASI('fighter')]: ['feat-resilient'] } });
    expect(stepProblems('choices', data, d, false).join()).toMatch(/Resilient: pick one/);
    d.choices.featChoices = { [key]: { ability: ['str'] } };
    expect(stepProblems('choices', data, d, false).join()).toMatch(/isn’t allowed/); // Fighters already have Str saves
    d.choices.featChoices = { [key]: { ability: ['wis'] }, 'feat-elemental-adept@old': { 'damage-type': ['Fire'] } };
    expect(stepProblems('choices', data, d, false).filter((p) => /Resilient/.test(p))).toEqual([]);
    const rec = buildRecord(data, d, { id: 'x', now: new Date(0) });
    expect(rec.choices.featChoices).toEqual({ [key]: { ability: ['wis'] } }); // the stale key is dropped
    expect(featChoiceLabels(rec.choices.featChoices, data).get('feat-resilient')).toBe('Wisdom');
  });

  it('Level Up asks for a new feat’s choices', () => {
    const before = draft('wizard', 3, {}, { subclassId: 'evoker' });
    const after = { ...before, level: 4, choices: { ...before.choices, classOptions: { [ASI('wizard')]: ['feat-elemental-adept'] } } };
    expect(levelUpProblems('choices', data, before, after, false).join()).toMatch(/Elemental Adept: pick one for “Damage type”/);
  });

  it('Fey-Touched adds Misty Step and the chosen spell as cards', () => {
    const key = featKey('feat-fey-touched', ASI('wizard'));
    const d = draft('wizard', 4, { classOptions: { [ASI('wizard')]: ['feat-fey-touched'] }, featChoices: { [key]: { ability: ['int'], spell: ['spell-bless'] } } });
    const rec = buildRecord(data, d, { id: 'x', now: new Date(0) });
    expect(rec.spells.extra).toContainEqual({ source: key, list: 'wizard', cantrips: [], spells: ['spell-misty-step', 'spell-bless'] });
    expect(featChoiceLabels(rec.choices.featChoices, data).get('feat-fey-touched')).toBe('Intelligence · Bless');
  });

  it('Telekinetic adds Mage Hand as a cantrip; Shadow-Touched adds Invisibility', () => {
    const tk = featKey('feat-telekinetic', ASI('fighter'));
    const st = featKey('feat-shadow-touched', ASI('fighter', 6));
    const d = draft('fighter', 6, {
      classOptions: { [ASI('fighter')]: ['feat-telekinetic'], [ASI('fighter', 6)]: ['feat-shadow-touched'] },
      featChoices: { [tk]: { ability: ['int'] }, [st]: { ability: ['cha'], spell: ['spell-disguise-self'] } },
    });
    const rec = buildRecord(data, d, { id: 'x', now: new Date(0) });
    expect(rec.spells.extra.find((e) => e.source === tk)).toMatchObject({ cantrips: ['spell-mage-hand'], spells: [] });
    expect(rec.spells.extra.find((e) => e.source === st)).toMatchObject({ spells: ['spell-invisibility', 'spell-disguise-self'] });
  });

  it('Weapon Master adds the picked weapon’s mastery card', () => {
    const key = featKey('feat-weapon-master', ASI('wizard'));
    const d = draft('wizard', 4, { classOptions: { [ASI('wizard')]: ['feat-weapon-master'] }, featChoices: { [key]: { weapon: ['dagger'] } } });
    expect(masteryCardIds(data, d)).toEqual(['weapon-mastery-nick']);
  });

  it('lists the feats with where they came from', () => {
    const d = draft('fighter', 4, { classOptions: { [ASI('fighter')]: ['feat-tough'] } }, { backgroundId: 'soldier' });
    expect(featSlots(data, d).map((s) => s.key)).toEqual(['feat-savage-attacker@background', `feat-tough@${ASI('fighter')}`]);
  });
});

describe('Tough and Boon of Fortitude raise max HP (#61)', () => {
  it('Tough gives 2 per level; the Boon of Fortitude 40', () => {
    expect(featHpBonus({ features: ['feat-tough'], level: 5 })).toBe(10);
    expect(featHpBonus({ features: ['feat-tough', 'feat-boon-of-fortitude'], level: 20 })).toBe(80);
    expect(featHpBonus({ features: ['feat-alert'], level: 5 })).toBe(0);
  });

  it('the typed max HP gets the bonus on top, and a change in the bonus moves it', () => {
    const h = setBaseMaxHp(readHealth({}), 30, 8);
    expect(h).toMatchObject({ maxHp: 38, hp: 38, featHp: 8 });
    expect(baseMaxHp(h)).toBe(30);
    expect(withFeatHp(h, 10)).toMatchObject({ maxHp: 40, hp: 40, featHp: 10 });
    expect(withFeatHp({ ...h, hp: 20 }, 10)).toMatchObject({ maxHp: 40, hp: 20 });
    expect(withFeatHp(h, 0)).toEqual({ ...h, maxHp: 30, hp: 30, featHp: undefined });
    expect(withFeatHp(readHealth({}), 10).maxHp).toBeNull();
  });

  it('a Level Up with Tough adds 2 to max HP; its undo takes them back', () => {
    const d = draft('fighter', 4, { classOptions: { [ASI('fighter')]: ['feat-tough'], 'feature-fighter-fighting-style': ['feat-defense'] }, weaponMasteries: ['longsword', 'dagger', 'shortbow', 'spear'] });
    const rec = { ...buildRecord(data, d, { id: 'x', now: new Date(0) }), health: setBaseMaxHp(readHealth({}), 36, 8) };
    expect(rec.health.maxHp).toBe(44);
    const up = applyLevelUp(data, rec, levelUpDraft(rec), new Date(1));
    expect(numberChanges(data, d, levelUpDraft(rec))).toContainEqual({ label: 'Max HP from feats', from: '+8', to: '+10' });
    const after = withLevelFields(rec, levelFields(up));
    expect(after.health).toMatchObject({ maxHp: 46, featHp: 10 });
    const undone = withLevelFields(after, levelFields(undoLevelUp(after, new Date(2))!));
    expect(undone.health).toMatchObject({ maxHp: 44, featHp: 8 });
  });

  it('taking Tough at a Level Up adds 2 × the new level', () => {
    const d = draft('wizard', 3, {}, { subclassId: 'evoker' });
    const rec = { ...buildRecord(data, d, { id: 'x', now: new Date(0) }), health: setBaseMaxHp(readHealth({}), 20, 0) };
    const next = levelUpDraft(rec);
    next.choices.classOptions[ASI('wizard')] = ['feat-tough'];
    const after = withLevelFields(rec, levelFields(applyLevelUp(data, rec, next, new Date(1))));
    expect(after.health).toMatchObject({ maxHp: 28, featHp: 8 });
  });
});
