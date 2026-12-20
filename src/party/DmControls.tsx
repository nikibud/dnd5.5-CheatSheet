// #36 (F7) The DM's tools in a card's details on the party table. Only rendered for a DM of the
// party (PartyScreen passes renderDm only when isDm, and firestore.rules refuse a player's write
// to another character). The DM can:
// - deal damage, heal, set / remove temp HP and tick death saves (HpControls + hpActions.ts:
//   the same 2024 rules as the character page, temp HP first, 0–max);
// - add / remove conditions and change the Exhaustion level (0–6);
// - use / give back spell slots (max from the class table) and uses (see dmActions.ts);
// - remove the character from the party, after a confirmation dialog.
// Every change is written with tableWrite.ts (only the changed units, as a DM: own=false). The
// player's phone gets it through #34's sync engine, which applies it to the character page and
// saves it in IndexedDB; a removed player's phone shows "Removed from <party>" (#33).
import { useEffect, useRef, useState } from 'preact/hooks';
import { CONDITIONS, EXHAUSTION_INFO, MAX_EXHAUSTION, type ConditionId } from '../character/hp';
import { useRulesData } from '../character/useRulesData';
import type { PartyClient } from './index';
import { cleanNumbers, type MemberDoc, type MemberNumbers } from './model';
import { memberHealth, type Seat } from './tableModel';
import { numbersWithHealth } from './hpActions';
import { writeTableNumbers } from './tableWrite';
import { dmSlotRows, dmUseRows, removeDeviceFor, withCondition, withExhaustion, withSlotSpent, withUseSpent } from './dmActions';
import { offlineMessage, partyErrorMessage, withTimeout } from './errors';
import { SERVER_TIMEOUT_MS } from './PartiesScreen';
import { HpControls } from './HpControls';
import '../character/health.css';
import './dmControls.css';

export interface DmControlsProps {
  partyId: string;
  characterId: string;
  member: MemberDoc;
  client: PartyClient;
  /** Everyone at the table: removing a character also removes its phone when it has no other one there. */
  seats?: Seat[];
}

type Status = { kind: 'done' | 'error'; text: string } | null;

