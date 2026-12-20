// The combat tips data format (#49): one hand-written file per class, data/tactics/<classId>.json.
// Documented for tip writers in docs/tactics-format.md — keep both in sync.
//
// Plain "erasable" TypeScript (no enums/namespaces): scripts/validate-data.ts imports it with
// Node's built-in type stripping, like src/data/cardSchema.ts.

import type { ClassId } from '../data/cardSchema.ts';

export const TACTICS_SCHEMA_VERSION = 1;

/** The four groups of the Tactics tab, in the order they are shown. */
export const TIP_GROUPS = ['opening', 'every-turn', 'trouble', 'out-of-combat'] as const;
export type TipGroup = (typeof TIP_GROUPS)[number];

export const TIP_GROUP_LABELS: Record<TipGroup, string> = {
  opening: 'Opening move',
  'every-turn': 'Every turn',
  trouble: 'When things go wrong',
  'out-of-combat': 'Out of combat',
};

/** Longest tip or fallback text (characters). Tips are one or two short sentences. */
export const MAX_TIP_LENGTH = 240;
export const MAX_TIP_SENTENCES = 2;

/** A tip's summary phrase (the tappable row): at most this many characters and words. */
export const MAX_SUMMARY_LENGTH = 40;
export const MAX_SUMMARY_WORDS = 6;

/**
 * One tip. Card ids are written straight into `text` as `{card-id}` (or `{card-id|label}` to show
 * other words than the card's name); each becomes a link that opens the card. The tip is shown
 * only when the character has every card named in the text plus every card in `requires`.
 */
export interface Tip {
  /** Unique in the whole tips data, kebab-case, e.g. "moon-open-entangle-shape". */
  id: string;
  group: TipGroup;
  /** Subclass id (rules.json), e.g. "circle-of-the-moon". Absent: a tip for the whole class. */
  subclass?: string;
  /** First character level the tip shows at (1–20). */
  minLevel: number;
  /** Last level the tip shows at, for advice a later feature replaces. Absent: up to 20. */
  maxLevel?: number;
  /**
   * A short phrase shown collapsed as the tip's tappable row, e.g. "Entangle, then Wild Shape".
   * Plain words (card names allowed, no `{card-id}` tokens), ≤ 40 characters and ≤ 6 words.
   * Tapping it opens `text`.
   */
  summary: string;
  /** One or two sentences in our own words, with `{card-id}` tokens. */
  text: string;
  /** The summary phrase of `fallback`: same limits as `summary`, and it must not name the tip's cards. */
  fallbackSummary: string;
  /**
   * General advice that names a type of card instead ("a spell that holds enemies in place").
   * Shown when every tip of the group is hidden. No tokens.
   */
  fallback: string;
  /** Cards the tip needs that its text doesn't name (rare). */
  requires?: string[];
}

export interface TacticsFile {
  schemaVersion: typeof TACTICS_SCHEMA_VERSION;
  classId: ClassId;
  /** Tips for the class and its subclasses. Order matters: earlier tips are shown first. */
  tips: Tip[];
}

/** `{card-id}` or `{card-id|label}`. */
export const TOKEN = /\{([a-z0-9]+(?:-[a-z0-9]+)*)(?:\|([^{}|]+))?\}/g;

/** Card ids named in a tip's text, in order, no repeats. */
export function namedCards(text: string): string[] {
  return [...new Set([...text.matchAll(TOKEN)].map((m) => m[1]))];
}

/** Every card a tip needs: the ones it names, then `requires`. */
export function tipCards(tip: Tip): string[] {
  return [...new Set([...namedCards(tip.text), ...(tip.requires ?? [])])];
}

/** The text as read aloud / counted: tokens replaced by their label or the given names. */
export function plainText(text: string, nameOf: (id: string) => string = (id) => id): string {
  return text.replace(TOKEN, (_m, id: string, label?: string) => label ?? nameOf(id));
}
