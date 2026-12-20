// Use tracking on the character page (#9): the "Uses" panel (one row per limited-use pool, Short
// and Long Rest buttons), the Use / Cast buttons on cards, and the toast with Undo.
//
// Counter UI: pips + a stepper. Tappable pips (one button per pip, D&D Beyond style) need a
// 44×44px target each, so 5+ pips no longer fit a 360px phone row and a tap on "the third pip"
// is ambiguous (spend? give back?). So the pips only *show* the count (filled = left), and two
// big buttons do the work: "Use" spends one, "+" gives one back. Pools over 12 (Lay On Hands
// up to 100 HP, Focus Points 13–20) show the number instead of pips.
import { useState } from 'preact/hooks';
import type { Card } from '../data/cardSchema.ts';
import { abilityName, cardUse, poolLabel, rechargeText, type Pool } from './resources.ts';
import type { Tracker } from './useTracker.ts';
import './resources.css';

const MAX_PIPS = 12;

export function Pips({ pool }: { pool: Pool }) {
  if (pool.max > MAX_PIPS)
    return (
      <span class="res-big" aria-hidden="true">
        {pool.left}
      </span>
    );
  return (
    <span class="res-pips" aria-hidden="true">
      {Array.from({ length: pool.max }, (_, i) => (
        <span key={i} class={`res-pip${i < pool.left ? ' is-full' : ''}`} />
      ))}
    </span>
  );
}

/** "Use" + "+" buttons. "Use" at 0 stays tappable and explains why nothing happened. */
export function Stepper({ pool, tracker, noun }: { pool: Pool; tracker: Tracker; noun: string }) {
  return (
    <span class="res-stepper">
      <button
        type="button"
        class="res-btn res-use"
        aria-disabled={pool.left <= 0}
        aria-label={`Use ${noun} (${poolLabel(pool)})`}
        onClick={() => tracker.spend(pool.key)}
      >
        Use
      </button>
      <button
        type="button"
        class="res-btn res-back"
        aria-disabled={pool.used <= 0}
        aria-label={`Give back ${noun} (${poolLabel(pool)})`}
        onClick={() => tracker.restore(pool.key)}
      >
        +
      </button>
    </span>
  );
}

function PoolRow({ pool, tracker }: { pool: Pool; tracker: Tracker }) {
  const ask = pool.askMax;
  return (
    <li class="res-row" data-pool={pool.key}>
      <span class="res-name">
        <span class="res-title">{pool.title}</span>
        {pool.unit !== pool.title && pool.unit !== 'uses' && <span class="res-unit">{pool.unit}</span>}
      </span>
      <span class="res-count">
        <Pips pool={pool} />
        <span class="res-left" aria-hidden="true">
          {pool.left}/{pool.max}
        </span>
        <span class="visually-hidden">: {poolLabel(pool)}</span>
      </span>
      <Stepper pool={pool} tracker={tracker} noun={`1 ${pool.unitOne === 'use' ? `${pool.title} use` : pool.unitOne}`} />
      {ask && (
        <span class="res-ask">
          <span class="muted">
            How many: your {abilityName(ask.ability)} modifier (min {ask.min})
          </span>
          <span class="res-ask-step">
            <button
              type="button"
              class="res-btn res-small"
              aria-label={`${pool.title}: one fewer use`}
              disabled={pool.max <= ask.min}
              onClick={() => tracker.setMax(pool.key, pool.max - 1)}
            >
              −
            </button>
            <span aria-live="polite">{pool.max}</span>
            <button type="button" class="res-btn res-small" aria-label={`${pool.title}: one more use`} onClick={() => tracker.setMax(pool.key, pool.max + 1)}>
              +
            </button>
          </span>
        </span>
      )}
    </li>
  );
}

/** What a Short Rest gives back for this character, e.g. "Focus Points, 1 Wild Shape, Pact slots". */
function shortRestText(pools: Pool[]): string {
  const parts = pools
    .filter((p) => p.shortRest > 0)
    .map((p) => (p.shortRest >= p.max ? (p.kind === 'card' ? p.unit : 'Pact Magic slots') : `${p.shortRest} ${p.unitOne}`));
  return parts.length ? `Short Rest (1 hour) gives back: ${[...new Set(parts)].join(', ')}.` : 'A Short Rest gives back none of your uses.';
}

