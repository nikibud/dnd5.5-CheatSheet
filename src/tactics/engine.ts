// Which combat tips a character sees (#49). Pure functions over a tips file and the character's
// cards, so the Tactics tab, the tests and later issues (#52, #53) share one rule:
//
// A tip shows when its class is the character's class, it has no subclass or the character's
// subclass, the character's level is within minLevel–maxLevel, and the character has every card
// the tip names (features, cantrips, prepared spells, always-prepared extras, custom cards).
// A custom card counts as the rules card of the same name (a player who typed in their own copy).
// When no tip of a group shows, the group shows the fallback of its first tip that would show
// if the character had the cards (subclass tips first).

import type { Card, ClassId } from '../data/cardSchema.ts';
import { normalizeName } from '../character/schema.ts';
import { TIP_GROUPS, TIP_GROUP_LABELS, TOKEN, tipCards, type TacticsFile, type Tip, type TipGroup } from './tacticsSchema.ts';

export interface TacticsCharacter {
  classId: ClassId;
  subclassId: string | null;
  level: number;
}

/** The character's cards, findable by id and (for custom cards) by name. */
export interface OwnedCards {
  byId: Map<string, Card>;
  byName: Map<string, Card>;
}

export function ownedCards(cards: Card[]): OwnedCards {
  const byId = new Map<string, Card>();
  const byName = new Map<string, Card>();
  for (const c of cards) {
    byId.set(c.id, c);
    if (!byName.has(normalizeName(c.name))) byName.set(normalizeName(c.name), c);
  }
  return { byId, byName };
}

/** The character's card for a rules card id: the card itself, or a custom card of the same name. */
export function findOwned(owned: OwnedCards, id: string, catalogue: Map<string, Card>): Card | undefined {
  const hit = owned.byId.get(id);
  if (hit) return hit;
  const ref = catalogue.get(id);
  return ref ? owned.byName.get(normalizeName(ref.name)) : undefined;
}

export type TipPart = { kind: 'text'; text: string } | { kind: 'card'; card: Card; label: string };

export interface ShownTip {
  tip: Tip;
  /** The text split into plain runs and card links (the character's own cards). */
  parts: TipPart[];
}

export interface TacticsGroup {
  group: TipGroup;
  label: string;
  tips: ShownTip[];
  /** Set only when `tips` is empty. */
  fallback?: string;
  /** The fallback's summary phrase (the tappable row); set with `fallback`. */
  fallbackSummary?: string;
}

/** Class, subclass and level match (cards not checked). */
export function tipApplies(tip: Tip, who: TacticsCharacter): boolean {
  if (tip.subclass !== undefined && tip.subclass !== who.subclassId) return false;
  return who.level >= tip.minLevel && who.level <= (tip.maxLevel ?? 20);
}

/** The tip's text as parts, or undefined when the character lacks a card it needs. */
export function tipParts(tip: Tip, owned: OwnedCards, catalogue: Map<string, Card>): TipPart[] | undefined {
  for (const id of tipCards(tip)) if (!findOwned(owned, id, catalogue)) return undefined;
  const parts: TipPart[] = [];
  let at = 0;
  for (const m of tip.text.matchAll(TOKEN)) {
    if (m.index > at) parts.push({ kind: 'text', text: tip.text.slice(at, m.index) });
    const card = findOwned(owned, m[1], catalogue)!;
    parts.push({ kind: 'card', card, label: m[2] ?? card.name });
    at = m.index + m[0].length;
  }
  if (at < tip.text.length) parts.push({ kind: 'text', text: tip.text.slice(at) });
  return parts;
}

/** The four groups for a character, in order. Empty when the file is for another class. */
export function tacticsFor(file: TacticsFile | undefined, who: TacticsCharacter, owned: OwnedCards, catalogue: Map<string, Card>): TacticsGroup[] {
  if (!file || file.classId !== who.classId) return [];
  const applicable = file.tips.filter((t) => tipApplies(t, who));
  // Subclass tips first (the more specific advice), each kind in file order.
  const ordered = [...applicable.filter((t) => t.subclass), ...applicable.filter((t) => !t.subclass)];
  return TIP_GROUPS.map((group) => {
    const inGroup = ordered.filter((t) => t.group === group);
    const tips: ShownTip[] = [];
    for (const tip of inGroup) {
      const parts = tipParts(tip, owned, catalogue);
      if (parts) tips.push({ tip, parts });
    }
    const source = tips.length ? undefined : inGroup[0];
    return { group, label: TIP_GROUP_LABELS[group], tips, fallback: source?.fallback, fallbackSummary: source?.fallbackSummary };
  });
}
