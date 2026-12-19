// The lock in front of a character page (#7): enter the character's PIN (or the DM master
// PIN), add a PIN to a character saved before PINs existed, or delete it after "Forgot PIN".
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { normalizeName, type CharacterRecord } from './schema.ts';
import { deleteCharacter, setCharacterPin } from './store.ts';
import { hashPin, verifyPin, PIN_LENGTH } from './pin.ts';
import {
  MAX_WRONG_TRIES,
  WAIT_SECONDS,
  clearWrongPins,
  hasMasterPin,
  isUnlocked,
  lockCharacter,
  markUnlocked,
  recordWrongPin,
  verifyMasterPin,
  waitSecondsLeft,
  wrongTriesSoFar,
} from './lock.ts';
import { NewPinFields, PinField, emptyNewPin, newPinProblems } from './PinField.tsx';

export const NOT_SECURITY_TEXT =
  'The PIN stops friends from opening or changing your character by accident. It is not real security.';

/** Shows `children` only once the character is unlocked for this session. */
export function PinGate(props: {
  record: CharacterRecord;
  children: (record: CharacterRecord, lock: () => void) => ComponentChildren;
}) {
  const [record, setRecord] = useState(props.record);
  const [open, setOpen] = useState(() => isUnlocked(record.id));
  const lock = () => {
    lockCharacter(record.id);
    setOpen(false);
  };
  if (open) return <>{props.children(record, lock)}</>;
  if (!record.pin)
    return (
      <AddPin
        record={record}
        onDone={(r) => {
          setRecord(r);
          setOpen(true);
        }}
      />
    );
  return <Unlock record={record} onUnlock={() => setOpen(true)} />;
}

function Unlock({ record, onUnlock }: { record: CharacterRecord; onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(() => waitSecondsLeft(record.id));
  const [forgot, setForgot] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const master = hasMasterPin();

  // Count down the pause after too many wrong tries.
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(waitSecondsLeft(record.id)), 1000);
    return () => clearTimeout(t);
  }, [wait, record.id]);

  const tryPin = async (value: string) => {
    if (busy || waitSecondsLeft(record.id) > 0) return;
    if (value.length !== PIN_LENGTH) {
      setError(`Type all ${PIN_LENGTH} digits.`);
      return;
    }
    setBusy(true);
    const ok = (await verifyPin(value, record.pin)) || (await verifyMasterPin(value));
    setBusy(false);
    if (ok) {
      clearWrongPins(record.id);
      markUnlocked(record.id);
      onUnlock();
      return;
    }
    setPin('');
    const paused = recordWrongPin(record.id);
    if (paused) {
      setWait(paused);
      setError(`Too many wrong tries. Wait ${WAIT_SECONDS} seconds, then try again.`);
    } else {
      const left = MAX_WRONG_TRIES - wrongTriesSoFar(record.id);
      setError(`Wrong PIN, try again.${left <= 2 ? ` ${left} ${left === 1 ? 'try' : 'tries'} left before a ${WAIT_SECONDS}-second pause.` : ''}`);
    }
    inputRef.current?.focus();
  };

  if (forgot) return <ForgotPin record={record} onCancel={() => setForgot(false)} />;

  return (
    <form
      class="panel pin-panel"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void tryPin(pin);
      }}
    >
      <h2 class="pin-title">
        <span aria-hidden="true">🔒 </span>
        {record.name} is locked
      </h2>
      <PinField
        label={`Enter ${record.name}’s PIN`}
        value={pin}
        inputRef={inputRef}
        autoFocus
        disabled={wait > 0}
        invalid={!!error}
        hint={master ? 'DM: your master PIN works too.' : undefined}
        onChange={(v) => {
          setPin(v);
          if (v) setError(null);
        }}
        onComplete={(v) => void tryPin(v)}
      />
      {(error || wait > 0) && (
        <p class="pin-error" role="alert">
          {wait > 0 ? `Too many wrong tries. Wait ${wait} seconds, then try again.` : error}
        </p>
      )}
      <div class="wizard-nav">
        <button type="submit" class="btn btn-primary" disabled={busy || wait > 0}>
          {busy ? 'Checking…' : 'Unlock'}
        </button>
      </div>
      <p class="muted note">{NOT_SECURITY_TEXT}</p>
      <button type="button" class="link-button" onClick={() => setForgot(true)}>
        Forgot PIN?
      </button>
    </form>
  );
}

function ForgotPin({ record, onCancel }: { record: CharacterRecord; onCancel: () => void }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = normalizeName(typed) === normalizeName(record.name);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  const remove = async () => {
    if (!matches) return;
    setBusy(true);
    try {
      await deleteCharacter(record.id);
      lockCharacter(record.id);
      clearWrongPins(record.id);
      location.hash = '#/';
    } catch (e) {
      setError(`Could not delete: ${e instanceof Error ? e.message : String(e)}`);
      setBusy(false);
    }
  };

  return (
    <form
      class="panel pin-panel forgot"
      noValidate
      aria-labelledby="forgot-heading"
      onSubmit={(e) => {
        e.preventDefault();
        void remove();
      }}
    >
      <h2 id="forgot-heading" ref={headingRef} tabIndex={-1} class="pin-title">
        Forgot the PIN?
      </h2>
      <p>There is no way to see or reset a forgotten PIN.</p>
      <ul class="forgot-options">
        <li>
          <strong>Ask your DM.</strong> If they set a DM master PIN on this phone, it opens any character.
        </li>
        <li>
          <strong>Or delete {record.name}</strong> and create the character again (or import a backup file, if you exported
          one; export is coming in a later update).
        </li>
      </ul>
      <div class="danger-box" role="note">
        <p>
          <strong>⚠️ Deleting can’t be undone.</strong> {record.name}, every card, choice and note saved with them is removed from
          this phone for good.
        </p>
      </div>
      <label class="field">
        <span>To delete, type the name: {record.name}</span>
        <input type="text" value={typed} autoComplete="off" spellcheck={false} onInput={(e) => setTyped(e.currentTarget.value)} />
      </label>
      {error && (
        <p class="pin-error" role="alert">
          {error}
        </p>
      )}
      <div class="wizard-nav">
        <button type="button" class="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" class="btn btn-danger" disabled={!matches || busy}>
          {busy ? 'Deleting…' : `Delete ${record.name}`}
        </button>
      </div>
    </form>
  );
}

function AddPin({ record, onDone }: { record: CharacterRecord; onDone: (r: CharacterRecord) => void }) {
  const [value, setValue] = useState(emptyNewPin);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problems = newPinProblems(value);

  const save = async () => {
    setTried(true);
    if (problems.length) return;
    setBusy(true);
    try {
      const pin = await hashPin(value.pin);
      await setCharacterPin(record.id, pin);
      markUnlocked(record.id);
      onDone({ ...record, pin });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <form
      class="panel pin-panel"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h2 class="pin-title">
        <span aria-hidden="true">🔒 </span>Lock {record.name} with a PIN
      </h2>
      <p>This character was saved before PINs existed. Choose a 4-digit PIN to open it from now on.</p>
      <NewPinFields value={value} onChange={setValue} autoFocus />
      {((tried && problems.length > 0) || error) && (
        <p class="pin-error" role="alert">
          {error ?? problems[0]}
        </p>
      )}
      <div class="wizard-nav">
        <button type="submit" class="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save PIN and open'}
        </button>
      </div>
      <p class="muted note">{NOT_SECURITY_TEXT}</p>
    </form>
  );
}
