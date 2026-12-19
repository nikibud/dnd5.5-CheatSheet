// Library (#5): every card, no character needed. Search by name as you type and filter by
// class, spell level and card type; replaced/hidden 2014 cards only with "Show 2014 rules".
//
// ~700 cards: the list renders 20 at a time ("Show more") so phones never build hundreds of
// tall cards at once; names are normalized once up front, so each keystroke is a plain string
// scan; list items are memoized, so "Show more" only renders the new cards.
// scripts/screenshots-library.mjs measures it with the CPU slowed 4×. (CSS content-visibility
// was tried and made scrolling worse: cards were laid out on demand while scrolling.)
import { memo } from 'preact/compat';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Screen } from '../components/Screen';
import { Card } from '../components/Card';
import { CLASS_LABELS } from '../components/classLabels';
import { TYPE_LABELS } from '../components/cardFormat';
import { CARD_TYPES, CLASS_IDS, type Card as CardData, type CardType, type ClassId } from '../data/cardSchema';
import { DATA_FILES, loadCards, type DataSet } from '../data/loadCards';
import { getShow2014, setShow2014 } from '../data/visibility';
import {
  NO_FILTERS,
  cardContext,
  filterCards,
  hasActiveFilters,
  indexCards,
  type LibraryFilters,
} from '../library/filterCards';
import '../library/Library.css';

/** Cards rendered per page; "Show more" adds another page. */
export const PAGE_SIZE = 20;

const SPELL_LEVELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

export function loadAllCards(): Promise<CardData[]> {
  return Promise.all((Object.keys(DATA_FILES) as DataSet[]).map((set) => loadCards(set))).then((sets) => sets.flat());
}

/** Memoized: "Show more" and typing then only render the cards that are new on screen. */
const LibraryItem = memo(function LibraryItem({ card, context }: { card: CardData; context?: string }) {
  return (
    <li class="library-item">
      {context && <p class="library-context">{context}</p>}
      <Card card={card} headingLevel={2} />
    </li>
  );
});

export function Library() {
  const [cards, setCards] = useState<CardData[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<LibraryFilters>(() => ({ ...NO_FILTERS, show2014: getShow2014() }));
  const [shown, setShown] = useState(PAGE_SIZE);

  useEffect(() => {
    let live = true;
    loadAllCards()
      .then((all) => live && setCards(all))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, []);

  const index = useMemo(() => (cards ? indexCards(cards) : []), [cards]);
  const names = useMemo(() => new Map(cards?.map((c) => [c.id, c.name])), [cards]);
  const results = useMemo(() => filterCards(index, filters), [index, filters]);

  const update = (patch: Partial<LibraryFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setShown(PAGE_SIZE);
  };
  const toggle2014 = (on: boolean) => {
    setShow2014(on);
    update({ show2014: on });
  };

  return (
    <Screen title="Library" back>
      <form class="library-filters" role="search" aria-label="Find cards" onSubmit={(e) => e.preventDefault()}>
        <label class="library-field library-search">
          <span>Search by name</span>
          <input
            type="search"
            value={filters.query}
            placeholder="e.g. Fireball"
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            enterkeyhint="search"
            onInput={(e) => update({ query: e.currentTarget.value })}
          />
        </label>
        <div class="library-selects">
          <label class="library-field">
            <span>Class</span>
            <select value={filters.classId} onChange={(e) => update({ classId: e.currentTarget.value as ClassId | '' })}>
              <option value="">All classes</option>
              {CLASS_IDS.map((id) => (
                <option key={id} value={id}>
                  {CLASS_LABELS[id]}
                </option>
              ))}
            </select>
          </label>
          <label class="library-field">
            <span>Spell level</span>
            <select
              value={String(filters.spellLevel)}
              onChange={(e) => {
                const v = e.currentTarget.value;
                update({ spellLevel: v === '' ? '' : Number(v) });
              }}
            >
              <option value="">Any level</option>
              {SPELL_LEVELS.map((l) => (
                <option key={l} value={String(l)}>
                  {l === 0 ? 'Cantrip' : `Level ${l}`}
                </option>
              ))}
            </select>
          </label>
          <label class="library-field">
            <span>Type</span>
            <select value={filters.type} onChange={(e) => update({ type: e.currentTarget.value as CardType | '' })}>
              <option value="">All types</option>
              {CARD_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label class="library-switch">
          <input
            type="checkbox"
            role="switch"
            checked={filters.show2014}
            onChange={(e) => toggle2014(e.currentTarget.checked)}
          />
          <span>
            Show 2014 rules
            <small>Older cards that a 2024 card replaced, and the Half-Elf and Half-Orc</small>
          </span>
        </label>
      </form>

      {error && (
        <p class="panel" role="alert">
          Could not load the cards: {error}
        </p>
      )}
      {!cards && !error && <p class="muted">Loading cards…</p>}

      {cards && (
        <>
          <p class="library-count" role="status">
            {results.length === 1 ? '1 card' : `${results.length} cards`}
          </p>

          {results.length === 0 ? (
            <div class="panel library-empty">
              <h2>No cards found</h2>
              <p>Check the spelling, or try fewer filters.</p>
              {filters.spellLevel !== '' && filters.type !== '' && filters.type !== 'spell' && (
                <p>Spell level only matches spells, so it hides every {TYPE_LABELS[filters.type]} card.</p>
              )}
              {hasActiveFilters(filters) && (
                <button type="button" class="library-button" onClick={() => update(NO_FILTERS)}>
                  Clear search and filters
                </button>
              )}
            </div>
          ) : (
            <ul class="library-list">
              {results.slice(0, shown).map((c) => (
                <LibraryItem key={c.id} card={c} context={cardContext(c, names)} />
              ))}
            </ul>
          )}

          {results.length > shown && (
            <div class="library-more">
              <p class="muted">
                Showing {shown} of {results.length}
              </p>
              <button type="button" class="library-button" onClick={() => setShown((n) => n + PAGE_SIZE)}>
                Show more cards
              </button>
            </div>
          )}
        </>
      )}
    </Screen>
  );
}
