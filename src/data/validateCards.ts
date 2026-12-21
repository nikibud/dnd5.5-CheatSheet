// Validates card data against the schema in cardSchema.ts. Pure and dependency-free so it can
// run in the browser (e.g. importing custom cards later), in Vitest and in scripts/validate-data.ts.

import {
  ABILITIES,
  ACTION_COSTS,
  CARD_TYPES,
  CATEGORIES,
  CLASS_IDS,
  FEAT_CHOICE_KINDS,
  RECHARGES,
  SCHEMA_VERSION,
  SOURCES,
  SPELL_SCHOOLS,
} from './cardSchema.ts';
import type { Card } from './cardSchema.ts';
import { REPLACED_CARD_IDS } from './idMigrations.ts';

export const MAX_SUMMARY_LENGTH = 220;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const oneOf = (list: readonly string[], v: unknown): boolean =>
  typeof v === 'string' && list.includes(v);

const REQUIRED_STRINGS = ['id', 'name', 'summary', 'fullText'] as const;
const OPTIONAL_STRINGS = ['castingTime', 'range', 'duration', 'replacedBy', 'prerequisite'] as const;

/** #61: a feat's `choices` list (see FeatChoice). */
function validateFeatChoices(choices: unknown, err: (m: string) => void) {
  if (!Array.isArray(choices) || choices.length === 0) return err('"choices" must be a non-empty list');
  const ids = new Set<string>();
  for (const c of choices) {
    if (!isObj(c) || !isNonEmptyString(c.id) || !isNonEmptyString(c.label) || !oneOf(FEAT_CHOICE_KINDS, c.kind)) {
      err(`"choices" entries need id, label and kind (one of ${FEAT_CHOICE_KINDS.join(', ')})`);
      continue;
    }
    if (ids.has(c.id)) err(`"choices" id "${c.id}" is used twice`);
    ids.add(c.id);
    if (c.count !== undefined && !(isInt(c.count) && c.count >= 1)) err(`"choices" ${c.id}: "count" must be a positive integer`);
    if (c.options !== undefined && (!Array.isArray(c.options) || c.options.length === 0 || c.options.some((o) => !isNonEmptyString(o))))
      err(`"choices" ${c.id}: "options" must be a non-empty list of strings`);
    if (c.kind === 'ability' && Array.isArray(c.options) && c.options.some((o) => !oneOf(ABILITIES, o)))
      err(`"choices" ${c.id}: ability options must be ${ABILITIES.join(', ')}`);
    if (Array.isArray(c.options) && isInt(c.count) && c.count > c.options.length)
      err(`"choices" ${c.id}: "count" is more than the options`);
    if (c.notProficientSave !== undefined && (c.kind !== 'ability' || typeof c.notProficientSave !== 'boolean'))
      err(`"choices" ${c.id}: "notProficientSave" is true/false and only for ability choices`);
    if (c.kind === 'spell') {
      const sp = c.spell;
      if (!isObj(sp) || !isInt(sp.level) || sp.level < 0 || sp.level > 9) err(`"choices" ${c.id}: spell choices need "spell.level" 0–9`);
      else if (sp.schools !== undefined && (!Array.isArray(sp.schools) || sp.schools.some((x) => !oneOf(SPELL_SCHOOLS, x))))
        err(`"choices" ${c.id}: "spell.schools" must list spell schools`);
      if (c.options !== undefined) err(`"choices" ${c.id}: spell choices take "spell", not "options"`);
    } else if (c.spell !== undefined) err(`"choices" ${c.id}: only spell choices take "spell"`);
  }
}

