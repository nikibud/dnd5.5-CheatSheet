// Which tab of the character page (#8) each card goes in, plus the small bits of tab state
// (deep link, last tab per character). Pure functions except the sessionStorage helpers.
//
// The rule, one tab per card:
// - spells → Spells, whatever their casting time (a Bonus Action spell such as Healing Word is
//   still looked up with the other spells, grouped by level under the slot counters);
// - every other card by its `type` (docs/card-schema.md: "For non-spells it also sets the
//   character-page tab"): action → Actions, bonus-action → Bonus Actions, reaction → Reactions,
//   passive → Features. `type` equals the action cost for all but one card: Fighter's Action
//   Surge (actionCost "none" — it costs nothing, it *gives* an action) is typed "action" so it
//   sits with the actions it is used for. Weapon mastery property cards (#70, Graze, Topple…)
//   are the same: they cost nothing and are typed "action" so they sit next to the attacks.

import type { Card } from '../data/cardSchema.ts';
import type { RulesData } from './rules.ts';
import type { CharacterRecord } from './schema.ts';

export const TAB_IDS = ['actions', 'bonus', 'reactions', 'spells', 'features', 'tactics', 'inventory'] as const;
export type TabId = (typeof TAB_IDS)[number];
/** Tabs that hold cards (Inventory holds items, #11; Tactics holds tips, #49). */
export type CardTabId = Exclude<TabId, 'inventory' | 'tactics'>;

export const TAB_LABELS: Record<TabId, string> = {
  actions: 'Actions',
  bonus: 'Bonus Actions',
  reactions: 'Reactions',
  spells: 'Spells',
  features: 'Features',
  tactics: 'Tactics',
  inventory: 'Inventory',
};

export function tabFor(card: Card): CardTabId {
  if (card.category === 'spell') return 'spells';
  switch (card.type) {
    case 'action':
      return 'actions';
    case 'bonus-action':
      return 'bonus';
    case 'reaction':
      return 'reactions';
    default:
      return 'features';
  }
}

/** The character's cards in the order gained (features, then spells), no repeats, ids it can't find dropped. */
export function characterCards(record: CharacterRecord, data: RulesData): Card[] {
  const custom = new Map(record.customCards.map((c) => [c.id, c]));
  const spellIds = [
    ...record.spells.cantrips,
    ...record.spells.prepared,
    ...record.spells.extra.flatMap((e) => [...e.cantrips, ...e.spells]),
  ];
  const seen = new Set<string>();
  const out: Card[] = [];
  for (const id of [...record.features, ...spellIds]) {
    if (seen.has(id)) continue;
    seen.add(id);
    const card = data.cards.get(id) ?? custom.get(id);
    if (card) out.push(card);
  }
  // #12: custom cards live only in `customCards` (no id in the lists above); add the rest.
  for (const c of record.customCards) if (!seen.has(c.id)) out.push(c);
  return out;
}

export type CardsByTab = Record<CardTabId, Card[]>;

export function cardsByTab(cards: Card[]): CardsByTab {
  const tabs: CardsByTab = { actions: [], bonus: [], reactions: [], spells: [], features: [] };
  for (const c of cards) tabs[tabFor(c)].push(c);
  return tabs;
}

export interface SpellGroup {
  level: number;
  /** "Cantrips", "Level 1". */
  label: string;
  spells: Card[];
}

/** Spells grouped by level (cantrips first), sorted by name inside each level. */
export function spellsByLevel(spells: Card[]): SpellGroup[] {
  const groups = new Map<number, Card[]>();
  for (const s of spells) groups.set(s.level, [...(groups.get(s.level) ?? []), s]);
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([level, list]) => ({
      level,
      label: level === 0 ? 'Cantrips' : `Level ${level}`,
      spells: list.sort((a, b) => a.name.localeCompare(b.name)),
    }));
}

/** How many spells sit in Spells but take an action / bonus action / reaction (hint in those tabs). */
export function spellsWithCost(spells: Card[], cost: 'action' | 'bonus-action' | 'reaction'): number {
  return spells.filter((s) => s.actionCost === cost).length;
}

// ---------- Tab state: #/character/<id>?tab=spells and the last tab per character ----------

const isTab = (v: unknown): v is TabId => typeof v === 'string' && (TAB_IDS as readonly string[]).includes(v);

export function tabFromHash(hash: string): TabId | undefined {
  const q = hash.split('?')[1];
  if (!q) return undefined;
  const tab = new URLSearchParams(q).get('tab');
  return isTab(tab) ? tab : undefined;
}

/** The hash with ?tab= set (other query parameters kept). */
export function hashWithTab(hash: string, tab: TabId): string {
  const [path, q = ''] = hash.split('?');
  const params = new URLSearchParams(q);
  params.set('tab', tab);
  return `${path}?${params.toString()}`;
}

const TAB_KEY = 'dnd55.tab.';

export function rememberedTab(id: string): TabId | undefined {
  try {
    const v = sessionStorage.getItem(TAB_KEY + id);
    return isTab(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

export function rememberTab(id: string, tab: TabId) {
  try {
    sessionStorage.setItem(TAB_KEY + id, tab);
  } catch {
    // private mode / storage full: the tab just isn't remembered
  }
}

/** Link first, then the tab last used this session, then Actions; never a hidden tab. */
export function initialTab(id: string, hash: string, shown: readonly TabId[]): TabId {
  for (const t of [tabFromHash(hash), rememberedTab(id)]) if (t && shown.includes(t)) return t;
  return shown[0] ?? 'actions';
}
