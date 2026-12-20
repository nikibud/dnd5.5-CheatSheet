// #/parties — the DM's Parties list, Create party and "I'm the DM" (F3, #32).
// Opening this screen is the first "use of a party feature": it loads Firebase and signs in.
import { useEffect, useState } from 'preact/hooks';
import { Screen } from '../components/Screen';
import { useOnline } from '../offline';
import { loadParty, partyEnabled, type PartyClient } from './index';
import type { PartyDoc } from './model';
import { MAX_PARTY_CHARACTERS, MAX_PARTY_NAME, cleanPartyName } from './model';
import { DM_CODE_LENGTH, formatCode } from './codes';
import { partyHref, setFlash, takeFlash, type Flash } from './links';
import { offlineMessage, partyErrorMessage, withTimeout } from './errors';
import { usePartyClient } from './usePartyClient';
import { PartyConnection } from './PartyConnection';
import '../character/character.css';
import './party.css';
import './parties.css';

/** How long to wait for the server on Create party / I'm the DM before saying it's too slow. */
export const SERVER_TIMEOUT_MS = 20000;

type Listed = { id: string; party: PartyDoc }[];

export function PartiesScreen() {
  const [flash] = useState<Flash | null>(() => {
    const f = takeFlash();
    return f?.kind === 'deleted' ? f : null;
  });
  if (!partyEnabled) {
    return (
      <Screen title="Parties" back>
        <div class="panel">
          <p>Party play is not available in this version of the app.</p>
        </div>
      </Screen>
    );
  }
  return (
    <Screen title="Parties" back>
      {flash?.kind === 'deleted' && (
        <p class="pin-done party-flash" role="status">
          ✓ Deleted {flash.name}.
        </p>
      )}
      <PartiesBody />
    </Screen>
  );
}

function PartiesBody() {
  const conn = usePartyClient();
  const online = useOnline();
  const [list, setList] = useState<Listed | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  useEffect(() => {
    if (conn.status !== 'ready') return;
    const { db, uid, api } = conn.client;
    setListError(null);
    return api.watchMyParties(db, uid, setList, (e) => setListError(partyErrorMessage(e, 'connect')));
  }, [conn.status === 'ready' ? conn.client : null]);

  return (
    <>
      <p class="party-intro">
        Run a live table for your group. Create a party, then share its <strong>join code</strong>: players type it on their
        character page.
      </p>
      {!online && (
        <p class="party-offline" role="status">
          You&rsquo;re offline. Your parties still open, but creating a party and &ldquo;I&rsquo;m the DM&rdquo; need a
          connection.
        </p>
      )}

      <section class="panel" aria-labelledby="my-parties-heading">
        <h2 id="my-parties-heading">Your parties</h2>
        {conn.status === 'loading' && <p class="muted">Connecting…</p>}
        {conn.status === 'error' && (
          <>
            <p class="pin-error" role="alert">
              {partyErrorMessage(conn.error, 'connect')}
            </p>
            <button type="button" class="btn btn-secondary" onClick={conn.retry}>
              Try again
            </button>
          </>
        )}
        {listError && (
          <p class="pin-error" role="alert">
            {listError}
          </p>
        )}
        {conn.status === 'ready' && !listError && list === null && <p class="muted">Loading…</p>}
        {list?.length === 0 && <p class="muted">No parties yet. Create one below.</p>}
        {list && list.length > 0 && (
          <ul class="party-list">
            {list.map(({ id, party }) => (
              <li key={id}>
                <a class="party-list-item" href={partyHref(id)}>
                  <strong>{party.name}</strong>
                  <small>
                    Join code <span class="party-inline-code">{party.joinCode}</span>
                  </small>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CreatePartyForm conn={conn} />
      <ClaimDmForm conn={conn} />
      <PartyConnection />
    </>
  );
}

type Conn = ReturnType<typeof usePartyClient>;

/** The signed-in client, connecting first if needed (e.g. it failed while offline). */
function clientFor(conn: Conn): Promise<PartyClient> {
  return conn.status === 'ready' ? Promise.resolve(conn.client) : loadParty();
}

function CreatePartyForm({ conn }: { conn: Conn }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (busy) return;
    const clean = cleanPartyName(name);
    if (!clean) return setError('Type a name for the party.');
    if (!navigator.onLine) return setError(offlineMessage('create'));
    setError(null);
    setBusy(true);
    try {
      const { db, uid, api } = await withTimeout(clientFor(conn), SERVER_TIMEOUT_MS);
      const created = await withTimeout(api.createParty(db, uid, clean), SERVER_TIMEOUT_MS);
      setFlash({ kind: 'created', partyId: created.partyId, dmCode: created.dmCode });
      location.hash = partyHref(created.partyId);
    } catch (e) {
      setError(partyErrorMessage(e, 'create'));
      setBusy(false);
    }
  };

  return (
    <form
      class="panel"
      aria-labelledby="create-party-heading"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <h2 id="create-party-heading">Create a party</h2>
      <label class="field">
        <span>Party name</span>
        <input
          type="text"
          value={name}
          maxLength={MAX_PARTY_NAME}
          autocomplete="off"
          placeholder="e.g. Friday group"
          aria-invalid={error ? true : undefined}
          onInput={(e) => setName(e.currentTarget.value)}
        />
      </label>
      <p class="muted note">Up to {MAX_PARTY_CHARACTERS} characters can join a party.</p>
      {error && (
        <p class="pin-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" class="btn btn-primary party-submit" disabled={busy}>
        {busy ? 'Creating…' : 'Create party'}
      </button>
    </form>
  );
}

function ClaimDmForm({ conn }: { conn: Conn }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const claim = async () => {
    if (busy) return;
    if (!code.trim()) return setError('Type the DM code.');
    if (!navigator.onLine) return setError(offlineMessage('claim'));
    setError(null);
    setBusy(true);
    try {
      const { db, uid, api } = await withTimeout(clientFor(conn), SERVER_TIMEOUT_MS);
      const partyId = await withTimeout(api.claimDm(db, uid, code), SERVER_TIMEOUT_MS);
      if (!partyId) {
        setError(`That DM code doesn't match any party. Check it and try again (${DM_CODE_LENGTH} letters and digits).`);
        setBusy(false);
        return;
      }
      setFlash({ kind: 'claimed', partyId });
      location.hash = partyHref(partyId);
    } catch (e) {
      setError(partyErrorMessage(e, 'claim'));
      setBusy(false);
    }
  };

  return (
    <form
      class="panel"
      aria-labelledby="claim-dm-heading"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void claim();
      }}
    >
      <h2 id="claim-dm-heading">I&rsquo;m the DM</h2>
      <p>
        Running a party from another phone or tablet? Type its <strong>DM code</strong>. You find it on the first device, in
        the party.
      </p>
      <label class="field">
        <span>DM code</span>
        <input
          type="text"
          class="party-code-input"
          value={code}
          maxLength={DM_CODE_LENGTH + 4}
          autocomplete="off"
          autocapitalize="characters"
          spellcheck={false}
          placeholder={formatCode('ABCDE23456')}
          aria-invalid={error ? true : undefined}
          onInput={(e) => setCode(e.currentTarget.value.toUpperCase())}
        />
      </label>
      {error && (
        <p class="pin-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" class="btn btn-primary party-submit" disabled={busy}>
        {busy ? 'Checking…' : 'Become DM'}
      </button>
      <p class="muted note">
        Players don&rsquo;t need this: they join with the join code from their character page.
      </p>
    </form>
  );
}
