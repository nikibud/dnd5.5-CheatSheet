// Character-creation rules, driven by public/data/rules.json and the card files. Pure functions
// (no I/O), so they are easy to test and reuse in Level Up (#10).
//
// Spell counts follow the 2024 rules (SRD 5.2.1): every caster uses the class table's
// Cantrips and Prepared Spells columns; a prepared spell must be of a level you have slots
// for (Warlock: the Pact Magic slot level). Paladins and Rangers know no cantrips.

import type { Card, ClassId } from '../data/cardSchema.ts';
import type { BackgroundInfo, CasterKind, ClassInfo, RulesFile, SpeciesInfo, SubclassInfo, WeaponInfo } from '../data/rulesSchema.ts';
import { masteryCardId } from '../data/rulesSchema.ts';
import { classLevel, featuresUpTo, findClass, usesMax } from '../data/rules.ts';
import { isVisible } from '../data/visibility.ts';
import { CHARACTER_SCHEMA_VERSION, cleanName, normalizeName } from './schema.ts';
import type { CharacterChoices, CharacterRecord, CharacterSpells, ExtraSpells } from './schema.ts';
import {
  ARMOR_FEATS,
  BACKGROUND_SLOT,
  REPEATABLE_FEATS,
  armorFromText,
  featChoiceProblems,
  featKey,
  featSpellGroups,
  prerequisiteProblem,
  type ArmorKind,
  type ChoiceEnv,
  type FeatSlot,
  type PrereqContext,
} from './feats.ts';

export interface RulesData {
  rules: RulesFile;
  /** Every card (spells, features, species traits, backgrounds, feats) by id. */
  cards: Map<string, Card>;
  spells: Card[];
}

export function makeRulesData(rules: RulesFile, cardLists: Card[][]): RulesData {
  const cards = new Map<string, Card>();
  for (const list of cardLists) for (const c of list) cards.set(c.id, c);
  return { rules, cards, spells: [...cards.values()].filter((c) => c.category === 'spell') };
}

/** Everything the wizard collects. Optional fields are unset until the player picks them. */
export interface Draft {
  name: string;
  speciesId?: string;
  classId?: ClassId;
  level: number;
  subclassId?: string;
  backgroundId?: string;
  choices: CharacterChoices;
  spells: CharacterSpells;
}

export function emptyDraft(): Draft {
  return {
    name: '',
    level: 1,
    choices: { species: {}, classOrders: {}, classOptions: {}, speciesFeats: {} },
    spells: { cantrips: [], prepared: [], extra: [] },
  };
}

export const findSpecies = (rules: RulesFile, id?: string): SpeciesInfo | undefined =>
  rules.species.find((s) => s.id === id);
export const findBackground = (rules: RulesFile, id?: string): BackgroundInfo | undefined =>
  rules.backgrounds.find((b) => b.id === id);
export const findSubclass = (rules: RulesFile, id?: string): SubclassInfo | undefined =>
  rules.subclasses.find((s) => s.id === id);

export const needsSubclass = (cls: ClassInfo, level: number): boolean => level >= cls.subclassLevel;

// ---------- Named choices written only in a feature's text ----------

export interface OrderOption {
  name: string;
  hint: string;
  /** Extra cantrips from the class list (Magician, Thaumaturge). */
  extraCantrips?: number;
}
export interface OrderChoice {
  card: string;
  name: string;
  options: OrderOption[];
}

/** Level 1 "role" choices of the 2024 Druid and Cleric (their text, not separate cards). */
export const ORDER_CHOICES: OrderChoice[] = [
  {
    card: 'feature-druid-primal-order',
    name: 'Primal Order',
    options: [
      { name: 'Magician', hint: 'One extra Druid cantrip and a bonus to Arcana and Nature checks.', extraCantrips: 1 },
      { name: 'Warden', hint: 'Martial weapons and Medium armor.' },
    ],
  },
  {
    card: 'feature-cleric-divine-order',
    name: 'Divine Order',
    options: [
      { name: 'Protector', hint: 'Martial weapons and Heavy armor.' },
      { name: 'Thaumaturge', hint: 'One extra Cleric cantrip and a bonus to Arcana and Religion checks.', extraCantrips: 1 },
    ],
  },
];

// ---------- Spellcasting ----------

export interface Casting {
  ability: string;
  kind: CasterKind;
  /** #66: the spell list the spells come from (the class's own, or Wizard for an Eldritch Knight). */
  list: ClassId;
  cantrips: number;
  prepared: number;
  /** Highest spell level the character can prepare (0 = cantrips only). */
  maxSpellLevel: number;
  /** "2 level 1 slots, …" style data for the review screen. */
  slots: { level: number; count: number }[];
}

/** #66: the value of a "class level → value from that level on" map at a level, or undefined below its first key. */
export function fromLevel<T>(map: Record<string, T>, level: number): T | undefined {
  let value: T | undefined;
  for (const [lvl, v] of Object.entries(map).sort((a, b) => +a[0] - +b[0])) if (+lvl <= level) value = v;
  return value;
}

/**
 * #66: a subclass's own spellcasting (Eldritch Knight) at a class level, as a Casting, or undefined
 * when the subclass has none or the level is below its table. Generic, so Arcane Trickster only
 * needs its own table in the data.
 */
