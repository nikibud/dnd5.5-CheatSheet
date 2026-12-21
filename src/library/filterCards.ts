// Pure search/filter/sort logic for the Library (#5), kept apart from the screen so it can be
// tested without rendering ~700 cards.
import type { Card, CardType, ClassId } from '../data/cardSchema.ts';
import { isVisible } from '../data/visibility.ts';
import { CLASS_LABELS } from '../components/classLabels.ts';

export interface LibraryFilters {
  /** Free text, matched against the card name and its `aliases` (PHB names like "Bigby's Hand"). */
  query: string;
  /** '' = every class. */
  classId: ClassId | '';
  /** '' = any level. A number is a spell level (0 = cantrip); only spells match it. */
  spellLevel: number | '';
  /** '' = every type. */
  type: CardType | '';
  /** The "Show 2014 rules" switch (see src/data/visibility.ts). */
  show2014: boolean;
}

export const NO_FILTERS: Omit<LibraryFilters, 'show2014'> = { query: '', classId: '', spellLevel: '', type: '' };

/**
 * Lower case, no accents, curly quotes and dashes made plain, so "grandmother's" finds
 * "Grandmother’s" and "enlarge reduce" finds "Enlarge/Reduce".
 */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[^a-z0-9']+/g, ' ')
    .trim();
}

export function hasActiveFilters(f: LibraryFilters): boolean {
  return f.query.trim() !== '' || f.classId !== '' || f.spellLevel !== '' || f.type !== '';
}

interface Indexed {
  card: Card;
  key: string;
  /** Normalized aliases (#60), searched like the name. */
  aliases: string[];
}

/** Normalizes every name once; filtering then only compares strings. */
export function indexCards(cards: Card[]): Indexed[] {
  return cards
    .map((card) => ({ card, key: normalize(card.name), aliases: (card.aliases ?? []).map(normalize) }))
    .sort((a, b) => a.key.localeCompare(b.key) || a.card.id.localeCompare(b.card.id));
}

/**
 * Where a normalized query `q` matches: 0 = the name or an alias starts with it, 1 = one
 * contains it, -1 = no match. "bigby" finds Arcane Hand through "Bigby's Hand".
 */
function matchRank(q: string, key: string, aliases: readonly string[]): -1 | 0 | 1 {
  let best: -1 | 0 | 1 = -1;
  for (const text of [key, ...aliases]) {
    const at = text.indexOf(q);
    if (at === 0) return 0;
    if (at > 0) best = 1;
  }
  return best;
}

/** Whether a card's name or one of its aliases contains the search text (spell pickers). */
export function cardMatches(card: Pick<Card, 'name' | 'aliases'>, query: string): boolean {
  const q = normalize(query);
  return !q || matchRank(q, normalize(card.name), (card.aliases ?? []).map(normalize)) !== -1;
}

/**
 * Cards matching every filter (they combine with AND), alphabetical. When searching, names that
 * start with the search come before names that only contain it, so "fire" shows Fire Bolt and
 * Fireball before Delayed Blast Fireball.
 */
export function filterCards(index: Indexed[], f: LibraryFilters): Card[] {
  const q = normalize(f.query);
  const starts: Card[] = [];
  const contains: Card[] = [];
  for (const { card, key, aliases } of index) {
    if (!isVisible(card, f.show2014)) continue;
    if (f.classId && !card.classes.includes(f.classId)) continue;
    if (f.spellLevel !== '' && (card.category !== 'spell' || card.level !== f.spellLevel)) continue;
    if (f.type && card.type !== f.type) continue;
    if (!q) {
      starts.push(card);
      continue;
    }
    const rank = matchRank(q, key, aliases);
    if (rank === 0) starts.push(card);
    else if (rank === 1) contains.push(card);
  }
  return starts.concat(contains);
}

/** "half-elf-2014" → "Half-Elf", "circle-of-the-land" → "Circle of the Land". */
export function titleFromId(id: string): string {
  const small = new Set(['of', 'the', 'and', 'a', 'an', 'in', 'on']);
  return id
    .replace(/-2014$/, '')
    .split('-')
    .map((w, i) => (i > 0 && small.has(w) ? w : w[0].toUpperCase() + w.slice(1)))
    .join(' ')
    .replace(/^Half (\w)/, 'Half-$1');
}

const FEAT_KINDS: [string, string][] = [
  ['origin', 'Origin feat'],
  ['general', 'General feat'],
  ['fighting-style', 'Fighting Style feat'],
  ['epic-boon', 'Epic Boon feat'],
];

/**
 * A short line above a non-spell card saying where it comes from, e.g. "Druid · level 2",
 * "Elf trait", "Origin feat". Several species have a "Darkvision" card; this tells them apart.
 * Spells return undefined: their card already says "Level 1 Evocation" and lists classes on the back.
 * `names` maps card ids to names, to name the feature an option belongs to ("Metamagic option").
 */
export function cardContext(card: Card, names: ReadonlyMap<string, string> = new Map()): string | undefined {
  const g = card.grantedBy?.[0];
  const cls = card.classes[0] ? CLASS_LABELS[card.classes[0]] : undefined;
  switch (card.category) {
    case 'spell':
      return undefined;
    case 'class-feature': {
      const parent = card.optionOf?.[0] && names.get(card.optionOf[0]);
      if (parent) return `${parent} option${cls ? ` · ${cls}` : ''}`;
      return cls ? `${cls} · level ${card.level}` : undefined;
    }
    case 'subclass-feature':
      return g ? `${titleFromId(g.id)}${cls ? ` (${cls})` : ''} · level ${card.level}` : cls;
    case 'species-trait':
      return g ? `${titleFromId(g.id)} trait` : 'Species trait';
    case 'background':
      return 'Background';
    case 'feat':
      return FEAT_KINDS.find(([tag]) => card.tags.includes(tag))?.[1] ?? 'Feat';
    case 'other':
      // #70: "Weapon Mastery property", so "Slow" or "Push" isn't mistaken for a condition.
      return card.tags.includes('weapon-mastery') ? 'Weapon Mastery property' : undefined;
    default:
      return undefined;
  }
}
