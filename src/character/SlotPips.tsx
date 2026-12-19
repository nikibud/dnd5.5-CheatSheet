// Spell slot counters at the top of the Spells tab (#8). Read-only for now: `used` defaults to 0
// and there is no button yet. Use tracking (#9) passes `used` (from record.resources
// "slots:<level>" / "pact-slots") and can wrap each row in a button.

export interface SlotRow {
  level: number;
  count: number;
  /** Spent slots (#9). */
  used?: number;
}

/** "Level 1 ●●●○ 3 of 4 left" for each slot level. */
export function SlotPips(props: { slots: SlotRow[]; pact?: boolean }) {
  if (!props.slots.length) return null;
  return (
    <section class="panel slots" aria-labelledby="slots-heading">
      <h2 id="slots-heading" class="slots-title">
        {props.pact ? 'Pact Magic slots' : 'Spell slots'}
      </h2>
      <ul class="slot-rows">
        {props.slots.map((s) => {
          const used = Math.min(s.used ?? 0, s.count);
          const left = s.count - used;
          return (
            <li key={s.level} class="slot-row" data-level={s.level}>
              <span class="slot-level">Level {s.level}</span>
              <span class="slot-pips" aria-hidden="true">
                {Array.from({ length: s.count }, (_, i) => (
                  <span key={i} class={`slot-pip${i < left ? ' is-full' : ''}`} />
                ))}
              </span>
              <span class="slot-left">
                {left} of {s.count}
                <span class="visually-hidden"> level {s.level} slots left</span>
              </span>
            </li>
          );
        })}
      </ul>
      {props.pact && <p class="muted note">Pact slots come back on a Short Rest.</p>}
    </section>
  );
}
