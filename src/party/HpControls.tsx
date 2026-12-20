// #35 (user request on PR 45): Damage / Heal / Temp HP at the party table, in a card's details.
// Same look and pattern as the character page's HP block (#30's HealthPanel: one number box and
// three buttons, death save pips at 0 HP), same rules (hpActions.ts → hp.ts). It only reports
// what to change: the caller writes it (the player's own card: OwnHpPanel; the DM's tools, #36,
// can use it as is). A status line says what happened, with Undo.
import { useRef, useState } from 'preact/hooks';
import { showsDeathSaves, type DeathSaves, type Health } from '../character/hp.ts';
import { parseAmount } from '../character/HealthPanel';
import { clearTemp, deathSaveChange, hpChange, type HpAction, type HpOutcome } from './hpActions.ts';
import '../character/resources.css';

export interface HpControlsProps {
  /** The card's health right now (from the table, so it updates live). */
  health: Health;
  /** For unique ids when there is more than one on a screen. */
  idPrefix: string;
  /** Write `next`. Rejects when it is refused; the message is shown then. */
  onChange: (next: Health, before: Health) => Promise<void>;
  /** The group's heading (#36: the DM's tools name the character). */
  heading?: string;
  /** Shown instead of the controls while the max HP isn't set. */
  noMax?: string;
}

type Status = { kind: 'done'; text: string; undo: Health } | { kind: 'hint' | 'error'; text: string } | null;

const ACTIONS: { action: HpAction; label: string; cls: string; what: string }[] = [
  { action: 'damage', label: 'Damage', cls: 'hp-damage', what: 'the damage' },
  { action: 'heal', label: 'Heal', cls: 'hp-heal', what: 'the healing' },
  { action: 'temp', label: 'Temp HP', cls: 'hp-tempbtn', what: 'the temporary HP' },
];

export function HpControls({ health, idPrefix, onChange, heading = 'Change your HP', noMax = 'Set the max HP on the character page first.' }: HpControlsProps) {
  const [amount, setAmount] = useState('');
  const [status, setStatus] = useState<Status>(null);
  // Quick taps: the next one starts from the last change even before the table shows it.
  const current = useRef(health);
  const lastSeen = useRef(health);
  if (lastSeen.current !== health) current.current = lastSeen.current = health;
  const amountId = `${idPrefix}-amount`;
  const statusId = `${idPrefix}-status`;

  const commit = (next: Health, message: string, undoTo: Health) => {
    const before = current.current;
    current.current = next;
    setStatus({ kind: 'done', text: message, undo: undoTo });
    onChange(next, before).catch((e: unknown) => {
      current.current = lastSeen.current;
      setStatus({ kind: 'error', text: `Not saved: ${e instanceof Error && e.message ? e.message : 'the table refused the change.'}` });
    });
  };

  const apply = (o: HpOutcome) => {
    if ('hint' in o) setStatus({ kind: 'hint', text: o.hint });
    else commit(o.next, o.message, current.current);
  };

  const run = (action: HpAction, what: string) => {
    const n = parseAmount(amount);
    if (n === undefined) {
      setStatus({ kind: 'hint', text: `Type ${what} as a whole number first.` });
      return;
    }
    setAmount('');
    apply(hpChange(current.current, action, n));
  };

  const h = health;
  return (
    <div class="ptable-hpctl" role="group" aria-labelledby={`${idPrefix}-h`}>
      <h3 id={`${idPrefix}-h`} class="ptable-hpctl-h">
        {heading}
      </h3>
      {h.maxHp === null ? (
        <p class="muted">{noMax}</p>
      ) : (
        <>
          <label for={amountId} class="hp-entry-label">
            Amount of HP
          </label>
          <div class="hp-entry">
            <input
              id={amountId}
              class="hp-input"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              enterKeyHint="done"
              maxLength={4}
              value={amount}
              aria-describedby={status ? statusId : undefined}
              onInput={(e) => setAmount((e.currentTarget as HTMLInputElement).value)}
            />
            {ACTIONS.map((a) => (
              <button key={a.action} type="button" class={`res-btn hp-act ${a.cls}`} onClick={() => run(a.action, a.what)}>
                {a.label}
              </button>
            ))}
          </div>
          {h.tempHp > 0 && (
            <button type="button" class="link-button ptable-hpctl-clear" onClick={() => apply(clearTemp(current.current))}>
              Remove {h.tempHp} temporary HP
            </button>
          )}
          {showsDeathSaves(h) && (
            <div class="ds ptable-hpctl-ds" role="group" aria-labelledby={`${idPrefix}-ds`}>
              <h4 id={`${idPrefix}-ds`} class="ds-heading">
                Death Saving Throws
              </h4>
              <SaveRow kind="successes" count={h.deathSaves.successes} onSet={(n) => apply(deathSaveChange(current.current, 'successes', n))} />
              <SaveRow kind="failures" count={h.deathSaves.failures} onSet={(n) => apply(deathSaveChange(current.current, 'failures', n))} />
            </div>
          )}
        </>
      )}
      <p id={statusId} class={`ptable-hpctl-status ptable-hpctl-status--${status?.kind ?? 'none'}`} role="status">
        {status && (
          <>
            {status.kind === 'done' && <span aria-hidden="true">✓ </span>}
            {status.text}
            {status.kind === 'done' && (
              <button
                type="button"
                class="link-button ptable-hpctl-undo"
                onClick={() => {
                  commit(status.undo, 'Undone.', current.current);
                  setStatus({ kind: 'hint', text: 'Undone.' });
                }}
              >
                Undo
              </button>
            )}
          </>
        )}
      </p>
    </div>
  );
}

/** Three pips per row, like the character page; tapping pip n sets the count to n (or n−1 on the last filled one). */
function SaveRow({ kind, count, onSet }: { kind: keyof DeathSaves; count: number; onSet: (n: number) => void }) {
  const label = kind === 'successes' ? 'Successes' : 'Failures';
  const one = kind === 'successes' ? 'Success' : 'Failure';
  return (
    <div class={`ds-row ds-row--${kind}`} role="group" aria-label={`Death save ${label.toLowerCase()}: ${count} of 3`}>
      <span class="ds-label" aria-hidden="true">
        {label}
      </span>
      <span class="ds-pips">
        {[0, 1, 2].map((i) => (
          <button
            key={i}
            type="button"
            class={`ds-pip${i < count ? ' is-on' : ''}`}
            aria-pressed={i < count}
            aria-label={`${one} ${i + 1}`}
            onClick={() => onSet(i < count ? i : i + 1)}
          >
            <span aria-hidden="true">{i < count ? (kind === 'successes' ? '✓' : '✕') : ''}</span>
          </button>
        ))}
      </span>
    </div>
  );
}
