// Home screen list of the characters saved on this phone, each with a Delete button.
import { useEffect, useRef, useState } from 'preact/hooks';
import { CLASS_LABELS } from '../components/classLabels.ts';
import type { CharacterRecord } from './schema.ts';
import { deleteCharacter, listCharacters } from './store.ts';
import { characterHref } from './links.ts';
import { verifyPin, PIN_LENGTH } from './pin.ts';
import {
  MAX_WRONG_TRIES,
  WAIT_SECONDS,
  clearWrongPins,
  hasMasterPin,
  isUnlocked,
  lockCharacter,
  recordWrongPin,
  verifyMasterPin,
  waitSecondsLeft,
  wrongTriesSoFar,
} from './lock.ts';
import { PinField } from './PinField.tsx';
import './character.css';

export function CharacterList() {
  const [state, setState] = useState<CharacterRecord[] | string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<string | null>(null);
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
  const status = deleted && (
    <p class="char-deleted" role="status">
      {deleted} was deleted.
    </p>
  );
  if (!state.length)
    return (
      <>
        {status}
        <p class="empty">No characters on this phone yet.</p>
      </>
    );
  return (
    <>
      {status}
      <ul class="char-list">
        {state.map((c) => (
          <li key={c.id}>
            <div class="char-row">
              <a class="char-link" href={characterHref(c.id)}>
                <strong>
                  {c.name}
                  {c.pin && (
                    <span class="char-lock" aria-label=" (locked with a PIN)" role="img">
                      🔒
                    </span>
                  )}
                </strong>
                <small>
                  Level {c.level} {CLASS_LABELS[c.classId]}
                </small>
              </a>
              <button
                type="button"
                class="char-delete"
                aria-label={`Delete ${c.name}`}
                aria-expanded={deleting === c.id}
                onClick={() => {
                  setDeleted(null);
                  setDeleting(deleting === c.id ? null : c.id);
                }}
              >
                <span aria-hidden="true">🗑</span>
              </button>
            </div>
            {deleting === c.id && (
              <DeleteConfirm
                record={c}
                onCancel={() => setDeleting(null)}
                onDeleted={() => {
                  setDeleting(null);
                  setDeleted(c.name);
                  setState(state.filter((x) => x.id !== c.id));
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Confirm a delete. A character locked with a PIN needs its PIN (or the DM master PIN) first,
 * unless it is already unlocked in this session, so a friend can't delete it by accident.
 * Wrong PINs count towards the same pause as on the lock screen.
 */
export function DeleteConfirm({
  record,
  onCancel,
  onDeleted,
}: {
  record: CharacterRecord;
  onCancel: () => void;
  onDeleted: () => void;
}) {
  const needsPin = !!record.pin && !isUnlocked(record.id);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(() => (needsPin ? waitSecondsLeft(record.id) : 0));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(waitSecondsLeft(record.id)), 1000);
    return () => clearTimeout(t);
  }, [wait, record.id]);

  const pinOk = async (): Promise<boolean> => {
    if (!needsPin) return true;
    if (pin.length !== PIN_LENGTH) {
      setError(`Type all ${PIN_LENGTH} digits of ${record.name}’s PIN.`);
      return false;
    }
    if ((await verifyPin(pin, record.pin)) || (await verifyMasterPin(pin))) return true;
    setPin('');
    const paused = recordWrongPin(record.id);
    if (paused) {
      setWait(paused);
      setError(`Too many wrong tries. Wait ${WAIT_SECONDS} seconds, then try again.`);
    } else {
      const left = MAX_WRONG_TRIES - wrongTriesSoFar(record.id);
      setError(
        `Wrong PIN, try again.${left <= 2 ? ` ${left} ${left === 1 ? 'try' : 'tries'} left before a ${WAIT_SECONDS}-second pause.` : ''}`,
      );
    }
    pinRef.current?.focus();
    return false;
  };

  const remove = async () => {
    if (busy || wait > 0) return;
    setBusy(true);
    try {
      if (!(await pinOk())) {
        setBusy(false);
        return;
      }
      await deleteCharacter(record.id);
      lockCharacter(record.id);
      clearWrongPins(record.id);
      onDeleted();
    } catch (e) {
      setError(`Could not delete: ${e instanceof Error ? e.message : String(e)}`);
      setBusy(false);
    }
  };

  const headingId = `delete-${record.id}`;
  return (
    <div class="panel delete-panel" role="group" aria-labelledby={headingId}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void remove();
        }}
      >
        <h3 id={headingId} ref={headingRef} tabIndex={-1} class="pin-title">
          Delete {record.name}?
        </h3>
        <div class="danger-box" role="note">
          <p>
            <strong>⚠️ This can’t be undone.</strong> {record.name}, every card, choice, note and item saved with them is removed
            from this phone. To keep a copy, open {record.name} and tap Export first.
          </p>
        </div>
        {needsPin && (
          <PinField
            label={`Enter ${record.name}’s PIN to delete`}
            value={pin}
            inputRef={pinRef}
            disabled={wait > 0}
            invalid={!!error}
            hint={hasMasterPin() ? 'DM: your master PIN works too.' : undefined}
            onChange={(v) => {
              setPin(v);
              if (v) setError(null);
            }}
          />
        )}
        {(error || wait > 0) && (
          <p class="pin-error" role="alert">
            {wait > 0 ? `Too many wrong tries. Wait ${wait} seconds, then try again.` : error}
          </p>
        )}
        <div class="wizard-nav">
          <button type="button" class="btn btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" class="btn btn-danger" disabled={busy || wait > 0}>
            {busy ? 'Deleting…' : `Yes, delete ${record.name}`}
          </button>
        </div>
      </form>
    </div>
  );
}