export function subclassCasting(rules: RulesFile, classId: ClassId, level: number, subclassId?: string): Casting | undefined {
  const sub = subclassId ? findSubclass(rules, subclassId) : undefined;
  const sc = sub?.classId === classId ? sub.spellcasting : undefined;
  if (!sc) return undefined;
  const counts = fromLevel(sc.spellSlots, level);
  if (!counts) return undefined;
  const slots = counts.map((count, i) => ({ level: i + 1, count })).filter((x) => x.count > 0);
  return {
    ability: sc.ability,
    kind: sc.kind,
    list: sc.list,
    cantrips: fromLevel(sc.cantrips, level) ?? 0,
    prepared: fromLevel(sc.prepared, level) ?? 0,
    maxSpellLevel: Math.max(0, ...slots.map((x) => x.level)),
    slots,
  };
}

/**
 * Spell counts for a class level, or undefined for non-casters. #66: a class without Spellcasting
 * casts through its subclass when that has a table (pass `subclassId`).
 */
export function casting(rules: RulesFile, classId: ClassId, level: number, choices?: CharacterChoices, subclassId?: string): Casting | undefined {
  const cls = findClass(rules, classId);
  if (!cls.spellcasting) return needsSubclass(cls, level) ? subclassCasting(rules, classId, level, subclassId) : undefined;
  const row = classLevel(rules, classId, level);
  let slots: { level: number; count: number }[] = [];
  if (row.pactSlots) slots = [{ level: row.pactSlots.level, count: row.pactSlots.count }];
  else if (row.spellSlots) slots = row.spellSlots.map((count, i) => ({ level: i + 1, count })).filter((s) => s.count > 0);
  const gained = featuresUpTo(rules, classId, level);
  const extra = ORDER_CHOICES.filter((o) => gained.includes(o.card)).reduce(
    (n, o) => n + (o.options.find((opt) => opt.name === choices?.classOrders[o.card])?.extraCantrips ?? 0),
    0,
  );
  return {
    ability: cls.spellcasting.ability,
    kind: cls.spellcasting.kind,
    list: cls.id,
    cantrips: (row.cantripsKnown ?? 0) + extra,
    prepared: row.preparedSpells ?? 0,
    maxSpellLevel: Math.max(0, ...slots.map((s) => s.level)),
    slots,
  };
}

/** #66: casting() for a draft, with its subclass (only once the draft is at its subclass level). */
export const draftCasting = (data: RulesData, draft: Draft): Casting | undefined =>
  draft.classId ? casting(data.rules, draft.classId, draft.level, draft.choices, subclassFor(data, draft)) : undefined;

export interface SpellOptions {
  cantrips: Card[];
  /** Level 1+ spells, sorted by level then name. */
  spells: Card[];
}

const byLevelThenName = (a: Card, b: Card) => a.level - b.level || a.name.localeCompare(b.name);

/** Spells on a class's list that a character can pick: level ≤ maxLevel, 2014 visibility rule. */
export function spellOptions(spells: Card[], list: ClassId, maxLevel: number, show2014: boolean): SpellOptions {
  const ok = spells.filter((s) => s.classes.includes(list) && s.level <= maxLevel && isVisible(s, show2014));
  return {
    cantrips: ok.filter((s) => s.level === 0).sort(byLevelThenName),
    spells: ok.filter((s) => s.level > 0).sort(byLevelThenName),
  };
}

// ---------- Options picked from cards (Fighting Style, Invocations, Metamagic, Epic Boon) ----------

export interface OptionGroup {
  /** The feature that grants the choice, e.g. "feature-warlock-eldritch-invocations". */
  feature: string;
  name: string;
  count: number;
  options: Card[];
}

const METAMAGIC_COUNT = { 2: 2, 10: 4, 17: 6 };

function optionCount(feature: string, rowResources: Record<string, number | string> | undefined, level: number, card?: Card): number {
  if (card?.optionCount) return fromLevel(card.optionCount, level) ?? 0; // #66: Battle Master maneuvers
  if (feature.endsWith('-eldritch-invocations')) return Number(rowResources?.invocations ?? 0);
  if (feature === 'feature-sorcerer-metamagic') return usesMax({ max: { byLevel: METAMAGIC_COUNT }, recharge: 'long-rest' }, { level }) ?? 0;
  return 1; // Fighting Style, Additional Fighting Style, Epic Boon
}

/**
 * "Level 5+ Warlock, Pact of the Blade Invocation" → why it can't be picked yet, or undefined.
 * #61: with `ctx`, feat prerequisites (class features, armor training) are checked too.
 */
export function unmetPrerequisite(option: Card, level: number, chosen: Card[], ctx?: PrereqContext): string | undefined {
  if (!option.prerequisite) return undefined;
  for (const part of option.prerequisite.split(/,\s*/)) {
    const lvl = /^Level (\d+)\+/.exec(part);
    if (lvl && level < Number(lvl[1])) return `Needs level ${lvl[1]}`;
    const inv = /^(.+) Invocation$/.exec(part);
    if (inv && !chosen.some((c) => c.name.toLowerCase() === inv[1].toLowerCase())) return `Needs ${inv[1]}`;
  }
  return ctx ? prerequisiteProblem(option, ctx) : undefined;
}