function validateUses(uses: unknown, err: (m: string) => void) {
  if (!isObj(uses)) return err('"uses" must be an object');
  const { max, recharge, regainOnShortRest, shortRestFromLevel, label, plusAbilityModifier } = uses;
  if (plusAbilityModifier !== undefined && !oneOf(ABILITIES, plusAbilityModifier))
    err(`"uses.plusAbilityModifier" must be one of ${ABILITIES.join(', ')}`);
  if (plusAbilityModifier !== undefined && isObj(max) && 'abilityModifier' in max)
    err('"uses.plusAbilityModifier" can\'t be combined with an {abilityModifier} maximum');
  if (!oneOf(RECHARGES, recharge)) err(`"uses.recharge" must be one of ${RECHARGES.join(', ')}`);
  if (regainOnShortRest !== undefined && !(isInt(regainOnShortRest) && regainOnShortRest > 0))
    err('"uses.regainOnShortRest" must be a positive integer');
  if (shortRestFromLevel !== undefined &&
    !(isInt(shortRestFromLevel) && shortRestFromLevel >= 1 && shortRestFromLevel <= 20))
    err('"uses.shortRestFromLevel" must be a level 1–20');
  if (label !== undefined && !isNonEmptyString(label)) err('"uses.label" must be a non-empty string');
  if (isInt(max)) {
    if (max < 1) err('"uses.max" must be at least 1');
  } else if (max === 'proficiency-bonus') {
    // ok
  } else if (isObj(max) && 'byLevel' in max) {
    const table = max.byLevel;
    if (!isObj(table) || Object.keys(table).length === 0)
      err('"uses.max.byLevel" must be a non-empty object');
    else
      for (const [lvl, n] of Object.entries(table))
        if (!/^\d+$/.test(lvl) || +lvl < 1 || +lvl > 20 || !isInt(n) || n < 0)
          err(`"uses.max.byLevel" entry ${lvl}: ${String(n)} is invalid`);
  } else if (isObj(max) && 'abilityModifier' in max) {
    if (!oneOf(ABILITIES, max.abilityModifier))
      err(`"uses.max.abilityModifier" must be one of ${ABILITIES.join(', ')}`);
    if (max.min !== undefined && !isInt(max.min)) err('"uses.max.min" must be an integer');
  } else {
    err('"uses.max" must be a number, "proficiency-bonus", {byLevel} or {abilityModifier}');
  }
}

