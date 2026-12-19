// Read-only look at a saved character, behind its PIN (#7). A placeholder until the tabbed
// character page (#8) arrives.
import { useEffect, useState } from 'preact/hooks';
import { Screen } from '../components/Screen.tsx';
import { Card } from '../components/Card.tsx';
import type { CharacterRecord } from './schema.ts';
import { getCharacter } from './store.ts';
import { characterIdFromHash } from './links.ts';
import { useRulesData } from './useRulesData.ts';
import { CharacterSummary, NumbersPanel } from './Wizard.tsx';
import { casting } from './rules.ts';
import { PinGate } from './PinGate.tsx';
import { ExportButton } from './Backup.tsx';
import './character.css';

export function CharacterView() {
  const id = characterIdFromHash(location.hash);
  const loaded = useRulesData();
  const [record, setRecord] = useState<CharacterRecord | null | string>(null);
  useEffect(() => {
    let alive = true;
    if (!id) {
      setRecord('No character chosen.');
      return;
    }
    getCharacter(id).then(
      (r) => alive && setRecord(r ?? 'This character is not on this phone.'),
      (err: unknown) => alive && setRecord(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      alive = false;
    };
  }, [id]);

  const title = record && typeof record === 'object' ? record.name : 'Character';
  return (
    <Screen title={title} back>
      {record === null || loaded.status === 'loading' ? (
        <p role="status">Loading…</p>
      ) : typeof record === 'string' ? (
        <p class="panel" role="alert">
          {record}
        </p>
      ) : loaded.status === 'error' ? (
        <p class="panel" role="alert">
          Could not load the rules data: {loaded.message}
        </p>
      ) : (
        <PinGate key={record.id} record={record}>
          {(r, lock) => (
            <>
              <div class="lock-bar">
                <button
                  type="button"
                  class="btn btn-secondary"
                  onClick={() => {
                    lock();
                    location.hash = '#/';
                  }}
                >
                  <span aria-hidden="true">🔒 </span>Lock
                </button>
              </div>
              <Details record={r} data={loaded.value} />
            </>
          )}
        </PinGate>
      )}
    </Screen>
  );
}

function Details({ record, data }: { record: CharacterRecord; data: import('./rules.ts').RulesData }) {
  const cards = record.features.map((id) => data.cards.get(id)).filter((c) => !!c);
  const spellIds = [...new Set([...record.spells.cantrips, ...record.spells.prepared, ...record.spells.extra.flatMap((e) => [...e.cantrips, ...e.spells])])];
  const spells = spellIds
    .map((id) => data.cards.get(id))
    .filter((c) => !!c)
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  const cast = casting(data.rules, record.classId, record.level, record.choices);
  return (
    <>
      <p class="muted note">Read-only for now. Tabs and use tracking are coming in later updates.</p>
      <CharacterSummary data={data} draft={{ ...record, subclassId: record.subclassId ?? undefined }} />
      <NumbersPanel data={data} classId={record.classId} level={record.level} slots={cast?.slots} pact={cast?.kind === 'pact'} />
      <div class="character-export">
        <ExportButton record={record} label="Export character" />
      </div>
      <h2>Features ({cards.length})</h2>
      <div class="card-list">
        {cards.map((c) => (
          <Card key={c.id} card={c} />
        ))}
      </div>
      {spells.length > 0 && (
        <>
          <h2>Spells ({spells.length})</h2>
          <div class="card-list">
            {spells.map((c) => (
              <Card key={c.id} card={c} />
            ))}
          </div>
        </>
      )}
    </>
  );
}
