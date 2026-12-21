// The card schema shared by every rules card in the app: SRD spells (#2), class/subclass
// features, species traits, backgrounds and feats (#3) and player-made custom cards (#12).
// Human-readable documentation lives in docs/card-schema.md; keep both in sync.
//
// This file must stay plain "erasable" TypeScript (no enums/namespaces) because the Node
// scripts in scripts/ import it directly with Node's built-in type stripping.

export const SCHEMA_VERSION = 1;

/** Card type: decides the border colour/icon and, for non-spells, the character-page tab. */
export const CARD_TYPES = ['spell', 'action', 'bonus-action', 'reaction', 'passive'] as const;
export type CardType = (typeof CARD_TYPES)[number];

/** What it costs to use: the action-economy slot, or "longer" for minutes/hours, "none" for always-on. */
export const ACTION_COSTS = ['action', 'bonus-action', 'reaction', 'longer', 'none'] as const;
export type ActionCost = (typeof ACTION_COSTS)[number];

/**
 * Where a card's content came from (see docs/card-schema.md, "Sources"):
 * - "SRD 5.2": the free 2024 System Reference Document; no tag on the card.
 * - "SRD 5.1 (2014)": 2014 fallback, only when the 2024 rules have no version; dashed "2014 rules" tag.
 * - "PHB 2024": 2024 Player's Handbook rules that are not in the SRD; no tag.
 * - "MotM 2022": Mordenkainen Presents: Monsters of the Multiverse (2022); "2022" tag.
 * - "UA 2025": Unearthed Arcana playtest (2025, e.g. the Psion); "Playtest" tag.
 * - "Custom": made by the player (#12); "Custom" tag.
 * Every non-SRD source is written as our own short summaries in data/extra/, never the book's wording.
 */
export const SOURCES = ['SRD 5.2', 'SRD 5.1 (2014)', 'PHB 2024', 'MotM 2022', 'UA 2025', 'Custom'] as const;
export type Source = (typeof SOURCES)[number];

/** What a card describes. */
export const CATEGORIES = [
  'spell',
  'class-feature',
  'subclass-feature',
  'species-trait',
  'background',
  'feat',
  'item',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** When spent uses come back. */
export const RECHARGES = ['short-rest', 'long-rest'] as const;
export type Recharge = (typeof RECHARGES)[number];

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];

/**
 * The eight spellcasting classes of the 2024 SRD plus the four others, lowercase ids, then
 * #69 the Psion from the October 2025 playtest (source "UA 2025", data/extra/psion.json).
 */
export const CLASS_IDS = [
  'barbarian',
  'bard',
  'cleric',
  'druid',
  'fighter',
  'monk',
  'paladin',
  'ranger',
  'rogue',
  'sorcerer',
  'warlock',
  'wizard',
  'psion',
] as const;
export type ClassId = (typeof CLASS_IDS)[number];

export const SPELL_SCHOOLS = [
  'abjuration',
  'conjuration',
  'divination',
  'enchantment',
  'evocation',
  'illusion',
  'necromancy',
  'transmutation',
] as const;
export type SpellSchool = (typeof SPELL_SCHOOLS)[number];

export type SpellComponent = 'V' | 'S' | 'M';

/**
 * How many uses a limited feature has.
 * - a number: fixed (e.g. 1)
 * - "proficiency-bonus": equal to the character's Proficiency Bonus
 * - { byLevel }: from a class table; keys are the class level the value starts at,
 *   e.g. { "2": 2, "6": 3 } means 2 uses from level 2, 3 from level 6
 * - { abilityModifier }: equal to an ability modifier (minimum `min`, default 1)
 */
export type UsesMax =
  | number
  | 'proficiency-bonus'
  | { byLevel: Record<string, number> }
  | { abilityModifier: Ability; min?: number };

export interface Uses {
  max: UsesMax;
  /** A Long Rest always restores everything; this says when uses come back. */
  recharge: Recharge;
  /** Some long-rest features regain only some uses on a Short Rest (e.g. 2024 Wild Shape: 1). */
  regainOnShortRest?: number;
  /**
   * From this class level on, a Short Rest restores every use, as if recharge were "short-rest"
   * (e.g. Bardic Inspiration once the Bard has Font of Inspiration at level 5).
   */
  shortRestFromLevel?: number;
  /** What one use is called on the counter, e.g. "Focus Points", "Rages", "Hit Points". */
  label?: string;
  /**
   * #68: the maximum also adds this ability modifier (e.g. Arcane Ward: 2 × Wizard level + Int
   * modifier). Characters store no ability scores, so the player sets the modifier once.
   */
  plusAbilityModifier?: Ability;
}

