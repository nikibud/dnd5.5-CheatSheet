// Plain-English labels for card fields, shared by the Card component and (later) lists/filters.
import type { Ability, ActionCost, Card, CardType, Uses, UsesMax } from '../data/cardSchema.ts';
import { usesMax, type CharacterStats } from '../data/rules.ts';

export const TYPE_LABELS: Record<CardType, string> = {
  spell: 'Spell',
  action: 'Action',
  'bonus-action': 'Bonus Action',
  reaction: 'Reaction',
  passive: 'Passive',
};

export const COST_LABELS: Record<ActionCost, string> = {
  action: 'Action',
  'bonus-action': 'Bonus Action',
  reaction: 'Reaction',
  longer: 'Takes longer than an action',
  none: 'Always on',
};

const ABILITY_NAMES: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
}

/** "Level 3 Evocation", "Evocation cantrip", plus " (ritual)". */
export function spellLine(card: Card): string | undefined {
  if (!card.spell) return undefined;
  const school = card.spell.school[0].toUpperCase() + card.spell.school.slice(1);
  const base = card.level === 0 ? `${school} cantrip` : `Level ${card.level} ${school}`;
  return card.spell.ritual ? `${base} (ritual)` : base;
}

/**
 * #68: a table that grows by the same amount every level (Lay On Hands, Healing Light, Arcane
 * Ward) reads better as a formula: "5 × level", "1 + level", "2 × level".
 */
function linearText(steps: (readonly [number, number])[], extra = ''): string | undefined {
  if (steps.length < 4) return undefined;
  const per = steps[1][1] - steps[0][1];
  if (per < 1 || steps.some(([lvl, n], i) => lvl !== steps[0][0] + i || n !== steps[0][1] + per * i)) return undefined;
  const plus = steps[0][1] - per * steps[0][0];
  const from = steps[0][0] > 1 ? ` (from ${ordinal(steps[0][0])} level)` : '';
  return `${per === 1 ? 'level' : `${per} × level`}${plus > 0 ? ` + ${plus}` : plus < 0 ? ` − ${-plus}` : ''}${extra}${from}`;
}

function maxText(max: UsesMax, extra = ''): string {
  if (typeof max === 'number') return (max === 1 ? 'Once' : `${max} times`) + extra;
  if (max === 'proficiency-bonus') return 'Proficiency Bonus times' + extra;
  if ('byLevel' in max) {
    const steps = Object.entries(max.byLevel)
      .map(([lvl, n]) => [Number(lvl), n] as const)
      .sort((a, b) => a[0] - b[0]);
    const linear = linearText(steps, extra);
    if (linear) return linear;
    return steps.map(([lvl, n]) => `${n} at ${ordinal(lvl)} level`).join(', ') + extra;
  }
  return `${ABILITY_NAMES[max.abilityModifier]} modifier times (min ${max.min ?? 1})${extra}`;
}

/** e.g. "2 times per Short Rest", "2 at 2nd level, 3 at 6th level per Long Rest; regain 1 on a Short Rest". */
export function usesText(uses: Uses): string {
  const per = uses.recharge === 'short-rest' ? 'per Short or Long Rest' : 'per Long Rest';
  const extra = uses.regainOnShortRest ? `; regain ${uses.regainOnShortRest} on a Short Rest` : '';
  const plus = uses.plusAbilityModifier ? ` + ${ABILITY_NAMES[uses.plusAbilityModifier]} modifier` : '';
  const max = maxText(uses.max, plus);
  return typeof uses.max === 'object' && 'byLevel' in uses.max
    ? `${max} (${per})${extra}`
    : `${max} ${per}${extra}`;
}

/**
 * Uses for one character (#8): "5 times per Short or Long Rest" instead of the whole level table.
 * Falls back to the general text when the number can't be worked out (e.g. it needs an ability
 * modifier, which characters don't store yet).
 */
export function usesTextFor(uses: Uses, stats: CharacterStats): string {
  const n = usesMax(uses, stats);
  const shortRest = uses.recharge === 'short-rest' || (uses.shortRestFromLevel !== undefined && stats.level >= uses.shortRestFromLevel);
  // #65: an ability-modifier pool (Warding Flare, Bardic Inspiration) still says when it comes back at this level.
  if (n === undefined) return usesText(shortRest ? { ...uses, recharge: 'short-rest' } : uses);
  const per = shortRest ? 'per Short or Long Rest' : 'per Long Rest';
  const extra = !shortRest && uses.regainOnShortRest ? `; regain ${Math.min(uses.regainOnShortRest, n)} on a Short Rest` : '';
  return `${n === 1 ? 'Once' : `${n} times`} ${per}${extra}`;
}

/** What using the card costs, in the card's own words when it has them (spells). */
export function costText(card: Card): string {
  return card.castingTime ?? COST_LABELS[card.actionCost];
}

export type SourceBadge = '2014' | '2022' | 'Playtest' | 'Custom';

/**
 * Short source badge, or undefined for the 2024 rules (SRD 5.2 and PHB 2024 need no tag).
 * #60: "2022" for Monsters of the Multiverse, "Playtest" for Unearthed Arcana. Takes a card,
 * species or anything else with a source and tags.
 */
export function sourceBadge(item: { source: Card['source']; tags?: readonly string[] }): SourceBadge | undefined {
  if (item.source === 'SRD 5.1 (2014)' || item.tags?.includes('2014')) return '2014';
  if (item.source === 'MotM 2022') return '2022';
  if (item.source === 'UA 2025') return 'Playtest';
  if (item.source === 'Custom') return 'Custom';
  return undefined;
}

/** The words on a source badge: "2014 rules", "2022", "Playtest", "Custom". */
export const BADGE_LABELS: Record<SourceBadge, string> = {
  '2014': '2014 rules',
  '2022': '2022',
  Playtest: 'Playtest',
  Custom: 'Custom',
};

/** What a badge means, for its tooltip and screen readers. */
export const BADGE_TITLES: Record<SourceBadge, string> = {
  '2014': 'Older 2014 rules: the 2024 rules have no version of this',
  '2022': 'From Monsters of the Multiverse (2022)',
  Playtest: 'Unearthed Arcana playtest: not final rules',
  Custom: 'Made by a player',
};

/** Tag text for a picker row (ChoiceList), or undefined when the item needs none. */
export function sourceTag(item: { source: Card['source']; tags?: readonly string[] }): string | undefined {
  const badge = sourceBadge(item);
  return badge && badge !== 'Custom' ? BADGE_LABELS[badge] : undefined;
}