/** Card-based choices the class (and subclass) features up to this level ask for. */
export function optionGroups(data: RulesData, draft: Draft, show2014: boolean): OptionGroup[] {
  if (!draft.classId) return [];
  const features = featuresUpTo(data.rules, draft.classId, draft.level, subclassFor(data, draft));
  const row = classLevel(data.rules, draft.classId, draft.level);
  const groups: OptionGroup[] = [];
  for (const feature of features) {
    if (feature.endsWith('-ability-score-improvement')) continue; // one pick per ASI level: see below
    const options = [...data.cards.values()]
      .filter((c) => c.optionOf?.includes(feature) && isVisible(c, show2014))
      .sort((a, b) => (a.source === b.source ? a.name.localeCompare(b.name) : a.source === 'SRD 5.2' ? -1 : 1));
    if (!options.length) continue;
    const count = optionCount(feature, row.resources, draft.level, data.cards.get(feature));
    if (count > 0) groups.push({ feature, name: data.cards.get(feature)?.name ?? feature, count, options });
  }
  groups.push(...asiGroups(data, draft.classId, draft.level, show2014));
  return groups;
}

// ---------- Ability Score Improvement (#10) ----------

/** Key of the pick at one ASI level in choices.classOptions: "<asi card>@<class level>". */
export const asiKey = (feature: string, level: number) => `${feature}@${level}`;

/**
 * 2024 rules: at each Ability Score Improvement level (4/8/12/16, Fighter also 6 and 14, Rogue 10)
 * you take "the Ability Score Improvement feat or another feat of your choice for which you
 * qualify": the General feats (Ability Score Improvement, Grappler: "Level 4+") plus the
 * Origin feats (no prerequisite), and #61 the Fighting Style feats for a class with that
 * feature; the picker hides the ones whose prerequisite isn't met. One group per level, so the repeatable ASI feat can be
 * picked again. Ability scores themselves aren't tracked: the feat card is added.
 */
export function asiGroups(data: RulesData, classId: ClassId, level: number, show2014: boolean): OptionGroup[] {
  const out: OptionGroup[] = [];
  const cls = findClass(data.rules, classId);
  // #61: "another feat for which you qualify" includes Fighting Style feats once the class has the feature.
  const fightingStyle = featuresUpTo(data.rules, classId, level).some((id) => id.endsWith('-fighting-style'));
  for (const row of cls.levels.slice(0, level)) {
    const feature = row.features.find((f) => f.endsWith('-ability-score-improvement'));
    if (!feature) continue;
    const feats = [...data.cards.values()].filter(
      (c) =>
        c.category === 'feat' &&
        isVisible(c, show2014) &&
        (c.optionOf?.includes(feature) || c.tags.includes('general') || c.tags.includes('origin') || (fightingStyle && c.tags.includes('fighting-style'))),
    );
    const first = (c: Card) => (c.id === ASI_FEAT ? 0 : c.tags.includes('origin') ? 2 : c.tags.includes('fighting-style') ? 3 : 1);
    feats.sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name));
    out.push({ feature: asiKey(feature, row.level), name: `Ability Score Improvement (level ${row.level})`, count: 1, options: feats });
  }
  return out;
}

export const ASI_FEAT = 'feat-ability-score-improvement';

export function orderChoices(data: RulesData, draft: Draft): OrderChoice[] {
  if (!draft.classId) return [];
  const features = featuresUpTo(data.rules, draft.classId, draft.level);
  return ORDER_CHOICES.filter((o) => features.includes(o.card));
}

// ---------- Weapon Mastery (#70) ----------
//
// SRD 5.2.1 (the classes' Weapon Mastery feature text): Barbarian 2/3/4 kinds at levels 1/4/10 and
// Fighter 3/4/5/6 at 1/4/10/16 come from the class table's Weapon Mastery column; Paladin,
// Ranger and Rogue have two kinds at every level ("two kinds of weapons of your choice").
// Barbarian: Simple or Martial Melee weapons only. Rogue: weapons it is proficient with
// (Simple, and Martial with Finesse or Light). Fighter, Paladin, Ranger: any Simple or Martial.
// Fighter's Tactical Master (level 9) can swap a weapon's property for Push, Sap or Slow on an
// attack, so those three cards are added from then on.

/** Paladin, Ranger and Rogue: two kinds of weapons (no table column). */
export const DEFAULT_MASTERY_COUNT = 2;
const TACTICAL_MASTER = 'feature-fighter-tactical-master';
export const TACTICAL_MASTER_PROPERTIES = ['push', 'sap', 'slow'];

/** The class's Weapon Mastery feature card id, when it has one at this level. */
export function masteryFeature(rules: RulesFile, classId: ClassId, level: number): string | undefined {
  return featuresUpTo(rules, classId, level).find((id) => id.endsWith('-weapon-mastery'));
}

/** How many kinds of weapons the character masters at this class level (0 = no Weapon Mastery). */
export function masteryCount(rules: RulesFile, classId: ClassId, level: number): number {
  if (!rules.weapons?.length || !masteryFeature(rules, classId, level)) return 0;
  const column = classLevel(rules, classId, level).resources?.weaponMastery;
  return typeof column === 'number' ? column : DEFAULT_MASTERY_COUNT;
}

