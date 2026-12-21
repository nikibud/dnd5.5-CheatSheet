// Settings: Vibration and Animations switches (#51), then the DM master PIN (#7): one PIN per
// phone that opens any character on it.
import { useState } from 'preact/hooks';
import { Screen } from '../components/Screen';
import { NewPinFields, PinField, emptyNewPin, newPinProblems } from '../character/PinField';
import { changeMasterPin, hasMasterPin, recordWrongPin, waitSecondsLeft, clearWrongPins } from '../character/lock';
import { NOT_SECURITY_TEXT } from '../character/PinGate';
import { FeedbackSettings } from '../settings/FeedbackSettings';
import '../character/character.css';

const ATTEMPTS_ID = 'master-pin';

export function Settings() {
  const [isSet, setIsSet] = useState(hasMasterPin);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState(emptyNewPin);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const problems = newPinProblems(next);

  const run = async (newPin: string | null, message: string) => {
    setDone(null);
    setError(null);
    const wait = waitSecondsLeft(ATTEMPTS_ID);
    if (isSet && wait > 0) {
      setError(`Too many wrong tries. Wait ${wait} seconds, then try again.`);
      return;
    }
    setBusy(true);
    const result = await changeMasterPin(isSet ? current : null, newPin);
    setBusy(false);
    if (result === 'wrong-current') {
      const paused = recordWrongPin(ATTEMPTS_ID);
      setError(paused ? `Too many wrong tries. Wait ${paused} seconds, then try again.` : 'The current master PIN is wrong.');
      setCurrent('');
      return;
    }
    clearWrongPins(ATTEMPTS_ID);
    setIsSet(newPin !== null);
    setCurrent('');
    setNext(emptyNewPin());
    setTried(false);
    setDone(message);
  };

  const save = () => {
    setTried(true);
    if (problems.length) return;
    void run(next.pin, isSet ? 'Master PIN changed.' : 'Master PIN saved. It now opens every character on this phone.');
  };

  return (
    <Screen title="Settings" back>
      <FeedbackSettings />

      <div class="panel">
        <h2 class="pin-title">DM master PIN</h2>
        <p>
          A master PIN lets the Dungeon Master open <strong>any</strong> character on this phone, for example when a player
          forgets their PIN. It works only on this phone and is never part of an exported character.
        </p>
        <p class="muted note">{NOT_SECURITY_TEXT}</p>
      </div>

      <form
        class="panel pin-panel"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <h2 class="pin-title">{isSet ? 'Change the master PIN' : 'Set a master PIN'}</h2>
        {isSet && <p>A master PIN is set on this phone. Type it first to change or remove it.</p>}
        {isSet && <PinField label="Current master PIN" value={current} onChange={setCurrent} invalid={!!error} />}
        <NewPinFields
          value={next}
          onChange={setNext}
          label={isSet ? 'New master PIN' : 'Choose a 4-digit master PIN'}
          confirmLabel="Type the new PIN again"
        />
        {(error || (tried && problems.length > 0)) && (
          <p class="pin-error" role="alert">
            {error ?? problems[0]}
          </p>
        )}
        {done && (
          <p class="pin-done" role="status">
            ✓ {done}
          </p>
        )}
        <div class="wizard-nav">
          <button type="submit" class="btn btn-primary" disabled={busy}>
            {isSet ? 'Change master PIN' : 'Save master PIN'}
          </button>
        </div>
        {isSet && (
          <button type="button" class="link-button" disabled={busy} onClick={() => void run(null, 'Master PIN removed.')}>
            Remove the master PIN
          </button>
        )}
      </form>
    </Screen>
  );
}
