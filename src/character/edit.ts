// Edit a saved character (#76). Pure functions, no I/O: the screens are in EditCharacter.tsx,
// saving in store.ts (updateBuild). Like Level Up (levelUp.ts), an edit is the character's
// draft run through the creation rules (rules.ts), but at the same level and only for:
// - Feats: the feats picked in class choice groups (Ability Score Improvement levels, Fighting
//   Style, Epic Boon), the Origin feat from Human Versatile, and the choices inside every feat
//   the character has (the background's feat included; the background itself stays).
// - Weapon Mastery: the mastered weapons (#70), so the mastery property cards follow.
// - Spells: class cantrips and prepared spells, and the extra spells from feats or species.
// Species, background, class, subclass, level, ability score increases, Primal/Divine Order
// and non-feat class options (Invocations, Metamagic) are copied from the record, whatever the
// draft holds, so Edit can't change them.
//
// The pickers check what creation checks (counts, spell levels, feat prerequisites, repeats);
// there are no Level Up swap limits: Edit is for fixing or rethinking a build.
//
// What stays: spent HP, slots and uses, inventory, custom cards, PIN, party link and level
// history. Spent uses of a card the edit removes are dropped with it (record.resources). The
// HP maximum follows Tough and Boon of Fortitude (withLevelFields).
//
// "Undo last level up" puts back the record as it was before that Level Up (levelHistory's
// `undo` snapshot), so it also undoes edits made since: the snapshot is not rewritten.

import { findClass } from '../data/rules.ts';
import {
  buildRecord,
  extraSpellSources,
  featSlots,
  featStepProblems,
  masteryCount,
  optionGroups,
  speciesFeatChoices,
  stepProblems,
  type Draft,
  type RulesData,
} from './rules.ts';
import { draftFromRecord, levelFields, withLevelFields, type LevelFields } from './levelUp.ts';
import { freeCastKey } from './resources.ts';
import type { CharacterRecord } from './schema.ts';

export type EditSection = 'feats' | 'weapons' | 'spells';

export const SECTION_TITLES: Record<EditSection, string> = {
  feats: 'Feats',
  weapons: 'Weapon Mastery',
  spells: 'Spells',
};

/** The record as a draft to edit (deep copies). */
export const editDraft = (record: CharacterRecord): Draft => draftFromRecord(record);

/** Class choice groups that hold feats (ASI levels, Fighting Style, Epic Boon): the ones Edit reopens. */
export function featGroupFilter(data: RulesData, draft: Draft, show2014: boolean): (feature: string) => boolean {
  const keys = new Set(
    optionGroups(data, draft, show2014)
      .filter((g) => g.options.length > 0 && g.options.every((c) => c.category === 'feat'))
      .map((g) => g.feature),
  );
  return (feature) => keys.has(feature);
}

/** The sections this character has something to edit in, in order. */
export function editSections(data: RulesData, draft: Draft, show2014: boolean): EditSection[] {
  const out: EditSection[] = [];
  const only = featGroupFilter(data, draft, show2014);
  if (
    optionGroups(data, draft, show2014).some((g) => only(g.feature)) ||
    speciesFeatChoices(data, draft.speciesId).length > 0 ||
    featSlots(data, draft).some((s) => s.feat.choices?.length)
  )
    out.push('feats');
  if (draft.classId && masteryCount(data.rules, draft.classId, draft.level) > 0) out.push('weapons');
  if ((draft.classId && findClass(data.rules, draft.classId).spellcasting) || extraSpellSources(data, draft).length > 0) out.push('spells');
  return out;
}