/** "Finesse" matches "Finesse" and "Versatile (1d10)" matches "Versatile". */
export const hasWeaponProperty = (w: WeaponInfo, name: string): boolean =>
  w.properties.some((p) => p === name || p.startsWith(`${name} (`));

/** The weapons this class may pick for Weapon Mastery, in table (alphabetical) order. */
export function masteryWeapons(rules: RulesFile, classId: ClassId): WeaponInfo[] {
  const all = rules.weapons ?? [];
  if (classId === 'barbarian') return all.filter((w) => w.kind === 'melee');
  if (classId === 'rogue') return all.filter((w) => w.category === 'simple' || hasWeaponProperty(w, 'Finesse') || hasWeaponProperty(w, 'Light'));
  return all;
}

/** The draft's mastered weapons that are still allowed for its class (no repeats). */
export function pickedWeapons(rules: RulesFile, draft: Pick<Draft, 'classId' | 'level' | 'choices'>): WeaponInfo[] {
  if (!draft.classId || masteryCount(rules, draft.classId, draft.level) === 0) return [];
  const allowed = masteryWeapons(rules, draft.classId);
  return [...new Set(draft.choices.weaponMasteries ?? [])].map((id) => allowed.find((w) => w.id === id)).filter((w) => !!w);
}

/**
 * The mastery property cards the character has: one per property its weapons give (two
 * weapons with the same property give one card), plus Push, Sap and Slow with Tactical Master.
 */
export function masteryCardIds(data: RulesData, draft: Pick<Draft, 'classId' | 'level' | 'choices'>): string[] {
  if (!draft.classId) return [];
  const ids = new Set(pickedWeapons(data.rules, draft).map((w) => masteryCardId(w.mastery)));
  // #61 Weapon Master: one more kind of weapon, picked as the feat's choice.
  for (const w of weaponMasterWeapons(data, draft)) ids.add(masteryCardId(w.mastery));
  if (featuresUpTo(data.rules, draft.classId, draft.level).includes(TACTICAL_MASTER) && masteryCount(data.rules, draft.classId, draft.level) > 0)
    for (const p of TACTICAL_MASTER_PROPERTIES) ids.add(masteryCardId(p));
  return [...ids].filter((id) => data.cards.has(id));
}

/** #61: weapons picked with the Weapon Master feat (taken at an ASI level). */
export function weaponMasterWeapons(data: RulesData, draft: Pick<Draft, 'choices'>): WeaponInfo[] {
  const out: WeaponInfo[] = [];
  for (const [slot, picks] of Object.entries(draft.choices.classOptions))
    if (picks.includes(WEAPON_MASTER))
      for (const id of draft.choices.featChoices?.[featKey(WEAPON_MASTER, slot)]?.weapon ?? []) {
        const w = data.rules.weapons?.find((x) => x.id === id);
        if (w) out.push(w);
      }
  return out;
}
const WEAPON_MASTER = 'feat-weapon-master';

// ---------- Feats (#61) ----------

/**
 * Every feat the character has and where it came from: the background's feat, a species
 * trait's Origin feat (Human Versatile), and feats picked in class choice groups (Fighting
 * Style, Epic Boon, Ability Score Improvement levels).
 */
export function featSlots(data: RulesData, draft: Draft): FeatSlot[] {
  const out: FeatSlot[] = [];
  const add = (id: string, slot: string, step: FeatSlot['step']) => {
    const feat = data.cards.get(id);
    if (feat?.category === 'feat') out.push({ key: featKey(id, slot), slot, feat, step });
  };
  const bg = findBackground(data.rules, draft.backgroundId);
  if (bg) add(bg.feat.card, BACKGROUND_SLOT, 'background');
  const species = findSpecies(data.rules, draft.speciesId);
  for (const [trait, feat] of Object.entries(draft.choices.speciesFeats)) if (species?.traits.includes(trait)) add(feat, trait, 'species');
  const live = new Set(optionGroups(data, draft, true).map((g) => g.feature));
  for (const [group, picked] of Object.entries(draft.choices.classOptions)) if (live.has(group)) for (const id of picked) add(id, group, 'choices');
  return out;
}

/** What the character has that feat prerequisites ask for. Feats in `exceptSlot` don't count (a feat can't qualify itself). */
export function prereqContext(data: RulesData, draft: Draft, exceptSlot?: string): PrereqContext {
  const armor = new Set<ArmorKind>();
  let spellcasting = false;
  let fightingStyle = false;
  if (draft.classId) {
    const cls = findClass(data.rules, draft.classId);
    for (const a of armorFromText(cls.armorTraining)) armor.add(a);
    const features = featuresUpTo(data.rules, draft.classId, draft.level, subclassFor(data, draft));
    spellcasting = !!cls.spellcasting || features.some((id) => id.endsWith('-spellcasting') || id.endsWith('-pact-magic'));
    fightingStyle = features.some((id) => id.endsWith('-fighting-style'));
    // Divine Order: Protector and Primal Order: Warden give armor training.
    if (features.includes('feature-cleric-divine-order') && draft.choices.classOrders['feature-cleric-divine-order'] === 'Protector') armor.add('heavy');
    if (features.includes('feature-druid-primal-order') && draft.choices.classOrders['feature-druid-primal-order'] === 'Warden') armor.add('medium');
  }
  for (const s of featSlots(data, draft)) if (s.slot !== exceptSlot) for (const a of ARMOR_FEATS[s.feat.id] ?? []) armor.add(a);
  return { level: draft.level, spellcasting, fightingStyle, armor };
}

