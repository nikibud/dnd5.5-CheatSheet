// The saved character record (IndexedDB, store "characters"). Documented in
// docs/character-schema.md — keep both in sync. Version 1 already reserves the fields later
// issues need: PIN (#7), resource counters (#9), level history (#10), inventory (#11),
// custom cards (#12) and export (#13), so they can be filled in without a migration.

import type { Ability, Card, ClassId } from '../data/cardSchema.ts';
import type { Health } from './hp.ts';
import { currentCardId, currentCardIds, withCurrentKeys } from '../data/idMigrations.ts';

export const CHARACTER_SCHEMA_VERSION = 1;

/** +2/+1 to two of the background's abilities, or +1 to all three (2024 rules). */
export interface AbilityBoosts {
  mode: 'two-one' | 'one-one-one';
  /** Ability → bonus (1 or 2). Only the background's three abilities appear. */
  bonuses: Partial<Record<Ability, number>>;
}

/** A group of spells that comes from somewhere other than the class (e.g. Magic Initiate). */
export interface ExtraSpells {
  /** Card that grants them, e.g. "feat-magic-initiate". */
  source: string;
  /** Spell list used, e.g. "cleric". */
  list: ClassId;
  cantrips: string[];
  spells: string[];
}

export interface CharacterChoices {
  /** Species choice card id → option name, e.g. { "species-elf-elven-lineage": "Wood Elf" }. */
  species: Record<string, string>;
  abilityBoosts?: AbilityBoosts;
  /** Class feature card id → named option, e.g. { "feature-druid-primal-order": "Magician" }. */
  classOrders: Record<string, string>;
  /** Feature card id → chosen option card ids (Fighting Style feat, Invocations, Metamagic, Epic Boon). */
  classOptions: Record<string, string[]>;
  /** Origin feat chosen through a species trait (Human → Versatile): trait card id → feat card id. */
  speciesFeats: Record<string, string>;
  /**
   * #70: Weapon Mastery: the kinds of weapons whose mastery property the character can use, as
   * weapon ids from rules.json `weapons` (e.g. ["greatsword", "handaxe"]). Optional, no
   * schemaVersion bump: absent for classes without Weapon Mastery and for records saved before #70.
   */
  weaponMasteries?: string[];
  /**
   * #61: what each feat with `choices` asks for, keyed by where the feat was taken
   * ("<feat id>@<slot>", see featKey in feats.ts) → choice id → picked values, e.g.
   * { "feat-resilient@feature-fighter-ability-score-improvement@4": { "ability": ["wis"] } }.
   * Optional, no schemaVersion bump: absent when no feat asks for anything.
   */
  featChoices?: Record<string, Record<string, string[]>>;
}

export interface CharacterSpells {
  /** Class cantrips (spell card ids, level 0). */
  cantrips: string[];
  /** Prepared level 1+ class spells. */
  prepared: string[];
  extra: ExtraSpells[];
}

/** #7: PBKDF2 over the 4-digit PIN with a per-character salt (see pin.ts). */
export interface PinHash {
  algorithm: string;
  salt: string;
  iterations: number;
  hash: string;
}

/** #11 */
export interface InventoryItem {
  id: string;
  name: string;
  quantity: number;
  notes: string;
  equipped: boolean;
}

/** #10: one entry per level reached, newest last. */
export interface LevelHistoryEntry {
  level: number;
  /** ISO date-time. */
  at: string;
  /** Card ids gained at this level. */
  gained: string[];
  /** #10: level before a Level Up (absent on the entry written when the character was created). */
  from?: number;
  /** #10: the leveled fields as they were before this Level Up, so "Undo last level up" can put them back. */
  undo?: LevelSnapshot;
}

/** #10: the fields a Level Up changes. */
export interface LevelSnapshot {
  level: number;
  subclassId: string | null;
  rulesVersion: number;
  choices: CharacterChoices;
  spells: CharacterSpells;
  features: string[];
}

export interface CharacterRecord {
  schemaVersion: typeof CHARACTER_SCHEMA_VERSION;
  /** Random UUID; also used in the URL (#/character/<id>). */
  id: string;
  name: string;
  /** normalizeName(name): unique per phone (IndexedDB unique index). */
  nameKey: string;
  createdAt: string;
  updatedAt: string;
  /** Rules data version the features were assembled from (card/rules schemaVersion). */
  rulesVersion: number;

  classId: ClassId;
  subclassId: string | null;
  speciesId: string;
  backgroundId: string;
  /** Character level = class level (single class only). */
  level: number;

  choices: CharacterChoices;
  spells: CharacterSpells;
  /**
   * Every non-spell card the character has (class, subclass, species, background, feats,
   * options), in the order gained. A snapshot: a rules-data update never changes a saved
   * character silently; Level Up (#10) rebuilds it.
   */
  features: string[];

