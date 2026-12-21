// Level Up (#10). Pure functions, no I/O: the screens are in LevelUp.tsx, saving in store.ts
// (updateLevel). The flow reuses the creation wizard's rules (rules.ts): a Level Up is the
// character's draft with `level + 1`, and only the steps that change at the new level are asked.
//
// Rules (SRD 5.2.1, checked against the bundled class feature text):
// - Subclass at class level 3 for every class (rules.json `subclassLevel`).
// - Ability Score Improvement levels and Epic Boon (19) come from the class table; each ASI
//   level is its own pick (rules.ts `asiGroups`).
// - Spell slots, cantrips and prepared spell counts come from the class table for the level, and
//   so do pools like Focus Points or Wild Shape (resources.ts derives them): nothing to store.
//   Spent counts in `record.resources` are kept; a count above a smaller maximum reads as "all spent".
// - Swaps when you gain a level: one cantrip (Bard, Cleric, Druid, Sorcerer, Warlock; the Wizard
//   on a Long Rest, allowed here too), one prepared spell (Bard, Sorcerer, Warlock; Paladin and
//   Ranger after a Long Rest); Cleric, Druid and Wizard may change every prepared spell after
//   any Long Rest, so they are not limited. One Eldritch Invocation, one Metamagic option, or the
//   Fighter's Fighting Style can be replaced (#69: and one Psionic Discipline; the Psion swaps one
//   cantrip and one prepared spell per level, the default limits).
// - #70 Weapon Mastery: the step appears when the number of mastered weapons goes up (Fighter
//   4/10/16, Barbarian 4/10) or the character has fewer picks than it should (made before #70).
//   The new picks are added and one earlier weapon may be swapped.
// - Not tracked: the Wizard's spellbook (prepared spells come from the whole Wizard list, as in
//   creation), ability scores and Hit Points (typed by the player; #61: the Tough and Boon of
//   Fortitude bonus is added to them, see withLevelFields).

import type { ClassId } from '../data/cardSchema.ts';
import { classLevel, findClass } from '../data/rules.ts';
import {
  assembleFeatures,
  buildRecord,
  draftCasting,
  extraSpellSources,
  masteryCount,
  needsSubclass,
  pickedWeapons,
  optionGroups,
  orderChoices,
  stepProblems,
  type Draft,
  type RulesData,
  type StepId,
} from './rules.ts';
import type { CharacterRecord, LevelHistoryEntry, LevelSnapshot } from './schema.ts';
import { featHpBonus, readHealth, withFeatHp } from './hp.ts';

export const MAX_LEVEL = 20;
export const canLevelUp = (record: CharacterRecord) => record.level < MAX_LEVEL;

/** The record as a wizard draft (deep copies, so editing the draft never touches the record). */
export function draftFromRecord(record: CharacterRecord): Draft {
  const c = record.choices;
  return {
    name: record.name,
    speciesId: record.speciesId,
    classId: record.classId,
    level: record.level,
    subclassId: record.subclassId ?? undefined,
    backgroundId: record.backgroundId,
    choices: {
      species: { ...c.species },
      ...(c.abilityBoosts && { abilityBoosts: { mode: c.abilityBoosts.mode, bonuses: { ...c.abilityBoosts.bonuses } } }),
      classOrders: { ...c.classOrders },
      classOptions: Object.fromEntries(Object.entries(c.classOptions).map(([k, v]) => [k, [...v]])),
      speciesFeats: { ...c.speciesFeats },
      ...(c.weaponMasteries && { weaponMasteries: [...c.weaponMasteries] }),
      // #76: feat choices (Fey-Touched's spell, Resilient's ability) were dropped here before.
      ...(c.featChoices && { featChoices: structuredClone(c.featChoices) }),
    },
    spells: {
      cantrips: [...record.spells.cantrips],
      prepared: [...record.spells.prepared],
      extra: record.spells.extra.map((e) => ({ ...e, cantrips: [...e.cantrips], spells: [...e.spells] })),
    },
  };
}

