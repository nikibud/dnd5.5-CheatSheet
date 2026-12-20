// #38 (F9) Fight mode on the party table. Above the table:
// - no fight: the DM's **Start fight** button opens the order dialog (everyone at the table plus
//   the DM spot for monsters and NPCs, a number each: 1 goes first);
// - in a fight, on every phone: the round, whose turn it is (in words, announced politely to
//   screen readers) and the order 1, 2, 3…; the DM gets **Next turn**, **Change order** and
//   **End fight**, the player whose turn it is gets **End my turn**.
// Turn writes are never awaited (offline they are queued). If someone else moved the turn on
// first, the rules refuse the write (the turn counter must go up by exactly one) and Firestore
// rolls it back: that is expected, so it is ignored quietly. See api.nextTurn.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { PartyClient } from './index';
import { DM_SPOT, currentTurnId, orderDraft, orderProblem, type Fight } from './model';
import { turnText, type Seat } from './tableModel';
import './fight.css';

export const DM_SPOT_NAME = 'DM';
export const DM_SPOT_HINT = 'monsters and NPCs';

/** Display name for an entry of the order. */
export function entryName(id: string, seats: Seat[]): string {
  if (id === DM_SPOT) return DM_SPOT_NAME;
  return seats.find((s) => s.id === id)?.member.name ?? '…';
}

/** The words for the current turn on this phone: "Your turn", "DM’s turn", "Boris’s turn". */
export function turnWords(fight: Fight, seats: Seat[], uid: string): string {
  const id = currentTurnId(fight);
  if (!id) return '';
  if (id === DM_SPOT) return turnText(DM_SPOT_NAME, false);
  const seat = seats.find((s) => s.id === id);
  if (!seat) return 'Waiting for the DM to update the order';
  return turnText(seat.member.name, seat.member.ownerUid === uid);
}

/** Ignore a refused turn write (someone else was first) — and any other failure: the table shows the truth. */
const quiet = (p: Promise<unknown>) => void p.catch(() => undefined);

export interface FightBarProps {
  fight: Fight | null;
  seats: Seat[];
  uid: string;
  isDm: boolean;
  partyId: string;
  client: PartyClient;
}

export function FightBar({ fight, seats, uid, isDm, partyId, client }: FightBarProps) {
  const { db, api } = client;
  const [dialog, setDialog] = useState<'start' | 'reorder' | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startBtn = useRef<HTMLButtonElement>(null);
  const reorderBtn = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirmEnd) confirmRef.current?.focus();
  }, [confirmEnd]);
  // Ended (here or on another DM phone): drop a pending confirmation.
  useEffect(() => {
    if (!fight) setConfirmEnd(false);
  }, [!fight]);

  const closeDialog = () => {
    const which = dialog;
    setDialog(null);
    requestAnimationFrame(() => (which === 'start' ? startBtn : reorderBtn).current?.focus());
  };

  const write = (p: Promise<void>) => {
    setError(null);
    p.catch((e: unknown) => {
      if ((e as { code?: string })?.code !== 'permission-denied') setError("Couldn't save the fight. Check the signal and try again.");
    });
  };

  const dialogEl = dialog && (
    <OrderDialog
      mode={dialog}
      seats={seats}
      fight={fight}
      onCancel={closeDialog}
      onSave={(entries) => {
        if (dialog === 'start') write(api.startFight(db, partyId, entries));
        else if (fight) write(api.reorder(db, partyId, fight, entries));
        closeDialog();
      }}
    />
  );

  if (!fight) {
    if (!isDm) return null;
    return (
      <div class="fight-bar fight-bar--idle">
        <button type="button" ref={startBtn} class="btn btn-primary fight-start" disabled={seats.length === 0} onClick={() => setDialog('start')}>
          ⚔️ Start fight
        </button>
        {seats.length === 0 && <p class="muted fight-note">A fight starts once someone has joined.</p>}
        {error && (
          <p class="pin-error" role="alert">
            {error}
          </p>
        )}
        {dialogEl}
      </div>
    );
  }

  const current = currentTurnId(fight);
  const currentSeat = seats.find((s) => s.id === current);
  const myTurn = !!currentSeat && currentSeat.member.ownerUid === uid;
  const words = turnWords(fight, seats, uid);

  return (
    <section class={`fight-bar${myTurn ? ' fight-bar--mine' : ''}`} aria-labelledby="fight-heading">
      <div class="fight-head">
        <h3 id="fight-heading" class="fight-title">
          <span aria-hidden="true">⚔️ </span>Fight
        </h3>
        <span class="fight-round">Round {fight.round}</span>
      </div>
      <p class="fight-now" role="status">
        {words}
      </p>
      <ol class="fight-order" aria-label="Turn order">
        {fight.order.map((e, i) => {
          const name = entryName(e.id, seats);
          const now = i === fight.currentIndex;
          return (
            <li key={e.id} class={now ? 'fight-entry fight-entry--now' : 'fight-entry'} aria-current={now ? 'step' : undefined}>
              <span class="fight-entry-no" aria-hidden="true">
                {e.position}
              </span>
              <span class="fight-entry-name">{name}</span>
            </li>
          );
        })}
      </ol>
      <div class="fight-actions">
        {myTurn && !isDm && (
          <button type="button" class="btn btn-primary fight-end-turn" onClick={() => quiet(api.nextTurn(db, partyId, fight))}>
            End my turn
          </button>
        )}
        {isDm && (
          <>
            <button type="button" class="btn btn-primary fight-next" onClick={() => quiet(api.nextTurn(db, partyId, fight))}>
              Next turn
            </button>
            <button type="button" ref={reorderBtn} class="btn btn-secondary" onClick={() => setDialog('reorder')}>
              Change order
            </button>
            {!confirmEnd && (
              <button type="button" class="btn btn-danger" onClick={() => setConfirmEnd(true)}>
                End fight
              </button>
            )}
          </>
        )}
      </div>
      {isDm && confirmEnd && (
        <div class="fight-confirm" role="group" aria-labelledby="fight-end-q">
          <p id="fight-end-q">End the fight for everyone? The order and the highlight go away.</p>
          <div class="fight-actions">
            <button
              type="button"
              ref={confirmRef}
              class="btn btn-danger"
              onClick={() => {
                setConfirmEnd(false);
                write(api.endFight(db, partyId));
              }}
            >
              Yes, end fight
            </button>
            <button type="button" class="btn btn-secondary" onClick={() => setConfirmEnd(false)}>
              Keep fighting
            </button>
          </div>
        </div>
      )}
      {error && (
        <p class="pin-error" role="alert">
          {error}
        </p>
      )}
      {dialogEl}
    </section>
  );
}