/** Returns a list of problems with one card (empty when valid). */
export function validateCard(card: unknown): string[] {
  const errors: string[] = [];
  if (!isObj(card)) return ['card must be an object'];
  const label = isNonEmptyString(card.id) ? card.id : isNonEmptyString(card.name) ? card.name : '?';
  const err = (m: string) => errors.push(`${label}: ${m}`);

  for (const key of REQUIRED_STRINGS)
    if (!isNonEmptyString(card[key])) err(`missing required field "${key}"`);
  for (const key of OPTIONAL_STRINGS)
    if (card[key] !== undefined && !isNonEmptyString(card[key]))
      err(`"${key}" must be a non-empty string when present`);

  if (isNonEmptyString(card.id) && !ID_PATTERN.test(card.id))
    err('"id" must be lowercase kebab-case (a-z, 0-9, -)');
  if (!oneOf(CATEGORIES, card.category))
    err(`missing or invalid "category" (one of ${CATEGORIES.join(', ')})`);
  if (!oneOf(CARD_TYPES, card.type))
    err(`missing or invalid "type" (one of ${CARD_TYPES.join(', ')})`);
  if (!oneOf(ACTION_COSTS, card.actionCost))
    err(`missing or invalid "actionCost" (one of ${ACTION_COSTS.join(', ')})`);
  if (!oneOf(SOURCES, card.source))
    err(`missing or invalid "source" (one of ${SOURCES.join(', ')})`);
  if (typeof card.concentration !== 'boolean')
    err('missing required field "concentration" (true/false)');
  if (!isInt(card.level) || card.level < 0 || card.level > 20)
    err('missing or invalid "level" (integer 0–20)');

  if (!Array.isArray(card.classes)) err('missing required field "classes" (array, may be empty)');
  else
    for (const c of card.classes)
      if (!oneOf(CLASS_IDS, c)) err(`unknown class "${String(c)}" in "classes"`);

  if (!Array.isArray(card.tags) || card.tags.some((t) => !isNonEmptyString(t)))
    err('missing required field "tags" (array of strings, may be empty)');
  else if (card.source === 'SRD 5.1 (2014)' && !card.tags.includes('2014'))
    err('SRD 5.1 (2014) cards must carry the "2014" tag');
  else if (card.source !== 'SRD 5.1 (2014)' && card.tags.includes('2014'))
    err('only SRD 5.1 (2014) cards may carry the "2014" tag');

  if (card.aliases !== undefined &&
    (!Array.isArray(card.aliases) || card.aliases.length === 0 || card.aliases.some((a) => !isNonEmptyString(a))))
    err('"aliases" must be a non-empty list of names when present');

  if (isNonEmptyString(card.summary) && card.summary.length > MAX_SUMMARY_LENGTH)
    err(`"summary" is ${card.summary.length} characters (max ${MAX_SUMMARY_LENGTH})`);

  if (card.uses !== undefined) validateUses(card.uses, err);

  if (card.category === 'spell' || card.type === 'spell') {
    const enumsValid = oneOf(CATEGORIES, card.category) && oneOf(CARD_TYPES, card.type);
    if (enumsValid && (card.category !== 'spell' || card.type !== 'spell'))
      err('spells need both category "spell" and type "spell"');
    if (isInt(card.level) && card.level > 9) err('spell "level" must be 0–9');
    if (!isNonEmptyString(card.castingTime)) err('spells need "castingTime"');
    if (!isNonEmptyString(card.range)) err('spells need "range"');
    if (!isNonEmptyString(card.duration)) err('spells need "duration"');
    const spell = card.spell;
    if (!isObj(spell)) err('spells need a "spell" block');
    else {
      if (!oneOf(SPELL_SCHOOLS, spell.school)) err('"spell.school" is missing or invalid');
      if (typeof spell.ritual !== 'boolean') err('"spell.ritual" must be true/false');
      const comps = spell.components;
      if (!Array.isArray(comps) || comps.length === 0 || comps.some((c) => !oneOf(['V', 'S', 'M'], c)))
        err('"spell.components" must be a non-empty list of V, S, M');
      else if (comps.includes('M') !== isNonEmptyString(spell.material))
        err('"spell.material" must be set exactly when components include M');
    }
  } else if (card.spell !== undefined) {
    err('only spells may have a "spell" block');
  }

  if (card.grantedBy !== undefined) {
    const kinds = ['class', 'subclass', 'species', 'background', 'feat'];
    if (!Array.isArray(card.grantedBy)) err('"grantedBy" must be an array');
    else
      for (const g of card.grantedBy)
        if (!isObj(g) || !oneOf(kinds, g.kind) || !isNonEmptyString(g.id) ||
          (g.level !== undefined && (!isInt(g.level) || g.level < 1 || g.level > 20)))
          err('"grantedBy" entries need kind, id and an optional level 1–20');
  }

  if (card.spends !== undefined) {
    if (!Array.isArray(card.spends) || card.spends.length === 0) err('"spends" must be a non-empty array');
    else
      for (const s of card.spends)
        if (!isObj(s) || !isNonEmptyString(s.card) || !isInt(s.amount) || s.amount < 1)
          err('"spends" entries need a card id and a positive integer amount');
  }
  if (card.choices !== undefined) {
    if (card.category !== 'feat') err('only feats may have "choices"');
    validateFeatChoices(card.choices, err);
  }
  if (card.grantsSpells !== undefined) {
    if (card.category !== 'feat') err('only feats may have "grantsSpells"');
    if (!Array.isArray(card.grantsSpells) || card.grantsSpells.length === 0 || card.grantsSpells.some((g) => !isNonEmptyString(g)))
      err('"grantsSpells" must be a non-empty list of spell card ids');
  }
  if (card.optionOf !== undefined &&
    (!Array.isArray(card.optionOf) || card.optionOf.length === 0 ||
      card.optionOf.some((o) => !isNonEmptyString(o))))
    err('"optionOf" must be a non-empty list of card ids');
  // #66: option count by class level (Battle Master maneuvers).
  if (card.optionCount !== undefined) {
    const oc = card.optionCount as unknown;
    if (typeof oc !== 'object' || oc === null || Array.isArray(oc) || Object.keys(oc).length === 0 ||
      Object.entries(oc).some(([lvl, n]) => !/^\d+$/.test(lvl) || +lvl < 1 || +lvl > 20 || !Number.isInteger(n) || (n as number) < 1))
      err('"optionCount" must map class levels (1–20) to positive counts');
  }
  return errors;
}

