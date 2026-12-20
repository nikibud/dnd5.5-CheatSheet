// The "Party" block on an unlocked character page (F4, #33): Join party with the DM's join
// code; once joined, the party name, a Party table button and Leave party. While joined it
// listens to this character's card at the table, so when the DM removes it (or closes the
// party) the phone says so, clears the link and stops listening.
//
// No Firebase here: loadParty() fetches the SDK only when the player taps Join, or when the
// page opens for a character that is already in a party. A character with no party and a
// player who never taps Join never download it.
//
// #34 (live sync): the same watcher also feeds useNumbersSync, which writes the phone's
// changes and applies the DM's (no second listener).
import { useEffect, useRef, useState } from 'preact/hooks';
import type { CharacterRecord, PartyLink } from '../character/schema.ts';
import type { RecordChange } from '../character/useLiveRecord.ts';
import { updatePartyLink } from '../character/store.ts';
import { loadParty, partyEnabled } from './index';
import { isJoinCode, normalizeCode, JOIN_CODE_LENGTH } from './codes';
import { offlineMessage, partyErrorMessage, withTimeout } from './errors';
import { partyHref } from './links';
import { memberFromRecord } from './fromRecord';
import { useNumbersSync } from './useNumbersSync';
import { SignalBanner } from './SignalBanner';
import { TurnNotice } from './TurnNotice';
import type { Fight } from './model';
import './partyJoin.css';

/** Same wait as the Parties screen (PartiesScreen's SERVER_TIMEOUT_MS; not imported, so that screen stays out of this chunk). */
const SERVER_TIMEOUT_MS = 20000;

/** Exactly the wording of the acceptance criteria. */
export const NO_PARTY = 'No party with that code';

type Notice = { kind: 'removed' | 'closed' | 'left'; name: string };

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

export interface PartyJoinPanelProps {
  record: CharacterRecord;
  /** The page's live record (useLiveRecord): the link is shown at once and goes into Export. */
  onChange: (change: RecordChange) => void;
}

export function PartyJoinPanel(props: PartyJoinPanelProps) {
  if (!partyEnabled) return null;
  return <PartyJoin {...props} />;
}