/** `showRests` (#30): show the rest buttons even with no uses to track (a Long Rest also restores HP). */
export function ResourcePanel({ tracker, showRests = false }: { tracker: Tracker; showRests?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const cardPools = tracker.pools.filter((p) => p.kind === 'card');
  if (!tracker.pools.length && !showRests) return <UseToast tracker={tracker} />;
  return (
    <section class="panel res-panel" aria-labelledby="res-heading">
      <h2 id="res-heading" class="res-heading">
        Uses &amp; rests
      </h2>
      {cardPools.length > 0 && (
        <ul class="res-rows">
          {cardPools.map((p) => (
            <PoolRow key={p.key} pool={p} tracker={tracker} />
          ))}
        </ul>
      )}
      {tracker.pools.some((p) => p.kind !== 'card') && <p class="muted res-note">Spell slots are at the top of the Spells tab.</p>}
      <div class="res-rests">
        <button type="button" class="btn btn-secondary res-rest" onClick={() => tracker.shortRest()}>
          <span aria-hidden="true">☕ </span>Short Rest
        </button>
        <button type="button" class="btn btn-secondary res-rest" aria-expanded={confirm} onClick={() => setConfirm(true)}>
          <span aria-hidden="true">🌙 </span>Long Rest
        </button>
      </div>
      {confirm && (
        <div class="res-confirm" role="group" aria-labelledby="res-confirm-q">
          <p id="res-confirm-q">
            <strong>Take a Long Rest?</strong> 8 hours: every use and spell slot comes back{showRests && ', HP back to max, temporary HP and death saves cleared, Exhaustion −1'}.
          </p>
          <div class="res-rests">
            <button
              type="button"
              class="btn btn-primary"
              onClick={() => {
                tracker.longRest();
                setConfirm(false);
              }}
            >
              Take Long Rest
            </button>
            <button type="button" class="btn btn-secondary" onClick={() => setConfirm(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <p class="muted res-note">{shortRestText(tracker.pools)} A Long Rest (8 hours) gives back everything{showRests && ', including HP'}.</p>
      {tracker.saveError && (
        <p class="res-error" role="alert">
          {tracker.saveError}
        </p>
      )}
      <UseToast tracker={tracker} />
    </section>
  );
}

/** The Use / Cast buttons at the bottom of a card on the character page. */
export function CardUseButtons({ card, tracker }: { card: Card; tracker: Tracker }) {
  const use = cardUse(card, tracker.pools);
  if (!use) return null;
  if (card.category === 'spell') {
    if (!use.slots.length) return null;
    return (
      <div class="card-use" role="group" aria-label={`Cast ${card.name}`}>
        <span class="card-use-label">Cast with a slot:</span>
        <span class="card-use-buttons">
          {use.slots.map(({ pool, level }) => (
            <button
              key={pool.key}
              type="button"
              class="res-btn card-use-btn"
              aria-disabled={pool.left <= 0}
              aria-label={`Cast ${card.name} with a ${pool.kind === 'pact' ? 'Pact Magic' : `level ${level}`} slot (${pool.left} of ${pool.max} left)`}
              onClick={() => tracker.spend(pool.key)}
            >
              {pool.kind === 'pact' ? 'Pact' : `Lv ${level}`} <span class="card-use-left">({pool.left})</span>
            </button>
          ))}
        </span>
        {use.ritual && <span class="muted card-use-note">or as a Ritual (+10 minutes): no slot</span>}
      </div>
    );
  }
  return (
    <div class="card-use">
      {use.spends.map(({ pool, amount }) => {
        const own = pool.key === card.id;
        const cost = own ? `${pool.left} of ${pool.max} left` : `–${amount} ${amount === 1 ? pool.unitOne : pool.unit}`;
        return (
          <button
            key={pool.key}
            type="button"
            class="res-btn card-use-btn card-use-main"
            aria-disabled={pool.left < amount}
            aria-label={`Use ${card.name} (${own ? cost : `costs ${amount} ${amount === 1 ? pool.unitOne : pool.unit}, ${pool.left} left`})`}
            title={pool.left < amount ? rechargeText(pool) : undefined}
            onClick={() => tracker.spend(pool.key, amount)}
          >
            Use <span class="card-use-left">({cost})</span>
          </button>
        );
      })}
    </div>
  );
}

/** Bottom toast: what just happened, with Undo; or why a Use was refused. */
export function UseToast({ tracker }: { tracker: Tracker }) {
  const t = tracker.toast;
  return (
    <div class="use-toast-region" role="status" aria-live="polite">
      {t && (
        <div class={`use-toast use-toast--${t.kind}`} key={t.id}>
          <span class="use-toast-msg">
            {t.kind === 'hint' && <span aria-hidden="true">⚠️ </span>}
            {t.message}
          </span>
          {t.undo && (
            <button type="button" class="use-toast-btn" onClick={() => tracker.undo()}>
              Undo
            </button>
          )}
          <button type="button" class="use-toast-btn use-toast-close" aria-label="Close message" onClick={() => tracker.dismiss()}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}
