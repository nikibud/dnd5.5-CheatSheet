// Small helpers over the rules catalogue and card `uses`, for character creation (#6),
// use tracking with Short/Long Rests (#9) and Level Up (#10). Pure functions, no I/O.

import type { Ability, ClassId, Uses } from './cardSchema.ts';
import type { ClassInfo, ClassLevel, RulesFile } from './rulesSchema.ts';

/** Proficiency Bonus at a character level (+2 at 1–4 … +6 at 17–20). */
export const proficiencyBonus = (level: number): number => 2 + Math.floor((Math.max(1, level) - 1) / 4);

export interface CharacterStats {
  /** Class level for class/subclass cards; character level for species, background and feat cards. */
  level: number;
  /** Defaults to the value for `level`. */
  proficiencyBonus?: number;
  /** Ability modifiers, needed for uses like "Charisma modifier (minimum 1)". */
  abilityModifiers?: Partial<Record<Ability, number>>;
}

/**
 * How many uses a card has for this character, or undefined when it can't be worked out
 * (below the first level of a class table, or a missing ability modifier).
 */
export function usesMax(uses: Uses, stats: CharacterStats): number | undefined {
  const base = baseMax(uses, stats);
  if (base === undefined || !uses.plusAbilityModifier) return base;
  // #68: e.g. Arcane Ward = 2 × Wizard level + Intelligence modifier.
  const mod = stats.abilityModifiers?.[uses.plusAbilityModifier];
  return mod === undefined ? undefined : base + mod;
}

function baseMax(uses: Uses, stats: CharacterStats): number | undefined {
  const { max } = uses;
  if (typeof max === 'number') return max;
  if (max === 'proficiency-bonus') return stats.proficiencyBonus ?? proficiencyBonus(stats.level);
  if ('byLevel' in max) {
    let value: number | undefined;
    for (const [lvl, n] of Object.entries(max.byLevel).sort((a, b) => +a[0] - +b[0]))
      if (+lvl <= stats.level) value = n;
    return value;
  }
  const mod = stats.abilityModifiers?.[max.abilityModifier];
  return mod === undefined ? undefined : Math.max(max.min ?? 1, mod);
}

/** How many spent uses a Short Rest gives back (a Long Rest always gives back all of them). */
export function shortRestRegain(uses: Uses, stats: CharacterStats): number {
  const max = usesMax(uses, stats) ?? 0;
  if (uses.recharge === 'short-rest') return max;
  if (uses.shortRestFromLevel !== undefined && stats.level >= uses.shortRestFromLevel) return max;
  return Math.min(uses.regainOnShortRest ?? 0, max);
}

export function findClass(rules: RulesFile, classId: ClassId): ClassInfo {
  const info = rules.classes.find((c) => c.id === classId);
  if (!info) throw new Error(`Unknown class "${classId}"`);
  return info;
}

/** The class table row for a class level (1–20): slots, cantrips, prepared spells, resources. */
export function classLevel(rules: RulesFile, classId: ClassId, level: number): ClassLevel {
  if (!Number.isInteger(level) || level < 1 || level > 20) throw new Error(`Level must be 1–20, got ${level}`);
  return findClass(rules, classId).levels[level - 1];
}

/**
 * Card ids gained at exactly this class level: class features, plus subclass features when a
 * subclass is chosen. Feeds the Level Up screen.
 */
export function featuresAt(rules: RulesFile, classId: ClassId, level: number, subclassId?: string): string[] {
  const row = classLevel(rules, classId, level);
  const ids = [...row.features];
  if (subclassId) {
    const sub = rules.subclasses.find((s) => s.id === subclassId && s.classId === classId);
    if (!sub) throw new Error(`Unknown ${classId} subclass "${subclassId}"`);
    ids.push(...(sub.features[String(level)] ?? []));
  }
  return ids;
}

/** Every card id a character of this class level has (no repeats), in the order gained. */
export function featuresUpTo(rules: RulesFile, classId: ClassId, level: number, subclassId?: string): string[] {
  const ids = new Set<string>();
  for (let l = 1; l <= level; l++) for (const id of featuresAt(rules, classId, l, subclassId)) ids.add(id);
  return [...ids];
}