const parseNumber = (s: string): number | null => (/^\d{1,3}$/.test(s.trim()) ? Number(s.trim()) : null);

/**
 * The order dialog: one number box per character plus the DM spot. Start (or Save) stays off
 * until every box has a different whole number ≥ 1; two the same are marked and named.
 */
export function OrderDialog({
  mode,
  seats,
  fight,
  onCancel,
  onSave,
}: {
  mode: 'start' | 'reorder';
  seats: Seat[];
  fight: Fight | null;
  onCancel: () => void;
  onSave: (entries: { id: string; position: number }[]) => void;
}) {
  const ids = [...seats.map((s) => s.id), DM_SPOT];
  const [text, setText] = useState<Record<string, string>>(() => {
    const draft = orderDraft(mode === 'reorder' ? fight : null, ids);
    return Object.fromEntries(ids.map((id) => [id, draft[id] === null ? '' : String(draft[id])]));
  });
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (typeof d.showModal === 'function') {
      if (!d.open) d.showModal();
    } else d.setAttribute('open', '');
    d.querySelector<HTMLInputElement>('input')?.focus();
    return () => {
      if (typeof d.close === 'function' && d.open) d.close();
    };
  }, []);

  const entries = ids.map((id) => ({ id, position: parseNumber(text[id] ?? '') }));
  const problem = orderProblem(entries);
  const counts = new Map<number, number>();
  for (const e of entries) if (e.position !== null) counts.set(e.position, (counts.get(e.position) ?? 0) + 1);
  const dupe = (id: string) => {
    const n = parseNumber(text[id] ?? '');
    return n !== null && (counts.get(n) ?? 0) > 1;
  };
  const hasDupes = ids.some(dupe);
  const badText = ids.some((id) => (text[id] ?? '').trim() !== '' && (parseNumber(text[id]) ?? 0) < 1);
  const title = mode === 'start' ? 'Start fight' : 'Change order';

  return (
    <dialog
      ref={ref}
      class="ptable-sheet fight-dialog"
      aria-labelledby="fight-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem) onSave(entries.map((x) => ({ id: x.id, position: x.position! })));
        }}
      >
        <header class="ptable-sheet-head">
          <h2 id="fight-dialog-title">{title}</h2>
          <button type="button" class="ptable-close" aria-label="Close" onClick={onCancel}>
            ✕
          </button>
        </header>
        <div class="ptable-sheet-body">
          <p class="fight-dialog-help" id="fight-dialog-help">
            Type a number for each to set the order of play: 1 goes first, then 2, and so on.
          </p>
          <ul class="fight-dialog-list">
            {ids.map((id) => {
              const bad = dupe(id) || ((text[id] ?? '').trim() !== '' && (parseNumber(text[id]) ?? 0) < 1);
              const name = entryName(id, seats);
              return (
                <li key={id} class="fight-dialog-row">
                  <label for={`fight-no-${id}`} class="fight-dialog-name">
                    {name}
                    {id === DM_SPOT && <small class="muted"> ({DM_SPOT_HINT})</small>}
                  </label>
                  <input
                    id={`fight-no-${id}`}
                    class="fight-dialog-input"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={3}
                    autocomplete="off"
                    enterkeyhint="next"
                    value={text[id] ?? ''}
                    aria-invalid={bad ? true : undefined}
                    aria-describedby="fight-dialog-problem"
                    onInput={(e) => {
                      const v = e.currentTarget.value.replace(/[^\d]/g, '');
                      setText((t) => ({ ...t, [id]: v }));
                    }}
                  />
                </li>
              );
            })}
          </ul>
          <p
            id="fight-dialog-problem"
            class={hasDupes || badText ? 'pin-error fight-dialog-problem' : 'muted fight-dialog-problem'}
            role={hasDupes || badText ? 'alert' : undefined}
          >
            {problem ? (badText && !hasDupes ? 'Use whole numbers from 1 up (1 goes first).' : problem) : 'Ready: everyone has a number.'}
          </p>
          <div class="fight-actions">
            <button type="submit" class="btn btn-primary" disabled={!!problem}>
              {mode === 'start' ? 'Start fight' : 'Save order'}
            </button>
            <button type="button" class="btn btn-secondary" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