function PartyJoin({ record, onChange }: PartyJoinPanelProps) {
  const link = record.party ?? null;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'join' | 'leave' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  // 'inflight': our own Leave is deleting the card (ignore the watcher's "gone");
  // 'maybe': it timed out and may still go through later (then it's "Left", not "Removed").
  const leaving = useRef<'no' | 'inflight' | 'maybe'>('no');
  const linkRef = useRef(link);
  linkRef.current = link;
  const sync = useNumbersSync(record, onChange);
  const [unsynced, setUnsynced] = useState(false); // #37: this card's pending writes / not yet confirmed
  const [fight, setFight] = useState<Fight | null>(null); // #38: the party's fight, from the party listener below

  const saveLink = async (next: PartyLink | null) => {
    onChange((r) => {
      const copy = { ...r };
      if (next) copy.party = next;
      else delete copy.party;
      return copy;
    });
    await updatePartyLink(record.id, next);
  };

  // While joined: notice when the card is gone (DM removed it, or closed the party).
  const partyId = link?.partyId ?? null;
  useEffect(() => {
    if (!partyId) return;
    // A new link (joined, or another character): no Leave of ours is pending for it.
    leaving.current = 'no';
    let alive = true;
    let handled = false;
    const unsubs: (() => void)[] = [];
    const stop = () => {
      unsubs.splice(0).forEach((u) => u());
      sync.detach();
    };
    const retry = () => start();

    function start() {
      loadParty().then(
        ({ db, uid, api }) => {
          if (!alive) return;
          // #34: write what changed on the phone (also offline, or before a restart).
          sync.attach({ db, uid, api });
          const gone = async () => {
            if (handled || leaving.current === 'inflight') return;
            handled = true;
            stop();
            const name = linkRef.current?.name ?? 'the party';
            const kind = leaving.current === 'maybe' ? 'left' : await api.whyGone(db, partyId!);
            leaving.current = 'no';
            if (!alive) return;
            setNotice({ kind, name });
            setConfirmLeave(false);
            setError(null);
            await saveLink(null).catch(() => undefined);
          };
          unsubs.push(
            api.watchMember(
              db,
              partyId!,
              record.id,
              // Only the server's word counts: an empty cache (offline) proves nothing.
              (snap) => {
                setUnsynced(snap.pending || snap.fromCache);
                if (snap.value === null) {
                  if (!snap.fromCache) void gone();
                } else sync.remote(snap);
              },
              (e) => e.code === 'permission-denied' && void gone(),
            ),
            api.watchParty(
              db,
              partyId!,
              ({ value, fromCache }) => {
                const current = linkRef.current;
                setFight(value?.fight ?? null);
                if (value === null && !fromCache) void gone();
                else if (value && current && value.name !== current.name) void saveLink({ ...current, name: value.name }).catch(() => undefined);
              },
              () => undefined, // the member watcher reports lost access
            ),
          );
        },
        // No signal and no sign-in yet: try again when the phone is back online.
        () => alive && window.addEventListener('online', retry, { once: true }),
      );
    }
    start();
    return () => {
      alive = false;
      setUnsynced(false);
      setFight(null);
      window.removeEventListener('online', retry);
      stop();
    };
    // Restart only for another party or character (saveLink and linkRef are read live).
  }, [partyId, record.id]);

  const join = async () => {
    const clean = normalizeCode(code);
    if (!clean) {
      setError(`Type the join code from your DM (${JOIN_CODE_LENGTH} letters and digits).`);
      return;
    }
    // A code that can't exist: same answer as an unknown one, and nothing is sent.
    if (!isJoinCode(clean)) {
      setError(NO_PARTY);
      return;
    }
    if (isOffline()) {
      setError(offlineMessage('join'));
      return;
    }
    setBusy('join');
    setError(null);
    try {
      const { db, uid, api } = await withTimeout(loadParty(), SERVER_TIMEOUT_MS);
      const { summary, numbers } = memberFromRecord(record);
      const joined = await withTimeout(api.joinWithCode(db, uid, clean, record.id, summary, numbers), SERVER_TIMEOUT_MS);
      if (!joined) {
        setError(NO_PARTY);
        return;
      }
      // synced: the numbers just written, the base for live sync (#34).
      await saveLink({ partyId: joined.partyId, name: joined.name, joinedAt: new Date().toISOString(), synced: numbers });
      setNotice(null);
      setFormOpen(false);
      setCode('');
    } catch (e) {
      setError(partyErrorMessage(e, 'join'));
    } finally {
      setBusy(null);
    }
  };

  const leave = async () => {
    if (!link) return;
    if (isOffline()) {
      setError(offlineMessage('leave'));
      return;
    }
    setBusy('leave');
    setError(null);
    leaving.current = 'inflight';
    try {
      const { db, uid, api } = await withTimeout(loadParty(), SERVER_TIMEOUT_MS);
      await withTimeout(api.leaveWithCharacter(db, uid, link.partyId, record.id), SERVER_TIMEOUT_MS);
      // leaving stays 'inflight' until the watcher stops (the link is cleared just below), so a
      // late snapshot of our own delete can't read as "Removed".
      await saveLink(null);
      setNotice({ kind: 'left', name: link.name });
      setConfirmLeave(false);
    } catch (e) {
      // Too slow: the delete may still reach the server later; then it is "Left", not "Removed".
      leaving.current = (e as { code?: string })?.code === 'deadline-exceeded' ? 'maybe' : 'no';
      setError(partyErrorMessage(e, 'leave'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section class="panel party-join" aria-labelledby="party-join-heading">
      <h2 id="party-join-heading" class="res-heading">
        Party
      </h2>
      {notice && (
        <p class={notice.kind === 'left' ? 'pin-done party-join-notice' : 'party-join-notice party-join-notice--warn'} role="status">
          {notice.kind === 'removed' && <>Removed from {notice.name}. </>}
          {notice.kind === 'closed' && <>{notice.name} was closed by the DM. </>}
          {notice.kind === 'left' && <>You left {notice.name}. </>}
          <span class="party-join-notice-rest">Your character and its numbers stay on this phone.</span>
        </p>
      )}

      {link ? (
        <>
          <SignalBanner unsynced={unsynced} />
          <TurnNotice
            fight={fight}
            characterId={record.id}
            onEndTurn={(seen) =>
              void loadParty()
                .then(({ db, api }) => api.nextTurn(db, link.partyId, seen))
                .catch(() => undefined) // the turn had already moved on: nothing to say
            }
          />
          <p class="party-join-name">
            <span class="muted">In party</span> <strong>{link.name}</strong>
          </p>
          <div class="party-join-actions">
            <a class="btn btn-primary" href={partyHref(link.partyId)}>
              Party table
            </a>
            {!confirmLeave && (
              <button type="button" class="btn btn-secondary" onClick={() => (setConfirmLeave(true), setError(null))}>
                Leave party
              </button>
            )}
          </div>
          {confirmLeave && (
            <div class="party-join-confirm" role="group" aria-labelledby="party-leave-q">
              <p id="party-leave-q">
                Leave <strong>{link.name}</strong>? Your card disappears from the table. The character and its numbers stay on
                this phone.
              </p>
              <div class="party-join-actions">
                <button type="button" class="btn btn-danger" disabled={busy === 'leave'} onClick={() => void leave()}>
                  {busy === 'leave' ? 'Leaving…' : 'Leave party'}
                </button>
                <button type="button" class="btn btn-secondary" disabled={busy === 'leave'} onClick={() => (setConfirmLeave(false), setError(null))}>
                  Stay
                </button>
              </div>
            </div>
          )}
          {error && (
            <p class="pin-error party-join-error" role="alert">
              {error}
            </p>
          )}
        </>
      ) : formOpen ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void join();
          }}
        >
          <label class="field party-join-field">
            <span>Join code</span>
            <input
              type="text"
              class="party-code-input party-join-input"
              value={code}
              maxLength={JOIN_CODE_LENGTH + 6}
              autocomplete="off"
              autocapitalize="characters"
              autocorrect="off"
              spellcheck={false}
              enterkeyhint="go"
              placeholder="ABC234"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'party-join-error' : undefined}
              onInput={(e) => setCode(e.currentTarget.value.toUpperCase())}
            />
          </label>
          {error && (
            <p id="party-join-error" class="pin-error party-join-error" role="alert">
              {error}
            </p>
          )}
          <div class="party-join-actions">
            <button type="submit" class="btn btn-primary" disabled={busy === 'join'}>
              {busy === 'join' ? 'Joining…' : 'Join'}
            </button>
            <button type="button" class="btn btn-secondary" disabled={busy === 'join'} onClick={() => (setFormOpen(false), setError(null), setCode(''))}>
              Cancel
            </button>
          </div>
          <p class="muted note party-join-help">
            Your DM sees your name, species, class, level, HP, conditions, spell slots and uses. Never your PIN, spells or
            inventory.
          </p>
        </form>
      ) : (
        <>
          <p class="party-join-intro">Playing with a DM? Join their party table with the join code.</p>
          <button type="button" class="btn btn-primary party-join-open" onClick={() => (setFormOpen(true), setNotice(null))}>
            Join party
          </button>
        </>
      )}
    </section>
  );
}