/** A use of this card spends points from another card's pool (e.g. Flurry of Blows → Focus). */
export interface Spend {
  /** Id of the card whose `uses` pay for this one, e.g. "feature-monk-monks-focus". */
  card: string;
  /** How many uses/points one activation costs. */
  amount: number;
}

export interface SpellInfo {
  school: SpellSchool;
  ritual: boolean;
  components: SpellComponent[];
  /** Material component text, when components include "M". */
  material?: string;
}

/** Which choice gives a character this card. */
export interface GrantedBy {
  kind: 'class' | 'subclass' | 'species' | 'background' | 'feat';
  /** e.g. "druid", "druid-circle-of-the-land". */
  id: string;
  /** Class level at which it is gained (class/subclass only). */
  level?: number;
}

export interface Card {
  /** Stable, unique, kebab-case. Spells: "spell-<name>", SRD 5.1 cards end in "-2014". */
  id: string;
  category: Category;
  name: string;
  type: CardType;
  actionCost: ActionCost;
  /** Original casting time / activation text, e.g. "1 minute" or "Reaction, which you take when…". */
  castingTime?: string;
  range?: string;
  duration?: string;
  concentration: boolean;
  uses?: Uses;
  /** Class ids that have this on their list (spells) or that grant it (features). May be empty. */
  classes: ClassId[];
  /** Spells: spell level, 0 = cantrip. Features: class/character level gained (1–20). */
  level: number;
  /** One or two short plain-English sentences for new players (written for this app). */
  summary: string;
  /** Full rules text. Markdown subset: paragraphs, **bold**, _italic_, pipe tables. */
  fullText: string;
  source: Source;
  /** Free-form labels. Every "SRD 5.1 (2014)" card must carry "2014". */
  tags: string[];
  /** Required when category is "spell". */
  spell?: SpellInfo;
  /**
   * Id of the 2024 card that replaces this older one (lets the UI hide or label it). Since #60 a
   * 2014 card with a 2024 version is removed instead and its id listed in REPLACED_CARD_IDS
   * (src/data/idMigrations.ts), so no shipped card carries this any more.
   */
  replacedBy?: string;
  /**
   * Other names the card is known by, matched by search but not shown as its name: the PHB 2024
   * name of a spell the SRD renamed, e.g. Arcane Hand → ["Bigby's Hand"].
   */
  aliases?: string[];
  grantedBy?: GrantedBy[];
  /** Resource pools this card spends from when used (see Spend). */
  spends?: Spend[];
  /**
   * Set on option cards: the id of the feature that lets you pick this option, e.g. an Eldritch
   * Invocation → "feature-warlock-eldritch-invocations", a Fighting Style feat → the Fighting
   * Style features.
   */
  optionOf?: string[];
  /**
   * #66: on a feature whose options are picked (Battle Master's Combat Superiority → maneuvers):
   * how many, by class level ("class level → count from that level on"), e.g. { "3": 3, "7": 5 }.
   * Without it a feature's options are picked once (Fighting Style).
   */
  optionCount?: Record<string, number>;
  /** Prerequisite text for options and feats, e.g. "Level 5+ Warlock". */
  prerequisite?: string;
  /** #61, feats: what the feat asks the player to choose. */
  choices?: FeatChoice[];
  /** #61, feats: spell card ids the feat always gives (Fey-Touched → Misty Step). */
  grantsSpells?: string[];
}

/** #61: what a choice of a feat picks from. */
export const FEAT_CHOICE_KINDS = ['ability', 'skill', 'damage-type', 'spell', 'weapon'] as const;
export type FeatChoiceKind = (typeof FEAT_CHOICE_KINDS)[number];

/**
 * #61: a choice a feat asks for when it is taken (Resilient's ability, Elemental Adept's damage
 * type, Fey-Touched's spell). The picks are stored on the character (choices.featChoices) and
 * shown on the card.
 */
export interface FeatChoice {
  /** Key of the picks in choices.featChoices, unique within the card, e.g. "ability". */
  id: string;
  /** Question shown above the options, e.g. "Ability to increase". */
  label: string;
  kind: FeatChoiceKind;
  /** How many to pick (default 1); picks are always different. */
  count?: number;
  /**
   * Allowed values: ability ids ("str"…), skill names ("Arcana"), damage types ("Fire"). Absent:
   * every ability / skill / damage type / weapon. Not used for "spell".
   */
  options?: string[];
  /** "ability" only: leave out abilities whose saving throw the class is already proficient in (Resilient). */
  notProficientSave?: boolean;
  /** "spell" only: which spells may be picked (any class list). */
  spell?: { level: number; schools?: SpellSchool[] };
}

/** One JSON data file (e.g. public/data/spells.json). */
export interface CardFile {
  schemaVersion: number;
  /** Attribution/licence lines that must ship with the data. */
  attribution: string[];
  cards: Card[];
}