/**
 * Why this feat can't be taken in this slot, or undefined: a prerequisite the character
 * doesn't meet, or a feat it already has elsewhere (only some feats are repeatable).
 */
export function featUnmet(data: RulesData, draft: Draft, feat: Card, slot: string, picked: Card[] = []): string | undefined {
  const why = unmetPrerequisite(feat, draft.level, picked, prereqContext(data, draft, slot));
  if (why) return why;
  if (feat.category === 'feat' && !REPEATABLE_FEATS.has(feat.id) && featSlots(data, draft).some((s) => s.feat.id === feat.id && s.slot !== slot))
    return 'You already have this feat';
  return undefined;
}

/** #61: the spell groups the draft's feats give (Fey-Touched: Misty Step + the picked spell). */
export function featSpells(data: RulesData, draft: Draft): ExtraSpells[] {
  return draft.classId ? featSpellGroups(featSlots(data, draft), draft.choices.featChoices, draft.classId, data.cards) : [];
}

/** What the feat choice lists depend on. */
export function choiceEnv(data: RulesData, draft: Pick<Draft, 'classId'>, show2014: boolean): ChoiceEnv {
  return {
    spells: data.spells,
    weapons: data.rules.weapons ?? [],
    savingThrows: draft.classId ? findClass(data.rules, draft.classId).savingThrows : [],
    show2014,
  };
}

/** Problems with the feat choices asked on one step (plain English). */
export function featStepProblems(data: RulesData, draft: Draft, step: FeatSlot['step'], show2014: boolean, only: (slot: string) => boolean): string[] {
  const env = choiceEnv(data, draft, show2014);
  return featSlots(data, draft)
    .filter((s) => s.step === step && only(s.slot))
    .flatMap((s) => featChoiceProblems(s.feat, draft.choices.featChoices?.[s.key], env));
}

// ---------- Origin feats and extra spells ----------

export const MAGIC_INITIATE = 'feat-magic-initiate';
export const MAGIC_INITIATE_LISTS: ClassId[] = ['cleric', 'druid', 'wizard'];
const VERSATILE = 'species-human-versatile';

/** Species traits that let you pick an Origin feat (Human → Versatile). */
export function speciesFeatChoices(data: RulesData, speciesId?: string): { trait: string; options: Card[] }[] {
  const species = findSpecies(data.rules, speciesId);
  if (!species?.traits.includes(VERSATILE)) return [];
  const options = [...data.cards.values()].filter((c) => c.category === 'feat' && c.tags.includes('origin'));
  return [{ trait: VERSATILE, options: options.sort((a, b) => a.name.localeCompare(b.name)) }];
}

export interface ExtraSpellSource {
  /** Key in draft.spells.extra[].source: the feat card, plus "@<trait>" when a species gave it. */
  source: string;
  label: string;
  /** Fixed list (background note), or undefined when the player picks Cleric/Druid/Wizard. */
  list?: ClassId;
  cantrips: number;
  spells: number;
  spellLevel: number;
}

/** Magic Initiate from the background (list fixed by the background) or from Human Versatile. */
export function extraSpellSources(data: RulesData, draft: Draft): ExtraSpellSource[] {
  const out: ExtraSpellSource[] = [];
  const bg = findBackground(data.rules, draft.backgroundId);
  if (bg?.feat.card === MAGIC_INITIATE) {
    const list = bg.feat.note?.toLowerCase() as ClassId | undefined;
    out.push({ source: MAGIC_INITIATE, label: `Magic Initiate (${bg.feat.note ?? 'from your background'})`, list, cantrips: 2, spells: 1, spellLevel: 1 });
  }
  for (const [trait, feat] of Object.entries(draft.choices.speciesFeats)) {
    if (feat === MAGIC_INITIATE && speciesFeatChoices(data, draft.speciesId).some((c) => c.trait === trait))
      out.push({ source: `${MAGIC_INITIATE}@${trait}`, label: 'Magic Initiate (from Versatile)', cantrips: 2, spells: 1, spellLevel: 1 });
  }
  // #10: Magic Initiate taken at an Ability Score Improvement level.
  if (draft.classId)
    for (const g of asiGroups(data, draft.classId, draft.level, true))
      if (draft.choices.classOptions[g.feature]?.includes(MAGIC_INITIATE))
        out.push({ source: `${MAGIC_INITIATE}@${g.feature}`, label: `Magic Initiate (from ${g.name})`, cantrips: 2, spells: 1, spellLevel: 1 });
  return out;
}

/**
 * The subclass's always-prepared spells up to the draft's level (Circle of the Moon Spells), as
 * one extra spell group. Not picked by the player: buildRecord adds it, so a Level Up refreshes it.
 * Its source is the subclass feature card that grants them.
 */
