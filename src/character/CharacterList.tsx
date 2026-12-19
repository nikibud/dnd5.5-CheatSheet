// Home screen list of the characters saved on this phone.
import { useEffect, useState } from 'preact/hooks';
import { CLASS_LABELS } from '../components/classLabels.ts';
import type { CharacterRecord } from './schema.ts';
import { listCharacters } from './store.ts';
import { characterHref } from './links.ts';
import './character.css';

export function CharacterList() {
  const [state, setState] = useState<CharacterRecord[] | string | null>(null);
  useEffect(() => {
    let alive = true;
    listCharacters().then(
      (list) => alive && setState(list),
      (err: unknown) => alive && setState(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      alive = false;
    };
  }, []);
  if (state === null) return <p class="muted">Loading…</p>;
  if (typeof state === 'string') return <p role="alert">{state}</p>;
  if (!state.length) return <p class="empty">No characters on this phone yet.</p>;
  return (
    <ul class="char-list">
      {state.map((c) => (
        <li key={c.id}>
          <a class="char-link" href={characterHref(c.id)}>
            <strong>
              {c.name}
              {c.pin && <span class="char-lock" aria-label=" (locked with a PIN)" role="img">🔒</span>}
            </strong>
            <small>
              Level {c.level} {CLASS_LABELS[c.classId]}
            </small>
          </a>
        </li>
      ))}
    </ul>
  );
}
