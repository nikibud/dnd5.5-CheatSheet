// Beast stat blocks for the Library's Beasts section (#71): browse-only reference cards for
// Wild Shape and familiars. Not rules cards: beasts have no action type, uses or classes, so they
// live in their own file (public/data/beasts.json) with their own shape, and character pages
// never see them. Human-readable documentation: docs/card-schema.md#beast-stat-blocks.
//
// This file must stay plain "erasable" TypeScript (no enums/namespaces) because the Node
// scripts in scripts/ import it directly with Node's built-in type stripping.
import type { Ability } from './cardSchema.ts';
import { SOURCES } from './cardSchema.ts';

export const SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'] as const;
export type Size = (typeof SIZES)[number];

/** Movement modes in the order a stat block lists them. Values are feet. */
export const SPEED_MODES = ['walk', 'burrow', 'climb', 'fly', 'swim'] as const;
export type SpeedMode = (typeof SPEED_MODES)[number];

export const SENSE_KINDS = ['blindsight', 'darkvision', 'tremorsense', 'truesight'] as const;
export type SenseKind = (typeof SENSE_KINDS)[number];

/**
 * Where a stat block came from: the card sources plus "MM 2025" for beasts that are only in the
 * 2025 Monster Manual (our own summaries in data/extra/beasts.json). Kept separate from the card
 * SOURCES so card files never gain a value they don't use.
 */
export const BEAST_SOURCES = [...SOURCES, 'MM 2025'] as const;
export type BeastSource = (typeof BEAST_SOURCES)[number];

/** Challenge ratings a beast can have: 0, 1/8, 1/4, 1/2, then whole numbers. */
export const FRACTION_CRS = [0, 0.125, 0.25, 0.5] as const;

/** One trait, action, bonus action or reaction from the stat block. */
export interface StatEntry {
  /** e.g. "Bite", "Web (Recharge 5–6)", "Ink Cloud (1/Day)". */
  name: string;
  /** Rules text: SRD 5.2 wording for SRD beasts, our own summary for the others. */
  text: string;
}

export interface Beast {
  /** Stable, unique, kebab-case: "beast-<name>". */
  id: string;
  name: string;
  size: Size;
  /** "Beast", or "Swarm of Tiny Beasts". */
  creatureType: string;
  /** Challenge rating as a number: 0.125 = 1/8, 0.25 = 1/4, 0.5 = 1/2. */
  cr: number;
  ac: number;
  hp: number;
  /** e.g. "3d10 + 6". */
  hitDice: string;
  /** Feet per movement mode; "walk" is always present (it can be 5 for swimmers). */
  speed: Partial<Record<SpeedMode, number>> & { walk: number };
  /** Ability scores (not modifiers). */
  abilities: Record<Ability, number>;
  /** Special senses in feet, plus Passive Perception. */
  senses: Partial<Record<SenseKind, number>> & { passivePerception: number };
  /** e.g. ["Perception +5", "Stealth +4"]. */
  skills?: string[];
  /** e.g. ["Dex +2"]. */
  savingThrows?: string[];
  resistances?: string[];
  immunities?: string[];
  conditionImmunities?: string[];
  traits: StatEntry[];
  actions: StatEntry[];
  bonusActions?: StatEntry[];
  reactions?: StatEntry[];
  source: BeastSource;
  /** Free-form labels; "extra" marks hand-written beasts from data/extra/beasts.json. */
  tags: string[];
}

/** public/data/beasts.json */
export interface BeastFile {
  schemaVersion: number;
  attribution: string[];
  beasts: Beast[];
}

/** "1/8", "1/4", "1/2", "0", "2". */
export function crLabel(cr: number): string {
  if (cr === 0.125) return '1/8';
  if (cr === 0.25) return '1/4';
  if (cr === 0.5) return '1/2';
  return String(cr);
}