export function alwaysPreparedSpells(data: RulesData, draft: Draft): ExtraSpells[] {
  const sub = findSubclass(data.rules, subclassFor(data, draft));
  if (!sub?.alwaysPrepared) return [];
  const ids = Object.entries(sub.alwaysPrepared)
    .filter(([level]) => Number(level) <= draft.level)
    .flatMap(([, list]) => list)
    .filter((id) => data.cards.has(id));
  if (ids.length === 0) return [];
  const features = Object.values(sub.features).flat();
  // #68: no "… Spells" feature (Abjurer's Spell Breaker at 10): the first feature of the first level with spells.
  const firstLevel = Math.min(...Object.keys(sub.alwaysPrepared).map(Number));
  const source = features.find((id) => id.endsWith('-spells')) ?? sub.features[String(firstLevel)]?.[0] ?? features[0];
  const isCantrip = (id: string) => data.cards.get(id)?.level === 0;
  return [{ source, list: sub.classId, cantrips: ids.filter(isCantrip), spells: ids.filter((id) => !isCantrip(id)) }];
}

/**
 * #69: the spells the class always has prepared up to the draft's level (the Psion's Mage Hand
 * from Subtle Telekinesis), as one extra spell group whose source is the granting feature.
 * Like alwaysPreparedSpells, buildRecord adds it, so a Level Up refreshes it.
 */
export function classSpells(data: RulesData, draft: Pick<Draft, 'classId' | 'level'>): ExtraSpells[] {
  if (!draft.classId) return [];
  const cls = findClass(data.rules, draft.classId);
  if (!cls.alwaysPrepared || !cls.alwaysPreparedFrom) return [];
  const ids = Object.entries(cls.alwaysPrepared)
    .filter(([level]) => Number(level) <= draft.level)
    .flatMap(([, list]) => list)
    .filter((id) => data.cards.has(id));
  if (ids.length === 0) return [];
  const isCantrip = (id: string) => data.cards.get(id)?.level === 0;
  return [{ source: cls.alwaysPreparedFrom, list: cls.id, cantrips: ids.filter(isCantrip), spells: ids.filter((id) => !isCantrip(id)) }];
}

/** #64: spell list recorded for a species spell group, by the spellcasting ability picked for it. */
const LIST_BY_ABILITY: Record<string, ClassId> = { Intelligence: 'wizard', Wisdom: 'cleric', Charisma: 'sorcerer' };

/**
 * #64: the spells a species trait gives up to the draft's level (Githzerai Psionics: Mage Hand,
 * Shield at 3, Detect Thoughts at 5), as one extra spell group whose source is that trait card.
 * Like alwaysPreparedSpells, buildRecord adds it, so a Level Up refreshes it.
 */
export function speciesSpells(data: RulesData, draft: Pick<Draft, 'speciesId' | 'level' | 'choices'>): ExtraSpells[] {
  const species = findSpecies(data.rules, draft.speciesId);
  if (!species?.spells || !species.spellsFrom) return [];
  const ids = species.spells.filter((s) => s.level <= draft.level && data.cards.has(s.spell)).map((s) => s.spell);
  if (ids.length === 0) return [];
  const ability = draft.choices.species[species.spellsFrom];
  const isCantrip = (id: string) => data.cards.get(id)?.level === 0;
  return [{ source: species.spellsFrom, list: LIST_BY_ABILITY[ability] ?? 'wizard', cantrips: ids.filter(isCantrip), spells: ids.filter((id) => !isCantrip(id)) }];
}

export function extraFor(draft: Draft, source: string): ExtraSpells | undefined {
  return draft.spells.extra.find((e) => e.source === source);
}

// ---------- Assembling the cards ----------

function subclassFor(data: RulesData, draft: Draft): string | undefined {
  if (!draft.classId || !draft.subclassId) return undefined;
  const cls = findClass(data.rules, draft.classId);
  return needsSubclass(cls, draft.level) && findSubclass(data.rules, draft.subclassId)?.classId === draft.classId
    ? draft.subclassId
    : undefined;
}

/**
 * Every non-spell card id the character has, in the order gained: class and subclass features
 * up to the level, species traits, background, origin feat(s), then chosen options.
 */
export function assembleFeatures(data: RulesData, draft: Draft): string[] {
  const ids = new Set<string>();
  if (draft.classId) for (const id of featuresUpTo(data.rules, draft.classId, draft.level, subclassFor(data, draft))) ids.add(id);
  const species = findSpecies(data.rules, draft.speciesId);
  if (species) for (const t of species.traits) ids.add(t);
  for (const [trait, feat] of Object.entries(draft.choices.speciesFeats)) if (species?.traits.includes(trait)) ids.add(feat);
  const bg = findBackground(data.rules, draft.backgroundId);
  if (bg) {
    ids.add(bg.card);
    ids.add(bg.feat.card);
  }
  const live = new Set(optionGroups(data, draft, true).map((g) => g.feature));
  for (const [feature, picked] of Object.entries(draft.choices.classOptions)) if (live.has(feature)) for (const p of picked) ids.add(p);
  for (const id of masteryCardIds(data, draft)) ids.add(id);
  return [...ids].filter((id) => data.cards.has(id));
}

/** All spell card ids (class + extra), no repeats. */
export function allSpellIds(draft: Draft): string[] {
  return [...new Set([...draft.spells.cantrips, ...draft.spells.prepared, ...draft.spells.extra.flatMap((e) => [...e.cantrips, ...e.spells])])];
}