/** The draft for the next level: the same character, one level higher. */
export function levelUpDraft(record: CharacterRecord): Draft {
  return { ...draftFromRecord(record), level: Math.min(MAX_LEVEL, record.level + 1) };
}

export type LevelUpStep = Extract<StepId, 'subclass' | 'choices' | 'weapons' | 'spells' | 'review'>;

/** #70: how many earlier mastered weapons a Level Up may swap. */
export const MASTERY_SWAPS = 1;

/** #70: mastered weapons before and after this Level Up ({ from: 3, to: 4 } for a level 4 Fighter). */
export function masteryChange(data: RulesData, before: Draft, after: Draft): { from: number; to: number; picked: number } {
  return {
    from: masteryCount(data.rules, before.classId!, before.level),
    to: masteryCount(data.rules, after.classId!, after.level),
    picked: pickedWeapons(data.rules, before).length,
  };
}

/** Option groups whose picks can be changed when you gain a level (card text: "you can replace one…"). */
export const REPLACEABLE_ON_LEVEL_UP = ['feature-warlock-eldritch-invocations', 'feature-sorcerer-metamagic', 'feature-fighter-fighting-style', 'feature-battle-master-combat-superiority', 'feature-beast-master-primal-companion', 'feature-psion-psionic-discipline'];

const UNLIMITED = Number.POSITIVE_INFINITY;
/** Classes that may change all prepared spells after any Long Rest. */
const REPREPARE_ALL: ClassId[] = ['cleric', 'druid', 'wizard'];

/** How many of the old cantrips / prepared spells may be swapped out on this Level Up. */
export function swapLimits(classId: ClassId): { cantrips: number; prepared: number } {
  return { cantrips: 1, prepared: REPREPARE_ALL.includes(classId) ? UNLIMITED : 1 };
}

/**
 * Which choice groups the Level Up's "Class choices" step shows: groups that are new at this
 * level or need more picks (Invocations 3 → 5), new named choices, and groups whose picks may
 * be replaced when gaining a level. Earlier ASI levels and Primal/Divine Order are not reopened.
 */
export function levelUpChoiceFilter(data: RulesData, before: Draft, after: Draft, show2014: boolean): (feature: string) => boolean {
  const old = new Map(optionGroups(data, before, show2014).map((g) => [g.feature, g.count]));
  const oldOrders = new Set(orderChoices(data, before).map((o) => o.card));
  const show = new Set<string>();
  for (const g of optionGroups(data, after, show2014))
    if (!old.has(g.feature) || g.count > (old.get(g.feature) ?? 0) || REPLACEABLE_ON_LEVEL_UP.includes(g.feature)) show.add(g.feature);
  for (const o of orderChoices(data, after)) if (!oldOrders.has(o.card)) show.add(o.card);
  return (feature) => show.has(feature);
}

/** True when this Level Up has a group that must get new picks (not only optional swaps). */
function hasNewChoices(data: RulesData, before: Draft, after: Draft, show2014: boolean): boolean {
  const only = levelUpChoiceFilter(data, before, after, show2014);
  const old = new Map(optionGroups(data, before, show2014).map((g) => [g.feature, g.count]));
  return (
    optionGroups(data, after, show2014).some((g) => only(g.feature) && g.count > (old.get(g.feature) ?? 0)) ||
    orderChoices(data, after).some((o) => only(o.card))
  );
}

/** The steps for this Level Up, in order. Review is always last. */
export function levelUpSteps(data: RulesData, before: Draft, after: Draft, show2014: boolean): LevelUpStep[] {
  const cls = findClass(data.rules, after.classId!);
  const steps: LevelUpStep[] = [];
  const hadSubclass = !!before.subclassId && needsSubclass(cls, before.level);
  if (needsSubclass(cls, after.level) && !hadSubclass) steps.push('subclass');
  const only = levelUpChoiceFilter(data, before, after, show2014);
  if (hasNewChoices(data, before, after, show2014) || optionGroups(data, after, show2014).some((g) => only(g.feature))) steps.push('choices');
  const m = masteryChange(data, before, after);
  if (m.to > 0 && (m.to > m.from || m.picked < m.to)) steps.push('weapons');
  if (cls.spellcasting || draftCasting(data, after) || extraSpellSources(data, after).length > extraSpellSources(data, before).length) steps.push('spells');
  steps.push('review');
  return steps;
}

