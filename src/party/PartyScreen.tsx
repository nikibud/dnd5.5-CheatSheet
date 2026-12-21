// #/party/<partyId> — one party (F3, #32): name, join code, DM code (DMs only), who has joined,
// rename and delete, and (#35) the card table itself. DMs and players (#33's "Party table"
// button) both come here.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Screen } from '../components/Screen';
import { href } from '../router';
import { partyEnabled } from './index';
import { MAX_PARTY_CHARACTERS, MAX_PARTY_NAME, cleanPartyName, type PartyDoc } from './model';
import { PARTIES_HREF, partyIdFromHash, setFlash, takeFlash, type Flash } from './links';
import { offlineMessage, partyErrorMessage, withTimeout } from './errors';
import { usePartyClient } from './usePartyClient';
import { CopyCode } from './CopyCode';
import { PartySignal } from './SignalBanner';
import { PartyTable } from './PartyTable';
import { characterHref } from '../character/links';
import { DmControls } from './DmControls';
import { OwnHpPanel } from './OwnHpPanel';
import { FightBar } from './FightBar';
import { useFightRoster } from './useFightRoster';
import { sameSeats, type Seat } from './tableModel';
import type { PartyClient } from './index';
import { SERVER_TIMEOUT_MS } from './PartiesScreen';
import '../character/character.css';
import './party.css';
import './parties.css';