  /** #7: null only for characters saved before PINs existed (asked to set one on open). */
  pin: PinHash | null;
  /**
   * #9: spent uses, keyed by card id (or "slots:<level>", "pact-slots"). `max` only on pools
   * sized by an ability modifier (the record has no ability scores; the player sets it). For a
   * pool with uses.plusAbilityModifier (#68, Arcane Ward) `max` is just that modifier.
   */
  resources: Record<string, { spent: number; max?: number }>;
  levelHistory: LevelHistoryEntry[];
  inventory: InventoryItem[];
  /** #12: player-made cards (source "Custom"). */
  customCards: Card[];
  /**
   * #30: HP, temporary HP, death saves, conditions and Exhaustion (see hp.ts). Optional, no
   * schemaVersion bump: records saved before #30 have none and read as "max HP not set yet".
   */
  health?: Health;
  /**
   * #33: the party this character has joined (one at a time). Optional, no schemaVersion bump:
   * absent when not in a party. Kept on this phone only; an import drops it (the copy is on
   * another device, which isn't at that table).
   */
  party?: PartyLink;
}

/** #33: link from a local character to its party (parties/{partyId}/members/{character id}). */
export interface PartyLink {
  partyId: string;
  /** Party name when last seen, so "Removed from …" can be shown even offline. */
  name: string;
  /** ISO date-time of the join. */
  joinedAt: string;
  /**
   * #34: the live numbers as the server last confirmed them (src/party/sync.ts). On opening,
   * whatever differs from this on the phone was changed with no signal and is written again.
   * Absent for links saved before #34.
   */
  synced?: import('../party/model.ts').MemberNumbers;
}

/** Trim, collapse spaces, ignore case and accents' encoding: "  Elara  Moon" ≡ "elara moon". */
export function normalizeName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
}

/** Tidy a name for display: trimmed, single spaces. */
export function cleanName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ');
}

export const MAX_NAME_LENGTH = 40;

/** Problem with a name typed by the player, or undefined when it is fine. */
export function nameProblem(name: string): string | undefined {
  const clean = cleanName(name);
  if (!clean) return 'Type a name for your character.';
  if (clean.length > MAX_NAME_LENGTH) return `Keep the name to ${MAX_NAME_LENGTH} letters or fewer.`;
  return undefined;
}

/** Bring an older stored record up to the current version. */
export function migrate(record: unknown): CharacterRecord {
  const r = record as Partial<CharacterRecord> & { schemaVersion?: number };
  if (r.schemaVersion === CHARACTER_SCHEMA_VERSION) return withCurrentCardIds(r as CharacterRecord);
  // Future versions add `case` steps here; a newer record than this app knows is kept as is
  // so an old app never damages it.
  throw new Error(`Character "${r.name ?? '?'}" was saved by a newer version of the app (format ${r.schemaVersion}).`);
}

// The helpers below leave a missing or malformed part as it is: migrate() also sees import
// files before they are checked, and the checker should be the one to report those.
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const ids = <T>(v: T): T => (Array.isArray(v) ? (currentCardIds(v) as T) : v);
const keys = <T>(v: T): T => (isRec(v) ? (withCurrentKeys(v) as T) : v);

function currentChoices(c: CharacterChoices): CharacterChoices {
  if (!isRec(c)) return c;
  const options = keys(c.classOptions);
  const feats = keys(c.speciesFeats);
  return {
    ...c,
    species: keys(c.species),
    classOrders: keys(c.classOrders),
    classOptions: isRec(options) ? Object.fromEntries(Object.entries(options).map(([k, v]) => [k, ids(v)])) : options,
    speciesFeats: isRec(feats)
      ? Object.fromEntries(Object.entries(feats).map(([k, v]) => [k, typeof v === 'string' ? currentCardId(v) : v]))
      : feats,
  };
}

function currentSpells(s: CharacterSpells): CharacterSpells {
  if (!isRec(s)) return s;
  return {
    ...s,
    cantrips: ids(s.cantrips),
    prepared: ids(s.prepared),
    extra: Array.isArray(s.extra)
      ? s.extra.map((e) =>
          isRec(e)
            ? { ...e, source: typeof e.source === 'string' ? currentCardId(e.source) : e.source, cantrips: ids(e.cantrips), spells: ids(e.spells) }
            : e,
        )
      : s.extra,
  };
}

/**
 * #60: card ids of removed 2014 cards → the 2024 card that replaced them (REPLACED_CARD_IDS),
 * everywhere a record holds card ids. Runs on every load, so nothing needs to be written back;
 * the next save stores the new ids. Not a schemaVersion bump: the shape is unchanged.
 */
export function withCurrentCardIds(r: CharacterRecord): CharacterRecord {
  return {
    ...r,
    features: ids(r.features),
    choices: currentChoices(r.choices),
    spells: currentSpells(r.spells),
    resources: keys(r.resources),
    levelHistory: Array.isArray(r.levelHistory)
      ? r.levelHistory.map((h) =>
          isRec(h)
            ? {
                ...h,
                gained: ids(h.gained),
                ...(isRec(h.undo)
                  ? { undo: { ...h.undo, choices: currentChoices(h.undo.choices), spells: currentSpells(h.undo.spells), features: ids(h.undo.features) } }
                  : {}),
              }
            : h,
        )
      : r.levelHistory,
  };
}