const spellIds = (r: Pick<CharacterRecord, 'spells'>) => [
  ...r.spells.cantrips,
  ...r.spells.prepared,
  ...r.spells.extra.flatMap((e) => [...e.cantrips, ...e.spells]),
];

const removed = (before: string[], after: string[]) => before.filter((id) => !after.includes(id)).length;

/** What still needs doing on a Level Up step (plain English), empty when it is complete. */
export function levelUpProblems(step: LevelUpStep, data: RulesData, before: Draft, after: Draft, show2014: boolean): string[] {
  if (step === 'review') return [];
  if (step === 'choices') {
    const only = levelUpChoiceFilter(data, before, after, show2014);
    const p = stepProblems('choices', data, after, show2014, only);
    for (const g of optionGroups(data, after, show2014)) {
      if (!REPLACEABLE_ON_LEVEL_UP.includes(g.feature)) continue;
      const was = before.choices.classOptions[g.feature] ?? [];
      if (removed(was, after.choices.classOptions[g.feature] ?? []) > 1)
        p.push(`${g.name}: you can replace only one of your earlier picks when you gain a level.`);
    }
    return p;
  }
  const p = stepProblems(step, data, after, show2014);
  if (step === 'weapons' && removed(before.choices.weaponMasteries ?? [], after.choices.weaponMasteries ?? []) > MASTERY_SWAPS)
    p.push('You can swap only one of your weapons when you gain a level. Put the others back.');
  if (step === 'spells' && after.classId) {
    const limit = swapLimits(after.classId);
    if (removed(before.spells.cantrips, after.spells.cantrips) > limit.cantrips)
      p.push('You can swap only one of your cantrips when you gain a level. Put the others back.');
    if (removed(before.spells.prepared, after.spells.prepared) > limit.prepared)
      p.push('You can swap only one of your prepared spells when you gain a level. Put the others back.');
  }
  return p;
}

/** What changes in numbers: "Level 2 slots 0 → 2", "Focus Points 5 → 6", "Prepared spells 5 → 6". */
export function numberChanges(data: RulesData, before: Draft, after: Draft): { label: string; from: string; to: string }[] {
  const out: { label: string; from: string; to: string }[] = [];
  const classId = after.classId!;
  const add = (label: string, from: string | number | undefined, to: string | number | undefined) => {
    if (String(from ?? '–') !== String(to ?? '–')) out.push({ label, from: String(from ?? '–'), to: String(to ?? '–') });
  };
  // #61: Tough (+2 per level) and Boon of Fortitude (+40), added to the max HP the player typed.
  const hpB = featHpBonus({ features: assembleFeatures(data, before), level: before.level });
  const hpA = featHpBonus({ features: assembleFeatures(data, after), level: after.level });
  if (hpA !== hpB) out.push({ label: 'Max HP from feats', from: `+${hpB}`, to: `+${hpA}` });
  add('Proficiency Bonus', `+${classLevel(data.rules, classId, before.level).proficiencyBonus}`, `+${classLevel(data.rules, classId, after.level).proficiencyBonus}`);
  const cls = findClass(data.rules, classId);
  const rowB = classLevel(data.rules, classId, before.level);
  const rowA = classLevel(data.rules, classId, after.level);
  for (const r of cls.resources) add(r.label, rowB.resources?.[r.id], rowA.resources?.[r.id]);
  const cb = draftCasting(data, before);
  const ca = draftCasting(data, after);
  if (ca) {
    add('Cantrips', cb?.cantrips, ca.cantrips);
    add('Prepared spells', cb?.prepared, ca.prepared);
    if (ca.kind === 'pact') {
      const b = cb?.slots[0];
      const a = ca.slots[0];
      add('Pact slots', b && `${b.count} × level ${b.level}`, a && `${a.count} × level ${a.level}`);
    } else
      for (let l = 1; l <= 9; l++) {
        const b = cb?.slots.find((s) => s.level === l)?.count ?? 0;
        const a = ca.slots.find((s) => s.level === l)?.count ?? 0;
        if (a !== b) add(`Level ${l} slots`, b, a);
      }
  }
  return out;
}