/**
 * Validates a whole data file: shape, every card, unique ids and cross-references.
 * `knownIds` adds ids from other data files that `replacedBy`, `spends` and `optionOf` may point to.
 */
export function validateCardFile(data: unknown, knownIds: ReadonlySet<string> = new Set()): string[] {
  if (!isObj(data)) return ['data file must be a JSON object'];
  const errors: string[] = [];
  if (data.schemaVersion !== SCHEMA_VERSION)
    errors.push(`"schemaVersion" must be ${SCHEMA_VERSION}`);
  if (!Array.isArray(data.attribution) || data.attribution.length === 0 ||
    data.attribution.some((a) => !isNonEmptyString(a)))
    errors.push('"attribution" must be a non-empty list of strings');
  if (!Array.isArray(data.cards)) return [...errors, '"cards" must be an array'];

  const ids = new Set<string>();
  for (const card of data.cards) {
    errors.push(...validateCard(card));
    if (isObj(card) && isNonEmptyString(card.id)) {
      if (ids.has(card.id)) errors.push(`${card.id}: duplicate id`);
      ids.add(card.id);
    }
  }
  const known = (id: string) => ids.has(id) || knownIds.has(id);
  for (const card of data.cards) {
    if (!isObj(card)) continue;
    if (isNonEmptyString(card.replacedBy) && !known(card.replacedBy))
      errors.push(`${String(card.id)}: "replacedBy" points to unknown id "${card.replacedBy}"`);
    if (Array.isArray(card.spends))
      for (const s of card.spends)
        if (isObj(s) && isNonEmptyString(s.card) && !known(s.card))
          errors.push(`${String(card.id)}: "spends" points to unknown id "${s.card}"`);
    if (Array.isArray(card.grantsSpells))
      for (const g of card.grantsSpells)
        if (isNonEmptyString(g) && !known(g))
          errors.push(`${String(card.id)}: "grantsSpells" points to unknown id "${g}"`);
    if (Array.isArray(card.optionOf))
      for (const o of card.optionOf)
        if (isNonEmptyString(o) && !known(o))
          errors.push(`${String(card.id)}: "optionOf" points to unknown id "${o}"`);
  }
  return errors;
}

/**
 * #60, "2014 only when 2024 lacks it", checked across every card file at once:
 * - no 2014 card has a 2024 card of the same name and category, or a `replacedBy` (species
 *   traits are left out of the name check: Half-Elf's Darkvision is not a version of Tiefling's);
 * - no id in REPLACED_CARD_IDS (src/data/idMigrations.ts) is still a card, and each points to one.
 */
export function validateEditions(cards: readonly Card[]): string[] {
  const errors: string[] = [];
  const ids = new Set(cards.map((c) => c.id));
  const key = (c: Card) => `${c.category}:${c.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
  const newer = new Map(cards.filter((c) => c.source !== 'SRD 5.1 (2014)').map((c) => [key(c), c.id]));
  for (const c of cards) {
    if (c.source !== 'SRD 5.1 (2014)') continue;
    const twin = c.category === 'species-trait' ? undefined : newer.get(key(c));
    if (twin) errors.push(`${c.id}: 2014 card has a 2024 version (${twin}); remove it and add it to REPLACED_CARD_IDS`);
    if (c.replacedBy) errors.push(`${c.id}: replaced by ${c.replacedBy}; remove it and add it to REPLACED_CARD_IDS`);
  }
  for (const [old, now] of Object.entries(REPLACED_CARD_IDS)) {
    if (ids.has(old)) errors.push(`REPLACED_CARD_IDS: ${old} is still a card`);
    if (!ids.has(now)) errors.push(`REPLACED_CARD_IDS: ${old} → unknown card ${now}`);
  }
  return errors;
}