/** Class table numbers worth showing: "Focus Points 2", "Wild Shape 2", "Martial Arts 1d6". */
export function tableNumbers(rules: RulesFile, classId: ClassId, level: number): { label: string; value: string }[] {
  const cls = findClass(rules, classId);
  const row = classLevel(rules, classId, level);
  return cls.resources
    .filter((r) => row.resources?.[r.id] !== undefined)
    .map((r) => ({ label: r.label, value: String(row.resources![r.id]) }));
}

// ---------- Checks per step ----------

export type StepId = 'name' | 'pin' | 'species' | 'class' | 'subclass' | 'background' | 'choices' | 'weapons' | 'spells' | 'review';

/** What still needs doing on a step (plain English), empty when the step is complete. */
export function stepProblems(
  step: StepId,
  data: RulesData,
  draft: Draft,
  show2014: boolean,
  /** #10 Level Up: check only these choice groups (feature card ids / ASI keys). */
  only: (feature: string) => boolean = () => true,
): string[] {
  const p: string[] = [];
  const cls = draft.classId ? findClass(data.rules, draft.classId) : undefined;
  switch (step) {
    case 'species': {
      const s = findSpecies(data.rules, draft.speciesId);
      if (!s) return ['Pick a species.'];
      for (const c of s.choices) if (!c.options.includes(draft.choices.species[c.card])) p.push(`Pick your ${c.name}.`);
      for (const c of speciesFeatChoices(data, s.id))
        if (!c.options.some((o) => o.id === draft.choices.speciesFeats[c.trait])) p.push('Pick an Origin feat for Versatile.');
      p.push(...featStepProblems(data, draft, 'species', show2014, () => true));
      break;
    }
    case 'class':
      if (!cls) p.push('Pick a class.');
      if (!Number.isInteger(draft.level) || draft.level < 1 || draft.level > 20) p.push('Level must be 1 to 20.');
      break;
    case 'subclass':
      if (cls && needsSubclass(cls, draft.level) && !subclassFor(data, draft)) p.push(`Pick a ${cls.name} subclass.`);
      break;
    case 'background': {
      const bg = findBackground(data.rules, draft.backgroundId);
      if (!bg) return ['Pick a background.'];
      const boosts = draft.choices.abilityBoosts;
      const vals = Object.entries(boosts?.bonuses ?? {}).filter(([, v]) => v);
      const okAbilities = vals.every(([a]) => bg.abilityScores.includes(a as never));
      const sorted = vals.map(([, v]) => v).sort();
      const ok =
        boosts &&
        okAbilities &&
        (boosts.mode === 'one-one-one' ? sorted.join() === '1,1,1' : sorted.join() === '1,2');
      if (!ok) p.push(boosts?.mode === 'one-one-one' ? 'Give +1 to all three abilities.' : 'Pick one ability for +2 and a different one for +1.');
      p.push(...featStepProblems(data, draft, 'background', show2014, () => true));
      break;
    }
    case 'choices': {
      for (const o of orderChoices(data, draft).filter((x) => only(x.card)))
        if (!o.options.some((x) => x.name === draft.choices.classOrders[o.card])) p.push(`Pick your ${o.name}.`);
      for (const g of optionGroups(data, draft, show2014).filter((x) => only(x.feature))) {
        const picked = (draft.choices.classOptions[g.feature] ?? []).map((id) => data.cards.get(id)).filter((c) => !!c);
        if (picked.length !== g.count) p.push(`${g.name}: pick ${g.count} (${picked.length} picked).`);
        for (const c of picked) {
          const why = c.category === 'feat' ? featUnmet(data, draft, c, g.feature, picked) : unmetPrerequisite(c, draft.level, picked);
          if (why) p.push(`${c.name}: ${why}.`);
        }
      }
      p.push(...featStepProblems(data, draft, 'choices', show2014, only));
      break;
    }
    case 'weapons': {
      const count = cls ? masteryCount(data.rules, cls.id, draft.level) : 0;
      if (!cls || count === 0) break;
      const picks = [...new Set(draft.choices.weaponMasteries ?? [])];
      const allowed = new Set(masteryWeapons(data.rules, cls.id).map((w) => w.id));
      if (picks.some((id) => !allowed.has(id))) p.push(`Some picked weapons can’t be mastered by a ${cls.name}. Remove them.`);
      if (picks.length !== count) p.push(countText(count - picks.length, 'weapon'));
      break;
    }
    case 'spells': {
      const cast = draftCasting(data, draft);
      if (cast) {
        const opts = spellOptions(data.spells, cast.list, cast.maxSpellLevel, show2014);
        const okC = draft.spells.cantrips.filter((id) => opts.cantrips.some((s) => s.id === id)).length;
        const okS = draft.spells.prepared.filter((id) => opts.spells.some((s) => s.id === id)).length;
        if (okC !== draft.spells.cantrips.length || okS !== draft.spells.prepared.length)
          p.push('Some picked spells are not on your list any more. Remove them.');
        if (draft.spells.cantrips.length !== cast.cantrips) p.push(countText(cast.cantrips - draft.spells.cantrips.length, 'cantrip'));
        if (draft.spells.prepared.length !== cast.prepared) p.push(countText(cast.prepared - draft.spells.prepared.length, 'spell'));
      }
      for (const src of extraSpellSources(data, draft)) {
        const e = extraFor(draft, src.source);
        const list = src.list ?? e?.list;
        if (!list) {
          p.push(`${src.label}: pick a spell list.`);
          continue;
        }
        const opts = spellOptions(data.spells, list, src.spellLevel, show2014);
        const c = (e?.cantrips ?? []).filter((id) => opts.cantrips.some((s) => s.id === id)).length;
        const s = (e?.spells ?? []).filter((id) => opts.spells.some((x) => x.id === id && x.level === src.spellLevel)).length;
        if (c !== src.cantrips) p.push(`${src.label}: ${countText(src.cantrips - c, 'cantrip')}`);
        if (s !== src.spells) p.push(`${src.label}: ${countText(src.spells - s, 'level 1 spell')}`);
      }
      break;
    }
    case 'name':
    case 'pin': // checked in the wizard (the PIN is never part of the draft)
    case 'review':
      break;
  }
  return p;
}

