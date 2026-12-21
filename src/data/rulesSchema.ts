// The rules catalogue (public/data/rules.json): classes with their level tables, subclasses,
// species and backgrounds. Cards (class-features.json, species.json, …) hold the text; this file
// says which cards a character gets and the numbers that change by level (spell slots, Rages,
// Focus Points…). Used by character creation (#6), use tracking (#9) and Level Up (#10).
// Documented in docs/card-schema.md → "Rules catalogue". Plain erasable TypeScript (see cardSchema.ts).

import type { Ability, ClassId, Recharge, Source } from './cardSchema.ts';

/**
 * How a class casts spells: full caster table, half caster table, or Warlock Pact Magic.
 * #66: "third" is a subclass's own one-third caster table (Eldritch Knight, Arcane Trickster).
 */
export const CASTER_KINDS = ['full', 'half', 'pact', 'third'] as const;
export type CasterKind = (typeof CASTER_KINDS)[number];

/** One column of a class table that is not spell slots, e.g. Rages or Martial Arts die. */
export interface ResourceColumn {
  /** Key in ClassLevel.resources, camelCase, e.g. "focusPoints". */
  id: string;
  /** Column heading as printed, e.g. "Focus Points". */
  label: string;
  /** Card whose `uses` this column sets, when it is a spendable pool. */
  card?: string;
}

/** One row of a class table. */
export interface ClassLevel {
  /** Class level, 1–20. */
  level: number;
  proficiencyBonus: number;
  /** Ids of the class feature cards gained at this level (features gained again, like ASI, repeat). */
  features: string[];
  /** True when the class's subclass grants a feature at this level (see SubclassInfo.features). */
  subclassFeature?: boolean;
  cantripsKnown?: number;
  preparedSpells?: number;
  /** Spell slots by slot level: index 0 = level 1 slots … index 8 = level 9. Full and half casters. */
  spellSlots?: number[];
  /** Warlock Pact Magic: number of slots and their level. Refilled by a Short Rest. */
  pactSlots?: { count: number; level: number };
  /** Other table columns, keyed by ResourceColumn.id: numbers or dice like "1d8". */
  resources?: Record<string, number | string>;
}

export interface ClassInfo {
  id: ClassId;
  name: string;
  source: Source;
  hitDie: number;
  /** As printed, e.g. "Strength or Dexterity". */
  primaryAbility: string;
  savingThrows: Ability[];
  skillChoices: { choose: number; from: string[] };
  armorTraining: string;
  weaponProficiencies: string;
  toolProficiencies?: string;
  startingEquipment: string;
  spellcasting?: { ability: Ability; kind: CasterKind };
  /** Class level at which a subclass is chosen (3 for every 2024 class). */
  subclassLevel: number;
  subclasses: string[];
  resources: ResourceColumn[];
  /**
   * #69: class level → spell card ids the class always has prepared from that level (they don't
   * count against cantrips or prepared spells), e.g. the Psion's Mage Hand from Subtle
   * Telekinesis. Added as an extra spell group whose source is `alwaysPreparedFrom` (see
   * classSpells in src/character/rules.ts).
   */
  alwaysPrepared?: Record<string, string[]>;
  /** #69: the class feature card that grants `alwaysPrepared`. */
  alwaysPreparedFrom?: string;
  /** Exactly 20 rows, levels 1–20 in order. */
  levels: ClassLevel[];
}

export interface SubclassInfo {
  /** e.g. "circle-of-the-land". */
  id: string;
  classId: ClassId;
  name: string;
  /** The SRD's one-line tagline, e.g. "Celebrate Connection to the Natural World". */
  tagline: string;
  description: string;
  source: Source;
  /** Class level → ids of the subclass feature cards gained at that level. */
  features: Record<string, string[]>;
  /**
   * Class level → spell card ids the subclass always has prepared from that level (they don't
   * count against prepared spells), e.g. Circle of the Moon Spells. Added to the character
   * automatically as an extra spell group (see alwaysPreparedSpells in src/character/rules.ts).
   */
  alwaysPrepared?: Record<string, string[]>;
  /**
   * #66: a subclass that casts spells when its class doesn't (Eldritch Knight, Arcane Trickster):
   * the subclass's own table. Every map is "class level → value from that level on".
   */
  spellcasting?: SubclassSpellcasting;
}