export function DmControls({ partyId, characterId, member, client, seats = [] }: DmControlsProps) {
  const rules = useRulesData();
  const data = rules.status === 'ready' ? rules.value : null;
  const [status, setStatus] = useState<Status>(null);
  const [confirming, setConfirming] = useState(false);
  const removeBtn = useRef<HTMLButtonElement>(null);

  // Quick taps: the next change starts from the last one even before the table shows it.
  const live = cleanNumbers(member);
  const current = useRef<MemberNumbers>(live);
  const lastSeen = useRef<MemberDoc>(member);
  if (lastSeen.current !== member) {
    lastSeen.current = member;
    current.current = live;
  }
  const n = current.current;
  const name = member.name;
  const id = `dm-${characterId}`;

  const write = (before: MemberNumbers, after: MemberNumbers) =>
    writeTableNumbers(client, partyId, characterId, before, after, { own: false });

  const change = (after: MemberNumbers, message: string) => {
    const before = current.current;
    current.current = after;
    setStatus({ kind: 'done', text: message });
    write(before, after).catch((e: unknown) => {
      current.current = cleanNumbers(lastSeen.current);
      setStatus({ kind: 'error', text: `Not saved: ${e instanceof Error && e.message ? e.message : 'the table refused the change.'}` });
    });
  };

  const health = memberHealth(n);
  const slots = dmSlotRows({ ...member, ...n }, data);
  const uses = dmUseRows({ ...member, ...n }, data);

  return (
    <section class="ptable-dm dmc" aria-labelledby="ptable-dm-heading" data-dm-controls>
      <h3 id="ptable-dm-heading">DM tools</h3>
      <p class="muted dmc-note">Only you see this. Every change shows on {name}&rsquo;s phone too.</p>

      <HpControls
        health={memberHealth(member)}
        idPrefix={id}
        heading={`HP of ${name}`}
        noMax={`${name} has no max HP yet: the player sets it on the character page.`}
        onChange={(next, before) => {
          const now = cleanNumbers(lastSeen.current);
          return write(numbersWithHealth(now, before), numbersWithHealth(now, next));
        }}
      />

      <div class="dmc-group" role="group" aria-labelledby={`${id}-cond`}>
        <h4 id={`${id}-cond`}>Conditions</h4>
        <div class="cond-grid">
          {CONDITIONS.map((c) => {
            const on = health.conditions.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                class={`cond-chip${on ? ' is-on' : ''}`}
                aria-pressed={on}
                title={c.summary}
                onClick={() => change(withCondition(current.current, c.id as ConditionId, !on), `${c.name} ${on ? 'removed' : 'added'}.`)}
              >
                <span class="cond-icon" aria-hidden="true">
                  {c.icon}
                </span>
                {c.name}
              </button>
            );
          })}
        </div>
        <div class="dmc-row" role="group" aria-labelledby={`${id}-exh`}>
          <span class="dmc-row-name" id={`${id}-exh`}>
            <span aria-hidden="true">{EXHAUSTION_INFO.icon} </span>Exhaustion
          </span>
          <span class="dmc-row-count" aria-live="polite">
            Level {health.exhaustion} of {MAX_EXHAUSTION}
          </span>
          <span class="dmc-row-btns">
            <button
              type="button"
              class="res-btn res-small"
              aria-label="Exhaustion: one level less"
              disabled={health.exhaustion <= 0}
              onClick={() => change(withExhaustion(current.current, health.exhaustion - 1), `Exhaustion ${health.exhaustion - 1}.`)}
            >
              −
            </button>
            <button
              type="button"
              class="res-btn res-small"
              aria-label="Exhaustion: one level more"
              disabled={health.exhaustion >= MAX_EXHAUSTION}
              onClick={() => {
                const lvl = health.exhaustion + 1;
                change(withExhaustion(current.current, lvl), lvl >= MAX_EXHAUSTION ? `Exhaustion ${lvl}: the character dies.` : `Exhaustion ${lvl}.`);
              }}
            >
              +
            </button>
          </span>
        </div>
        <p class="muted dmc-help">{EXHAUSTION_INFO.summary}</p>
      </div>

      {slots.length > 0 && (
        <div class="dmc-group" role="group" aria-labelledby={`${id}-slots`}>
          <h4 id={`${id}-slots`}>Spell slots</h4>
          {slots.map((s) => {
            const left = s.total === null ? null : s.total - Math.min(s.used, s.total);
            const what = s.key === 'pact' ? 'Pact slot' : `level ${s.key} slot`;
            return (
              <CountRow
                key={s.key}
                name={s.label}
                count={left === null ? `${s.used} used` : `${left} of ${s.total} left`}
                useLabel={`Use a ${what}`}
                backLabel={`Give back a ${what}`}
                canUse={left === null || left > 0}
                canBack={s.used > 0}
                onUse={() => change(withSlotSpent(current.current, s.key, s.used + 1, s.total), `Used a ${what}.`)}
                onBack={() => change(withSlotSpent(current.current, s.key, s.used - 1, s.total), `Gave back a ${what}.`)}
              />
            );
          })}
        </div>
      )}

      {uses.length > 0 && (
        <div class="dmc-group" role="group" aria-labelledby={`${id}-uses`}>
          <h4 id={`${id}-uses`}>Uses</h4>
          {uses.map((u) => {
            const left = u.max === null ? null : u.max - Math.min(u.used, u.max);
            return (
              <CountRow
                key={u.id}
                name={u.name}
                count={left === null ? `${u.used} used` : `${left} of ${u.max} left`}
                useLabel={`Use one of ${u.name}`}
                backLabel={`Give back one of ${u.name}`}
                canUse={left === null || left > 0}
                canBack={u.used > 0}
                onUse={() => change(withUseSpent(current.current, u.id, u.used + 1, u.max), `${u.name}: used one.`)}
                onBack={() => change(withUseSpent(current.current, u.id, u.used - 1, u.max), `${u.name}: gave one back.`)}
              />
            );
          })}
          {uses.some((u) => u.max === null) && <p class="muted dmc-help">“Used” only: the maximum is on the player&rsquo;s phone.</p>}
        </div>
      )}

      <p class={`dmc-status dmc-status--${status?.kind ?? 'none'}`} role="status">
        {status && (status.kind === 'done' ? `✓ ${status.text}` : status.text)}
      </p>

      <button type="button" ref={removeBtn} class="btn btn-danger dmc-remove" onClick={() => setConfirming(true)}>
        Remove {name} from the party
      </button>
      {confirming && (
        <ConfirmRemove
          name={name}
          onCancel={() => {
            setConfirming(false);
            requestAnimationFrame(() => removeBtn.current?.focus());
          }}
          onConfirm={() => withTimeout(client.api.removeMember(client.db, partyId, characterId, removeDeviceFor(seats, characterId)), SERVER_TIMEOUT_MS)}
        />
      )}
    </section>
  );
}