function countText(diff: number, what: string): string {
  const n = Math.abs(diff);
  const word = n === 1 ? what : `${what}s`;
  return diff > 0 ? `Pick ${n} more ${word}.` : `Remove ${n} ${word}.`;
}

/** The steps that apply to this draft, in order. */
export function stepsFor(data: RulesData | undefined, draft: Draft, show2014: boolean): StepId[] {
  // #7: "Lock with a PIN" right after the name.
  const steps: StepId[] = ['name', 'pin'];
  steps.push('species', 'class');
  const cls = data && draft.classId ? findClass(data.rules, draft.classId) : undefined;
  if (cls && needsSubclass(cls, draft.level)) steps.push('subclass');
  steps.push('background');
  if (data && (orderChoices(data, draft).length || optionGroups(data, draft, show2014).length)) steps.push('choices');
  if (data && cls && masteryCount(data.rules, cls.id, draft.level) > 0) steps.push('weapons');
  if (data && (draftCasting(data, draft) || extraSpellSources(data, draft).length)) steps.push('spells');
  steps.push('review');
  return steps;
}

// ---------- The saved record ----------

/** Turn a finished draft into a record to save. Drops leftovers from earlier picks. */
export function buildRecord(
  data: RulesData,
  draft: Draft,
  opts: { id: string; now: Date },
): CharacterRecord {
  const cls = findClass(data.rules, draft.classId!);
  const cast = draftCasting(data, draft);
  const live = new Set(optionGroups(data, draft, true).map((g) => g.feature));
  const orders = new Set(orderChoices(data, draft).map((o) => o.card));
  const species = findSpecies(data.rules, draft.speciesId)!;
  const extraSources = new Map(extraSpellSources(data, draft).map((s) => [s.source, s]));
  const features = assembleFeatures(data, draft);
  const weaponMasteries = pickedWeapons(data.rules, draft).map((w) => w.id);
  const slots = featSlots(data, draft);
  const featChoices = Object.fromEntries(
    slots.filter((s) => s.feat.choices && draft.choices.featChoices?.[s.key]).map((s) => [s.key, structuredClone(draft.choices.featChoices![s.key])]),
  );
  const at = opts.now.toISOString();
  return {
    schemaVersion: CHARACTER_SCHEMA_VERSION,
    id: opts.id,
    name: cleanName(draft.name),
    nameKey: normalizeName(draft.name),
    createdAt: at,
    updatedAt: at,
    rulesVersion: data.rules.schemaVersion,
    classId: cls.id,
    subclassId: subclassFor(data, draft) ?? null,
    speciesId: species.id,
    backgroundId: draft.backgroundId!,
    level: draft.level,
    choices: {
      species: Object.fromEntries(species.choices.map((c) => [c.card, draft.choices.species[c.card]]).filter(([, v]) => v)),
      abilityBoosts: draft.choices.abilityBoosts,
      classOrders: Object.fromEntries(Object.entries(draft.choices.classOrders).filter(([k]) => orders.has(k))),
      classOptions: Object.fromEntries(Object.entries(draft.choices.classOptions).filter(([k]) => live.has(k))),
      speciesFeats: Object.fromEntries(Object.entries(draft.choices.speciesFeats).filter(([k]) => species.traits.includes(k))),
      ...(weaponMasteries.length > 0 && { weaponMasteries }),
      ...(Object.keys(featChoices).length > 0 && { featChoices }),
    },
    spells: {
      cantrips: cast ? [...draft.spells.cantrips] : [],
      prepared: cast ? [...draft.spells.prepared] : [],
      extra: [
        ...draft.spells.extra
          .filter((e) => extraSources.has(e.source))
          .map((e) => ({ ...e, list: extraSources.get(e.source)!.list ?? e.list })),
        ...classSpells(data, draft),
        ...alwaysPreparedSpells(data, draft),
        ...featSpellGroups(slots, draft.choices.featChoices, cls.id, data.cards),
        ...speciesSpells(data, draft),
      ],
    },
    features,
    pin: null,
    resources: {},
    levelHistory: [{ level: draft.level, at, gained: features }],
    inventory: [],
    customCards: [],
  };
}