export interface SubclassSpellcasting {
  ability: Ability;
  /** Spell list the spells come from, e.g. "wizard". */
  list: ClassId;
  kind: 'third';
  cantrips: Record<string, number>;
  prepared: Record<string, number>;
  /** Slots by slot level (index 0 = level 1), e.g. { "3": [2], "7": [4, 2] }. */
  spellSlots: Record<string, number[]>;
}

/** A choice made when picking a species, e.g. Elven Lineage → Drow / High Elf / Wood Elf. */
export interface SpeciesChoice {
  /** The trait card that describes the choice. */
  card: string;
  name: string;
  options: string[];
  /**
   * #64: a detail of the species (Tabaxi size, Githzerai spellcasting ability), not a lineage:
   * the character header keeps showing the species name instead of this option.
   */
  detail?: boolean;
}

/**
 * #64: a spell a species trait gives (Githzerai Psionics), added to the character automatically
 * as an extra spell group from that character level on (see speciesSpells in src/character/rules.ts).
 */
export interface SpeciesSpell {
  /** Spell card id. */
  spell: string;
  /** Character level the spell is gained at. */
  level: number;
  /** One free cast that comes back on this rest (a counter on the spell card); slots work too. */
  freeCast?: Recharge;
}

export interface SpeciesInfo {
  id: string;
  name: string;
  source: Source;
  tags: string[];
  creatureType: string;
  size: string;
  /** Walking speed in feet. */
  speed: number;
  /** Trait card ids, in book order. */
  traits: string[];
  choices: SpeciesChoice[];
  replacedBy?: string;
  /** Hide in pickers and the Library unless the user turns on "show 2014". */
  hiddenByDefault?: boolean;
  /** Extra guidance, e.g. how to use a 2014 species with the 2024 rules. */
  notes?: string;
  /** #64: spells from a trait; `spellsFrom` is the trait card that grants them. */
  spells?: SpeciesSpell[];
  spellsFrom?: string;
}

export interface BackgroundInfo {
  id: string;
  name: string;
  source: Source;
  /** The background card. */
  card: string;
  /** The three abilities this background can raise. */
  abilityScores: Ability[];
  /** Origin feat card id, plus the note in brackets, e.g. Magic Initiate (Cleric). */
  feat: { card: string; note?: string };
  skills: string[];
  tool: string;
  equipment: string;
}

/** #70: the eight 2024 weapon mastery properties, lowercase ids. */
export const MASTERY_PROPERTIES = ['cleave', 'graze', 'nick', 'push', 'sap', 'slow', 'topple', 'vex'] as const;
export type MasteryProperty = (typeof MASTERY_PROPERTIES)[number];

/** Card id of a mastery property card (public/data/weapon-mastery.json), e.g. "weapon-mastery-graze". */
export const masteryCardId = (property: string): string => `weapon-mastery-${property}`;

/** #70: one row of the SRD 5.2 weapons table. */
export interface WeaponInfo {
  /** e.g. "greatsword", "hand-crossbow". Stored in a character's choices.weaponMasteries. */
  id: string;
  name: string;
  category: 'simple' | 'martial';
  kind: 'melee' | 'ranged';
  /** e.g. "2d6"; "1" for the Blowgun. */
  damage: string;
  /** e.g. "Slashing". */
  damageType: string;
  /** As printed, with details in brackets, e.g. ["Thrown (Range 20/60)", "Versatile (1d8)"]. */
  properties: string[];
  mastery: MasteryProperty;
}

export interface RulesFile {
  schemaVersion: number;
  attribution: string[];
  classes: ClassInfo[];
  subclasses: SubclassInfo[];
  species: SpeciesInfo[];
  backgrounds: BackgroundInfo[];
  /** #70: the weapons table. Optional so rules files and test fixtures from before #70 still load. */
  weapons?: WeaponInfo[];
}