/** What still needs fixing in a section (plain English), empty when it is fine. */
export function editProblems(section: EditSection, data: RulesData, draft: Draft, show2014: boolean): string[] {
  if (section === 'feats') {
    const p = stepProblems('choices', data, draft, show2014, featGroupFilter(data, draft, show2014));
    for (const c of speciesFeatChoices(data, draft.speciesId))
      if (!c.options.some((o) => o.id === draft.choices.speciesFeats[c.trait])) p.push('Pick an Origin feat for Versatile.');
    p.push(...featStepProblems(data, draft, 'species', show2014, () => true));
    p.push(...featStepProblems(data, draft, 'background', show2014, () => true));
    return p;
  }
  return stepProblems(section, data, draft, show2014);
}

const spellIds = (r: Pick<CharacterRecord, 'spells'>) => [
  ...r.spells.cantrips,
  ...r.spells.prepared,
  ...r.spells.extra.flatMap((e) => [...e.cantrips, ...e.spells]),
];

/** Every card id the record shows (features and spells). */
const cardIds = (r: Pick<CharacterRecord, 'features' | 'spells'>) => new Set([...r.features, ...spellIds(r)]);

/**
 * The record after the edit. Features and extra spells are rebuilt from the rules, as on Level Up
 * (cards a removed feat granted go with it); card ids this app doesn't know are kept. Only the
 * fields Edit may change come from the draft.
 */
export function applyEdit(data: RulesData, record: CharacterRecord, draft: Draft, now: Date): CharacterRecord {
  const before = draftFromRecord(record);
  // Edit can't change these, whatever the draft says.
  const locked: Draft = {
    ...draft,
    name: record.name,
    speciesId: before.speciesId,
    classId: before.classId,
    level: before.level,
    subclassId: before.subclassId,
    backgroundId: before.backgroundId,
    choices: {
      ...draft.choices,
      species: before.choices.species,
      abilityBoosts: before.choices.abilityBoosts,
      classOrders: before.choices.classOrders,
      classOptions: lockedOptions(data, before, draft),
    },
  };
  const built = buildRecord(data, locked, { id: record.id, now });
  const unknown = record.features.filter((id) => !data.cards.has(id) && !built.features.includes(id));
  return {
    ...record,
    updatedAt: now.toISOString(),
    rulesVersion: built.rulesVersion,
    choices: built.choices,
    spells: built.spells,
    features: [...built.features, ...unknown],
  };
}

/** Feat groups from the draft, every other class option group as the record has it. */
function lockedOptions(data: RulesData, before: Draft, draft: Draft): Record<string, string[]> {
  const isFeatGroup = featGroupFilter(data, before, true);
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(before.choices.classOptions)) if (!isFeatGroup(k)) out[k] = v;
  for (const [k, v] of Object.entries(draft.choices.classOptions)) if (isFeatGroup(k)) out[k] = v;
  return out;
}

/** Cards the edit adds and removes (features and spells), for the review. */
export function editChanges(before: CharacterRecord, after: CharacterRecord): { added: string[]; removed: string[] } {
  const a = cardIds(before);
  const b = cardIds(after);
  return { added: [...b].filter((id) => !a.has(id)), removed: [...a].filter((id) => !b.has(id)) };
}

/** The fields an edit writes: the same as a Level Up's (level and history unchanged). */
export const editFields = (r: CharacterRecord): LevelFields => levelFields(r);

/**
 * Write edit fields onto a record (store.updateBuild saves it, the page shows it): HP maximum
 * follows the feats, and spent uses of cards that are gone are dropped ("free-cast:<spell>"
 * counters of removed spells too). Slots and pools of cards still there keep their counts.
 */
export function withEditFields(record: CharacterRecord, fields: LevelFields): CharacterRecord {
  const next = withLevelFields(record, fields);
  const now = cardIds(fields);
  const gone = [...cardIds(record)].filter((id) => !now.has(id));
  if (!gone.length) return next;
  const goneKeys = new Set(gone.flatMap((id) => [id, freeCastKey(id)]));
  const kept = Object.entries(record.resources).filter(([k]) => !goneKeys.has(k));
  return kept.length === Object.keys(record.resources).length ? next : { ...next, resources: Object.fromEntries(kept) };
}
