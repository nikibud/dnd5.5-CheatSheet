// Spell slot counters at the top of the Spells tab (#8). `used` comes from record.resources
// ("slots:<level>" / "pact-slots"). With `onUse` / `onReturn` (#9) each row gets a big "Use"
// button that spends a slot and a "+" that gives one back (Arcane Recovery, a mistaken tap).
// #50: after a card's Use a row still shows the old count until the page has scrolled back to it
// (feedback/heldCounter.ts); its buttons and screen-reader text use the real count.
import { useHeldCounters } from '../feedback/heldCounter.ts';

export interface SlotRow {
  level: number;
  count: number;
  /** Spent slots (#9). */
  used?: number;
}

/** "Level 1 ●●●○ 3 of 4 left" for each slot level. */
export function SlotPips(props: { slots: SlotRow[]; pact?: boolean; onUse?: (level: number) => void; onReturn?: (level: number) => void }) {
  const held = useHeldCounters();
  if (!props.slots.length) return null;
  const { onUse, onReturn } = props;
  return (
    <section class="panel slots" aria-labelledby="slots-heading">
      <h2 id="slots-heading" class="slots-title">
        {props.pact ? 'Pact Magic slots' : 'Spell slots'}
      </h2>
      <ul class="slot-rows">
        {props.slots.map((s) => {
          const used = Math.min(s.used ?? 0, s.count);
          const left = s.count - used;
          const shownLeft = s.count - Math.min(held(props.pact ? 'pact-slots' : `slots:${s.level}`, used), s.count);
          const what = props.pact ? 'Pact Magic slot' : `level ${s.level} slot`;
          return (
            <li key={s.level} class={`slot-row${onUse ? ' slot-row--track' : ''}`} data-level={s.level}>
              <span class="slot-level">Level {s.level}</span>
              <span class="slot-pips" aria-hidden="true">
                {Array.from({ length: s.count }, (_, i) => (
                  <span key={i} class={`slot-pip${i < shownLeft ? ' is-full' : ''}`} />
                ))}
              </span>
              {shownLeft === left ? (
                <span class="slot-left">
                  {left} of {s.count}
                  <span class="visually-hidden"> level {s.level} slots left</span>
                </span>
              ) : (
                <span class="slot-left">
                  <span aria-hidden="true">
                    {shownLeft} of {s.count}
                  </span>
                  <span class="visually-hidden">
                    {left} of {s.count} level {s.level} slots left
                  </span>
                </span>
              )}
              {onUse && (
                <span class="res-stepper">
                  <button
                    type="button"
                    class="res-btn res-use"
                    aria-disabled={left <= 0}
                    aria-label={`Use a ${what} (${left} of ${s.count} left)`}
                    onClick={() => onUse(s.level)}
                  >
                    Use
                  </button>
                  {onReturn && (
                    <button
                      type="button"
                      class="res-btn res-back"
                      aria-disabled={used <= 0}
                      aria-label={`Give back a ${what}`}
                      onClick={() => onReturn(s.level)}
                    >
                      +
                    </button>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {props.pact && <p class="muted note">Pact slots come back on a Short Rest.</p>}
      {!props.pact && onUse && <p class="muted note">Spell slots come back on a Long Rest.</p>}
    </section>
  );
}