function CountRow(p: {
  name: string;
  count: string;
  useLabel: string;
  backLabel: string;
  canUse: boolean;
  canBack: boolean;
  onUse: () => void;
  onBack: () => void;
}) {
  return (
    <div class="dmc-row">
      <span class="dmc-row-name">{p.name}</span>
      <span class="dmc-row-count">{p.count}</span>
      <span class="dmc-row-btns">
        <button type="button" class="res-btn res-use dmc-use" aria-label={`${p.useLabel} (${p.count})`} disabled={!p.canUse} onClick={p.onUse}>
          Use
        </button>
        <button type="button" class="res-btn res-back dmc-back" aria-label={`${p.backLabel} (${p.count})`} disabled={!p.canBack} onClick={p.onBack}>
          +
        </button>
      </span>
    </div>
  );
}

/**
 * "Remove <name>?" as a modal alert dialog on top of the details sheet (native <dialog> with
 * showModal(): focus stays inside, Esc cancels, the sheet below is inert). Focus starts on
 * Cancel, the safe choice (WAI-ARIA APG, alert dialog / modal dialog pattern).
 */
function ConfirmRemove({ name, onCancel, onConfirm }: { name: string; onCancel: () => void; onConfirm: () => Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (typeof d.showModal === 'function') {
      if (!d.open) d.showModal();
    } else d.setAttribute('open', '');
    cancelRef.current?.focus();
    return () => {
      if (typeof d.close === 'function' && d.open) d.close();
    };
  }, []);

  const confirm = async () => {
    if (busy) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return setError(offlineMessage('remove'));
    setError(null);
    setBusy(true);
    try {
      await onConfirm();
      // The card leaves the table; the details sheet then says so. Nothing else to do here.
    } catch (e) {
      setBusy(false);
      setError(partyErrorMessage(e, 'remove'));
    }
  };

  return (
    <dialog
      ref={ref}
      class="dmc-confirm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="dmc-confirm-title"
      aria-describedby="dmc-confirm-text"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!busy) onCancel();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <h2 id="dmc-confirm-title" class="dmc-confirm-title">
        Remove {name}?
      </h2>
      <div id="dmc-confirm-text" class="danger-box">
        <p>
          {name}&rsquo;s card and numbers are deleted from this party. The character stays on the player&rsquo;s phone, which
          says it was removed. The player can join again with the join code.
        </p>
      </div>
      {error && (
        <p class="pin-error" role="alert">
          {error}
        </p>
      )}
      <div class="wizard-nav">
        <button type="button" ref={cancelRef} class="btn btn-secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" class="btn btn-danger" disabled={busy} onClick={() => void confirm()}>
          {busy ? 'Removing…' : 'Yes, remove'}
        </button>
      </div>
    </dialog>
  );
}
