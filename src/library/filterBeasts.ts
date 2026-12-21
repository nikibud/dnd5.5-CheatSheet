// Search and filters for the Library's Beasts section (#71), including the 2024 Wild Shape
// limits. Pure, so the rules can be tested without rendering.
import type { Beast } from '../data/beastSchema.ts';
import { crLabel } from '../data/beastSchema.ts';
import { normalize } from './filterCards.ts';

export interface BeastFilters {
  query: string;
  /** '' = any CR; otherwise exactly this CR. */
  cr: number | '';
  /** '' = no Wild Shape filter; otherwise the Druid level (2–20). */
  druidLevel: number | '';
  /** Circle of the Moon (Circle Forms), only counts from Druid level 3. */
  moon: boolean;
}

export const NO_BEAST_FILTERS: BeastFilters = { query: '', cr: '', druidLevel: '', moon: false };

export function hasActiveBeastFilters(f: BeastFilters): boolean {
  return f.query.trim() !== '' || f.cr !== '' || f.druidLevel !== '';
}

export interface WildShapeLimit {
  maxCr: number;
  /** Forms with a Fly Speed are allowed. */
  fly: boolean;
}

/**
 * 2024 Wild Shape (Player's Handbook / SRD 5.2): Beast forms up to CR 1/4 with no Fly Speed at
 * Druid 2, CR 1/2 at 4, CR 1 with flying at 8. Circle of the Moon (Circle Forms, level 3): the
 * max CR is the Druid level ÷ 3, rounded down (minimum 1), and the Fly Speed rule is unchanged.
 * undefined below Druid level 2 (no Wild Shape yet).
 */
export function wildShapeLimit(level: number, moon: boolean): WildShapeLimit | undefined {
  if (level < 2) return undefined;
  const base = level >= 8 ? 1 : level >= 4 ? 0.5 : 0.25;
  const maxCr = moon && level >= 3 ? Math.max(base, Math.floor(level / 3), 1) : base;
  return { maxCr, fly: level >= 8 };
}

export function canWildShape(beast: Beast, level: number, moon: boolean): boolean {
  const limit = wildShapeLimit(level, moon);
  if (!limit) return false;
  if (beast.cr > limit.maxCr) return false;
  return limit.fly || !beast.speed.fly;
}

/**
 * Temporary Hit Points gained on entering Wild Shape (2024): the Druid level; Circle of the Moon
 * (Circle Forms, level 3+) gets three times the Druid level instead.
 */
export function wildShapeTempHp(level: number, moon: boolean): number {
  return moon && level >= 3 ? 3 * level : level;
}

/** "Druid 5, Circle of the Moon: CR 1 or lower, no Fly Speed." */
export function wildShapeRuleText(level: number, moon: boolean): string {
  const limit = wildShapeLimit(level, moon);
  if (!limit) return 'Druids get Wild Shape at level 2.';
  const who = `Druid ${level}${moon && level >= 3 ? ', Circle of the Moon' : ''}`;
  return `${who}: CR ${crLabel(limit.maxCr)} or lower, ${limit.fly ? 'flying allowed' : 'no Fly Speed'}.`;
}

interface IndexedBeast {
  beast: Beast;
  key: string;
}

export function indexBeasts(beasts: Beast[]): IndexedBeast[] {
  return beasts
    .map((beast) => ({ beast, key: normalize(beast.name) }))
    .sort((a, b) => a.key.localeCompare(b.key) || a.beast.id.localeCompare(b.beast.id));
}

/** Matching beasts, alphabetical; names that start with the search come first. */
export function filterBeasts(index: IndexedBeast[], f: BeastFilters): Beast[] {
  const q = normalize(f.query);
  const starts: Beast[] = [];
  const contains: Beast[] = [];
  for (const { beast, key } of index) {
    if (f.cr !== '' && beast.cr !== f.cr) continue;
    if (f.druidLevel !== '' && !canWildShape(beast, f.druidLevel, f.moon)) continue;
    const at = q ? key.indexOf(q) : 0;
    if (at === 0) starts.push(beast);
    else if (at > 0) contains.push(beast);
  }
  return starts.concat(contains);
}

/** Every CR in the data, ascending, for the CR select. */
export function crOptions(beasts: Beast[]): number[] {
  return [...new Set(beasts.map((b) => b.cr))].sort((a, b) => a - b);
}