function usePartyIdFromHash(): string | null {
  const [id, setId] = useState(() => partyIdFromHash(location.hash));
  useEffect(() => {
    const onHash = () => setId(partyIdFromHash(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return id;
}

export function PartyScreen() {
  const partyId = usePartyIdFromHash();
  if (!partyEnabled || !partyId) {
    return (
      <Screen title="Party" back>
        <div class="panel">
          <p>{partyEnabled ? 'No party here.' : 'Party play is not available in this version of the app.'}</p>
        </div>
      </Screen>
    );
  }
  return <PartyLoader key={partyId} partyId={partyId} />;
}

function PartyLoader({ partyId }: { partyId: string }) {
  const conn = usePartyClient();
  if (conn.status === 'ready') return <PartyView partyId={partyId} client={conn.client} />;
  return (
    <Screen title="Party" backTo={{ href: PARTIES_HREF, label: 'Parties' }}>
      <div class="panel">
        {conn.status === 'error' ? (
          <>
            <p class="pin-error" role="alert">
              {partyErrorMessage(conn.error, 'open')}
            </p>
            <button type="button" class="btn btn-secondary" onClick={conn.retry}>
              Try again
            </button>
          </>
        ) : (
          <p class="muted">Connecting…</p>
        )}
      </div>
    </Screen>
  );
}

type PartyState = { status: 'loading' } | { status: 'ok'; party: PartyDoc } | { status: 'closed' } | { status: 'error'; message: string };

export function PartyView({ partyId, client }: { partyId: string; client: PartyClient }) {
  const { db, uid, api } = client;
  const [flash] = useState<Flash | null>(() => {
    const f = takeFlash();
    return f && f.kind !== 'deleted' && f.partyId === partyId ? f : null;
  });
  const [state, setState] = useState<PartyState>({ status: 'loading' });
  const [members, setMembers] = useState<Seat[] | null>(null);
  // #38: the members as the server has them (not just this phone's cache), for the fight order.
  const [membersConfirmed, setMembersConfirmed] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(
    () =>
      api.watchParty(
        db,
        partyId,
        ({ value }) => setState(value ? { status: 'ok', party: value } : { status: 'closed' }),
        (e) => setState({ status: 'error', message: partyErrorMessage(e, 'open') }),
      ),
    [partyId],
  );
  const canSee = state.status === 'ok';
  useEffect(() => {
    if (!canSee) return;
    // The listener also fires on metadata-only changes (pending → synced): keep the same list then,
    // so the table doesn't re-render for nothing.
    return api.watchMembers(
      db,
      partyId,
      ({ value, fromCache }) => {
        setMembers((old) => (sameSeats(old, value) ? old : value));
        setMembersConfirmed(!fromCache);
      },
      () => setMembers(null),
    );
  }, [partyId, canSee]);

  const back = { href: PARTIES_HREF, label: 'Parties' };
  // While deleting, the party vanishes from the local cache at once: keep showing it (with
  // "Deleting…") until the server answers, so an error can still be shown here.
  const lastParty = useRef<PartyDoc | null>(null);
  if (state.status === 'ok') lastParty.current = state.party;
  const party = state.status === 'ok' ? state.party : deleting ? lastParty.current : null;
  if (!party) {
    return (
      <Screen title="Party" backTo={back}>
        <div class="panel">
          {state.status === 'loading' && <p class="muted">Loading…</p>}
          {state.status === 'closed' && <p role="status">This party was closed. The characters stay on their phones.</p>}
          {state.status === 'error' && (
            <p class="pin-error" role="alert">
              {state.message}
            </p>
          )}
        </div>
      </Screen>
    );
  }

  const isDm = party.dmUids.includes(uid);
  return (
    <PartyBody
      partyId={partyId}
      party={party}
      client={client}
      isDm={isDm}
      members={members}
      membersConfirmed={membersConfirmed}
      flash={flash}
      back={back}
      onDeleting={setDeleting}
    />
  );
}

function PartyBody({
  partyId,
  party,
  client,
  isDm,
  members,
  membersConfirmed,
  flash,
  back,
  onDeleting,
}: {
  partyId: string;
  party: PartyDoc;
  client: PartyClient;
  isDm: boolean;
  members: Seat[] | null;
  membersConfirmed: boolean;
  flash: Flash | null;
  back: { href: string; label: string };
  onDeleting: (b: boolean) => void;
}) {
  const { uid } = client;
  // #38: the DM's phone keeps the turn order in step with who is at the table.
  useFightRoster(client, partyId, isDm ? party.fight : null, membersConfirmed ? members : null);
  return (
    <Screen title={party.name} backTo={isDm ? back : playerBack(members, uid)}>
      <PartySignal client={client} partyId={partyId} />
      {flash?.kind === 'created' && (
        <p class="pin-done party-flash" role="status">
          ✓ Party created. Share the join code with your players.
        </p>
      )}
      {flash?.kind === 'claimed' && (
        <p class="pin-done party-flash" role="status">
          ✓ This device is now a DM of {party.name}.
        </p>
      )}
      {isDm && <span class="badge party-dm-badge">👑 You&rsquo;re the DM</span>}

      <section class="party-table-section" aria-labelledby="party-table-heading">
        <h2 id="party-table-heading">At the table</h2>
        <p class="muted">
          {members === null ? 'Loading…' : `${members.length} of ${MAX_PARTY_CHARACTERS} characters`}
          {members && members.length > 0 && ' · tap a card for details'}
        </p>
        {members && <FightBar fight={party.fight} seats={members} uid={uid} isDm={isDm} partyId={partyId} client={client} />}
        {members && (
          <PartyTable
            seats={members}
            uid={uid}
            fight={party.fight}
            renderDm={isDm ? (seat) => <DmControls partyId={partyId} characterId={seat.id} member={seat.member} client={client} seats={members} /> : undefined}
            renderMine={(seat) => <OwnHpPanel seat={seat} partyId={partyId} client={client} />}
          />
        )}
      </section>

      <section class="panel" aria-labelledby="party-codes-heading">
        <h2 id="party-codes-heading">Codes</h2>
        <CopyCode label="Join code" code={party.joinCode} hint="Players type it on their character page › Join party." />
        {isDm && <DmCode partyId={partyId} client={client} known={flash?.kind === 'created' ? flash.dmCode : null} />}
      </section>

      {isDm && (
        <ManageParty
          partyId={partyId}
          party={party}
          client={client}
          onDeleting={onDeleting}
        />
      )}
    </Screen>
  );
}

/**
 * A player's back link: their own character's page when one of this device's characters sits at
 * the table (they came from there via Join party), otherwise Home.
 */
export function playerBack(members: Seat[] | null, uid: string): { href: string; label: string } {
  const mine = members?.find((s) => s.member.ownerUid === uid);
  return mine ? { href: characterHref(mine.id), label: mine.member.name } : { href: href('home'), label: 'Home' };
}

function DmCode({ partyId, client, known }: { partyId: string; client: PartyClient; known: string | null }) {
  const [code, setCode] = useState<string | null>(known);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (known) return;
    let alive = true;
    client.api.readDmCode(client.db, partyId).then(
      (c) => alive && (c ? setCode(c) : setError("Couldn't load the DM code.")),
      (e: unknown) => alive && setError(`Couldn't load the DM code. ${partyErrorMessage(e, 'open')}`),
    );
    return () => {
      alive = false;
    };
  }, [partyId, known]);
  if (error)
    return (
      <p class="pin-error" role="alert">
        {error}
      </p>
    );
  if (!code) return <p class="muted">Loading the DM code…</p>;
  return (
    <CopyCode
      label="DM code"
      code={code}
      hint="Keep it to yourself. On another phone or tablet, type it under Parties › I'm the DM to run this party there too."
    />
  );
}

function ManageParty({
  partyId,
  party,
  client,
  onDeleting,
}: {
  partyId: string;
  party: PartyDoc;
  client: PartyClient;
  onDeleting: (b: boolean) => void;
}) {
  const { db, api } = client;
  const [name, setName] = useState(party.name);
  const [renameMsg, setRenameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const confirmRef = useRef<HTMLHeadingElement>(null);
  // Renamed on another DM device: show the new name unless this field is being edited.
  const edited = useRef(false);
  useEffect(() => {
    if (!edited.current) setName(party.name);
  }, [party.name]);
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  const rename = () => {
    const clean = cleanPartyName(name);
    if (!clean) return setRenameMsg({ ok: false, text: 'Type a name for the party.' });
    if (clean === party.name) return setRenameMsg({ ok: true, text: 'Name saved.' });
    // Not awaited: offline, the change is kept and syncs later (the name updates here at once).
    api.renameParty(db, partyId, clean).catch((e: unknown) => setRenameMsg({ ok: false, text: partyErrorMessage(e, 'rename') }));
    setName(clean);
    edited.current = false;
    setRenameMsg({ ok: true, text: navigator.onLine ? 'Name saved.' : 'Name saved. It syncs when you have signal.' });
  };

  const remove = async () => {
    if (busy) return;
    if (!navigator.onLine) return setDeleteError(offlineMessage('delete'));
    setDeleteError(null);
    setBusy(true);
    onDeleting(true);
    try {
      await withTimeout(api.deleteParty(db, partyId), SERVER_TIMEOUT_MS);
      setFlash({ kind: 'deleted', name: party.name });
      location.hash = PARTIES_HREF;
    } catch (e) {
      onDeleting(false);
      setBusy(false);
      setDeleteError(partyErrorMessage(e, 'delete'));
    }
  };

  return (
    <section class="panel" aria-labelledby="party-manage-heading">
      <h2 id="party-manage-heading">Manage party</h2>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          rename();
        }}
      >
        <label class="field">
          <span>Party name</span>
          <input
            type="text"
            value={name}
            maxLength={MAX_PARTY_NAME}
            autocomplete="off"
            onInput={(e) => {
              edited.current = true;
              setName(e.currentTarget.value);
              setRenameMsg(null);
            }}
          />
        </label>
        {renameMsg && (
          <p class={renameMsg.ok ? 'pin-done' : 'pin-error'} role={renameMsg.ok ? 'status' : 'alert'}>
            {renameMsg.ok ? `✓ ${renameMsg.text}` : renameMsg.text}
          </p>
        )}
        <button type="submit" class="btn btn-secondary party-submit">
          Rename
        </button>
      </form>

      {!confirming ? (
        <button type="button" class="btn btn-danger party-submit party-delete" onClick={() => setConfirming(true)}>
          Delete party
        </button>
      ) : (
        <div class="delete-panel party-delete-confirm" role="group" aria-labelledby="party-delete-heading">
          <h3 id="party-delete-heading" ref={confirmRef} tabIndex={-1} class="pin-title">
            Delete {party.name}?
          </h3>
          <div class="danger-box" role="note">
            <p>
              <strong>⚠️ This can&rsquo;t be undone.</strong> Every character&rsquo;s online numbers in this party are deleted
              and the join code and DM code stop working. The characters stay on the players&rsquo; phones.
            </p>
          </div>
          {deleteError && (
            <p class="pin-error" role="alert">
              {deleteError}
            </p>
          )}
          <div class="wizard-nav">
            <button
              type="button"
              class="btn btn-secondary"
              onClick={() => {
                setConfirming(false);
                setDeleteError(null);
              }}
            >
              Cancel
            </button>
            <button type="button" class="btn btn-danger" disabled={busy} onClick={() => void remove()}>
              {busy ? 'Deleting…' : 'Yes, delete'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
