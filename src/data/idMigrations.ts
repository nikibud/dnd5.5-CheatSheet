// Card ids that no longer exist and the card that took their place (#60). The rule is "2014
// only when 2024 lacks it": once the app has the 2024 version of a 2014 fallback card, the 2014
// card is removed and its id is listed here, so saved characters, export files and level
// history that still hold the old id load with the 2024 card. Keep entries forever: an old
// export file can be imported years later. scripts/validate-data.ts checks that no listed old id
// is still a card and that every new id is one.
//
// Plain "erasable" TypeScript (no enums), so the Node scripts can import it too.

export const REPLACED_CARD_IDS: Readonly<Record<string, string>> = {
  // PHB 2024 versions, our own summaries in data/extra/phb-2024-fighting-styles-and-smites.json.
  'feat-dueling-2014': 'feat-dueling',
  'feat-protection-2014': 'feat-protection',
  'spell-branding-smite-2014': 'spell-branding-smite',
  // Renamed in 2024 (SRD 5.2); these 2014 cards used to sit behind "Show 2014 rules" with `replacedBy`.
  'spell-feeblemind-2014': 'spell-befuddlement',
  'feature-warlock-invocation-book-of-ancient-secrets-2014': 'feature-warlock-invocation-pact-of-the-tome',
  'feature-warlock-invocation-voice-of-the-chain-master-2014': 'feature-warlock-invocation-investment-of-the-chain-master',
};

/** The current id for a card id: itself, or the 2024 card that replaced it. */
export function currentCardId(id: string): string {
  return Object.hasOwn(REPLACED_CARD_IDS, id) ? REPLACED_CARD_IDS[id] : id;
}

function hasReplacedIds(ids: readonly unknown[]): boolean {
  return ids.some((id) => typeof id === 'string' && Object.hasOwn(REPLACED_CARD_IDS, id));
}

/**
 * Renames replaced ids in a list and drops the duplicates a rename can make (keeps the first).
 * A list with no replaced id is returned as it is (same array).
 */
export function currentCardIds<T extends readonly string[]>(ids: T): T {
  if (!hasReplacedIds(ids)) return ids;
  return [...new Set(ids.map(currentCardId))] as unknown as T;
}

/**
 * Renames replaced ids among an object's keys; when two keys meet, the first one's value wins.
 * An object with no replaced key is returned as it is. Keys are copied with defineProperty, so
 * an odd key such as "__proto__" (from an import file) stays a plain key for the checker to refuse.
 */
export function withCurrentKeys<T extends Readonly<Record<string, unknown>>>(record: T): T {
  if (!hasReplacedIds(Object.keys(record))) return record;
  const out = {} as Record<string, unknown>;
  for (const [key, value] of Object.entries(record)) {
    const id = currentCardId(key);
    if (!Object.hasOwn(out, id)) Object.defineProperty(out, id, { value, enumerable: true, writable: true, configurable: true });
  }
  return out as T;
}
