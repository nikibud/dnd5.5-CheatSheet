// Library → Beasts (#71): every SRD 5.2 Beast (plus the two from Boris's Wild Shape list that
// the SRD lacks) as browse-only stat-block cards. Filters: name, challenge rating, and "Wild
// Shape at Druid level N" with a Circle of the Moon switch. No tracking, no Transform button.
import { memo } from 'preact/compat';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { BeastCard } from '../components/BeastCard';
import { crLabel, type Beast } from '../data/beastSchema';
import { loadBeasts } from '../data/loadCards';
import { listCharacters } from '../character/store';
import type { CharacterRecord } from '../character/schema';
import {
  NO_BEAST_FILTERS,
  crOptions,
  filterBeasts,
  hasActiveBeastFilters,
  indexBeasts,
  wildShapeRuleText,
  type BeastFilters,
} from './filterBeasts';

/** Beasts rendered per page (same as the cards list). */
export const BEAST_PAGE_SIZE = 20;
const DRUID_LEVELS = Array.from({ length: 19 }, (_, i) => i + 2);

type WildShapeView = { level: number; moon: boolean } | undefined;

/** Druid characters saved on this phone, for "Use my druid". */
export function druidsOf(records: CharacterRecord[]): CharacterRecord[] {
  return records.filter((r) => r.classId === 'druid' && r.level >= 2);
}

const BeastItem = memo(function BeastItem({ beast, wildShape }: { beast: Beast; wildShape: WildShapeView }) {
  return (
    <li class="library-item">
      <BeastCard beast={beast} headingLevel={2} wildShape={wildShape} />
    </li>
  );
});

export function BeastLibrary() {
  const [beasts, setBeasts] = useState<Beast[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<BeastFilters>(NO_BEAST_FILTERS);
  const [shown, setShown] = useState(BEAST_PAGE_SIZE);
  const [druids, setDruids] = useState<CharacterRecord[]>([]);
  const [druidId, setDruidId] = useState('');

  useEffect(() => {
    let live = true;
    loadBeasts()
      .then((all) => live && setBeasts(all))
      .catch((e: Error) => live && setError(e.message));
    listCharacters()
      .then((all) => live && setDruids(druidsOf(all)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const index = useMemo(() => (beasts ? indexBeasts(beasts) : []), [beasts]);
  const crs = useMemo(() => (beasts ? crOptions(beasts) : []), [beasts]);
  const results = useMemo(() => filterBeasts(index, filters), [index, filters]);

  const update = (patch: Partial<BeastFilters>, keepDruid = false) => {
    if (!keepDruid) setDruidId('');
    setFilters((f) => ({ ...f, ...patch }));
    setShown(BEAST_PAGE_SIZE);
  };
  const level = filters.druidLevel;
  const moonDisabled = level === '' || level < 3;
  const wildShape: WildShapeView = level === '' ? undefined : { level, moon: filters.moon && !moonDisabled };
  const pickDruid = (id: string) => {
    const d = druids.find((r) => r.id === id);
    if (d) update({ druidLevel: d.level, moon: d.subclassId === 'circle-of-the-moon' }, true);
    else update({ druidLevel: '', moon: false });
    setDruidId(id);
  };

  return (
    <>
      <form class="library-filters" role="search" aria-label="Find beasts" onSubmit={(e) => e.preventDefault()}>
        <label class="library-field library-search">
          <span>Search beasts</span>
          <input
            type="search"
            value={filters.query}
            placeholder="e.g. Wolf"
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            enterkeyhint="search"
            onInput={(e) => update({ query: e.currentTarget.value })}
          />
        </label>
        {druids.length > 0 && (
          <label class="library-field">
            <span>Use my druid</span>
            <select value={druidId} onChange={(e) => pickDruid(e.currentTarget.value)}>
              <option value="">No character</option>
              {druids.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} (Druid {d.level}
                  {d.subclassId === 'circle-of-the-moon' ? ', Moon' : ''})
                </option>
              ))}
            </select>
          </label>
        )}
        <div class="library-selects library-selects--beasts">
          <label class="library-field">
            <span>Challenge rating</span>
            <select
              value={String(filters.cr)}
              onChange={(e) => {
                const v = e.currentTarget.value;
                update({ cr: v === '' ? '' : Number(v) });
              }}
            >
              <option value="">Any CR</option>
              {crs.map((cr) => (
                <option key={cr} value={String(cr)}>
                  CR {crLabel(cr)}
                </option>
              ))}
            </select>
          </label>
          <label class="library-field">
            <span>Wild Shape at</span>
            <select
              value={String(level)}
              onChange={(e) => {
                const v = e.currentTarget.value;
                update({ druidLevel: v === '' ? '' : Number(v) });
              }}
            >
              <option value="">Any beast</option>
              {DRUID_LEVELS.map((l) => (
                <option key={l} value={String(l)}>
                  Druid level {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label class={`library-switch${moonDisabled ? ' is-disabled' : ''}`}>
          <input
            type="checkbox"
            role="switch"
            checked={filters.moon && !moonDisabled}
            disabled={moonDisabled}
            onChange={(e) => update({ moon: e.currentTarget.checked })}
          />
          <span>
            Circle of the Moon
            <small>
              {level === '' ? 'Pick a Druid level first' : level < 3 ? 'Druids join a circle at level 3' : 'Circle Forms: CR up to Druid level ÷ 3'}
            </small>
          </span>
        </label>
        {level !== '' && (
          <p class="library-rule" role="note">
            {wildShapeRuleText(level, filters.moon)}
          </p>
        )}
      </form>

      {error && (
        <p class="panel" role="alert">
          Could not load the beasts: {error}
        </p>
      )}
      {!beasts && !error && <p class="muted">Loading beasts…</p>}

      {beasts && (
        <>
          <p class="library-count" role="status">
            {results.length === 1 ? '1 beast' : `${results.length} beasts`}
          </p>

          {results.length === 0 ? (
            <div class="panel library-empty">
              <h2>No beasts found</h2>
              <p>Check the spelling, or try fewer filters.</p>
              {hasActiveBeastFilters(filters) && (
                <button type="button" class="library-button" onClick={() => update(NO_BEAST_FILTERS)}>
                  Clear search and filters
                </button>
              )}
            </div>
          ) : (
            <ul class="library-list">
              {results.slice(0, shown).map((b) => (
                <BeastItem key={b.id} beast={b} wildShape={wildShape} />
              ))}
            </ul>
          )}

          {results.length > shown && (
            <div class="library-more">
              <p class="muted">
                Showing {shown} of {results.length}
              </p>
              <button type="button" class="library-button" onClick={() => setShown((n) => n + BEAST_PAGE_SIZE)}>
                Show more beasts
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
