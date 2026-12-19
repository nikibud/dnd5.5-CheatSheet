// Plain-English labels for card fields, shared by the Card component and (later) lists/filters.
import type { Ability, ActionCost, Card, CardType, Uses, UsesMax } from '../data/cardSchema.ts';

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

function maxText(max: UsesMax): string {
  if (typeof max === 'number') return max === 1 ? 'Once' : `${max} times`;
  if (max === 'proficiency-bonus') return 'Proficiency Bonus times';
  if ('byLevel' in max) {
    const steps = Object.entries(max.byLevel)
      .map(([lvl, n]) => [Number(lvl), n] as const)
      .sort((a, b) => a[0] - b[0]);
    return steps.map(([lvl, n]) => `${n} at ${ordinal(lvl)} level`).join(', ');
  }
  return `${ABILITY_NAMES[max.abilityModifier]} modifier times (min ${max.min ?? 1})`;
}

/** e.g. "2 times per Short Rest", "2 at 2nd level, 3 at 6th level per Long Rest; regain 1 on a Short Rest". */
export function usesText(uses: Uses): string {
  const per = uses.recharge === 'short-rest' ? 'per Short or Long Rest' : 'per Long Rest';
  const extra = uses.regainOnShortRest ? `; regain ${uses.regainOnShortRest} on a Short Rest` : '';
  const max = maxText(uses.max);
  return typeof uses.max === 'object' && 'byLevel' in uses.max
    ? `${max} (${per})${extra}`
    : `${max} ${per}${extra}`;
}

/** What using the card costs, in the card's own words when it has them (spells). */
export function costText(card: Card): string {
  return card.castingTime ?? COST_LABELS[card.actionCost];
}

/** Short source badge, or undefined for the default (SRD 5.2) source. */
export function sourceBadge(card: Card): '2014' | 'Custom' | undefined {
  if (card.source === 'SRD 5.1 (2014)' || card.tags.includes('2014')) return '2014';
  if (card.source === 'Custom') return 'Custom';
  return undefined;
}
