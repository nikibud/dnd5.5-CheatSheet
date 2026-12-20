// Parties › "Party play (online)" (on Settings until #32): a "Test connection" button that
// signs this device in and reads from Firestore, telling the owner exactly what is missing in
// the Firebase console.
// Shown only when party play is set up (partyEnabled); nothing connects until it is tapped.
import { useState } from 'preact/hooks';
import { loadParty, partyEnabled } from './index';
import './party.css';

type Check = { state: 'idle' | 'busy' } | { state: 'ok' } | { state: 'error'; message: string };

/** A plain-English reason for a failed connection check. */
export function connectionProblem(e: unknown): string {
  const code = String((e as { code?: unknown })?.code ?? '');
  const message = String((e as { message?: unknown })?.message ?? '');
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation')
    return 'Anonymous sign-in is turned off. In the Firebase console: Authentication › Sign-in method › Anonymous › Enable.';
  if (code === 'auth/network-request-failed' || code === 'unavailable' || (typeof navigator !== 'undefined' && !navigator.onLine))
    return 'No connection. Check the signal and try again.';
  if (code.startsWith('auth/') && /api.key/i.test(code + message))
    return 'The Firebase config in the app is wrong (API key).';
  if (code === 'permission-denied')
    return 'The security rules are not published yet. In the Firebase console: Firestore Database › Rules › paste firestore.rules › Publish.';
  if (code === 'not-found' || code === 'failed-precondition' || /database.*does not exist/i.test(message))
    return 'The Firestore database is not created yet. In the Firebase console: Firestore Database › Create database.';
  return `Could not connect${code ? ` (${code})` : ''}. Try again in a minute.`;
}

export function PartyConnection() {
  const [check, setCheck] = useState<Check>({ state: 'idle' });
  if (!partyEnabled) return null;

  const run = async () => {
    setCheck({ state: 'busy' });
    try {
      const { db, api } = await loadParty();
      await api.checkConnection(db);
      setCheck({ state: 'ok' });
    } catch (e) {
      setCheck({ state: 'error', message: connectionProblem(e) });
    }
  };

  return (
    <section class="panel party-connection" aria-labelledby="party-connection-heading">
      <h2 id="party-connection-heading">Party play (online)</h2>
      <p>
        A party shares a live table: HP, conditions, spell slots and uses update on every phone. Nothing goes online until
        you use a party feature, and then only a character&rsquo;s name, species, class, level and those numbers. The PIN,
        spells, inventory and notes never leave this phone.
      </p>
      <button type="button" class="btn btn-secondary" disabled={check.state === 'busy'} onClick={() => void run()}>
        {check.state === 'busy' ? 'Testing…' : 'Test connection'}
      </button>
      {check.state === 'ok' && (
        <p class="pin-done" role="status">
          ✓ Connected. Party play works on this device.
        </p>
      )}
      {check.state === 'error' && (
        <p class="pin-error" role="alert">
          {check.message}
        </p>
      )}
    </section>
  );
}