export const snapshotOf = (r: CharacterRecord): LevelSnapshot => ({
  level: r.level,
  subclassId: r.subclassId,
  rulesVersion: r.rulesVersion,
  choices: JSON.parse(JSON.stringify(r.choices)) as LevelSnapshot['choices'],
  spells: JSON.parse(JSON.stringify(r.spells)) as LevelSnapshot['spells'],
  features: [...r.features],
});

/** The fields a Level Up (or its undo) writes; everything else in the record is left alone. */
export type LevelFields = LevelSnapshot & Pick<CharacterRecord, 'levelHistory' | 'updatedAt'>;

export const levelFields = (r: CharacterRecord): LevelFields => ({
  ...snapshotOf(r),
  levelHistory: r.levelHistory,
  updatedAt: r.updatedAt,
});

/**
 * Write Level Up (or undo) fields onto a record: what store.updateLevel saves and the page
 * shows. #61: the HP maximum follows the feats (Tough +2 per level, Boon of Fortitude +40),
 * once the player has set it.
 */
export function withLevelFields(record: CharacterRecord, fields: LevelFields): CharacterRecord {
  const next = { ...record, ...fields };
  if (!record.health) return next;
  const health = withFeatHp(readHealth(record), featHpBonus(fields));
  return health === record.health ? next : { ...next, health };
}

/**
 * Apply a finished Level Up to the record. Features are rebuilt from the rules (the snapshot
 * rule in docs/character-schema.md); card ids this app doesn't know (from a newer app) are
 * kept. `resources` (spent counts), inventory, custom cards and the PIN are untouched.
 */
export function applyLevelUp(data: RulesData, record: CharacterRecord, after: Draft, now: Date): CharacterRecord {
  const built = buildRecord(data, after, { id: record.id, now });
  const unknown = record.features.filter((id) => !data.cards.has(id) && !built.features.includes(id));
  const features = [...built.features, ...unknown];
  const oldCards = new Set([...record.features, ...spellIds(record)]);
  const gained = [...features, ...spellIds(built)].filter((id) => !oldCards.has(id));
  const at = now.toISOString();
  const entry: LevelHistoryEntry = { level: built.level, at, gained: [...new Set(gained)], from: record.level, undo: snapshotOf(record) };
  return {
    ...record,
    updatedAt: at,
    rulesVersion: built.rulesVersion,
    level: built.level,
    subclassId: built.subclassId,
    choices: built.choices,
    spells: built.spells,
    features,
    levelHistory: [...record.levelHistory, entry],
  };
}

/** The Level Up that "Undo last level up" would take back, if the record has one. */
export function lastLevelUp(record: CharacterRecord): LevelHistoryEntry | undefined {
  const last = record.levelHistory[record.levelHistory.length - 1];
  return last?.undo && last.level === record.level && last.undo.level === last.from ? last : undefined;
}

/** Put the record back as it was before its last Level Up (spent counts stay, clamped when read). */
export function undoLevelUp(record: CharacterRecord, now: Date): CharacterRecord | undefined {
  const last = lastLevelUp(record);
  if (!last?.undo) return undefined;
  const u = last.undo;
  return {
    ...record,
    updatedAt: now.toISOString(),
    level: u.level,
    subclassId: u.subclassId,
    rulesVersion: u.rulesVersion,
    choices: u.choices,
    spells: u.spells,
    features: u.features,
    levelHistory: record.levelHistory.slice(0, -1),
  };
}
