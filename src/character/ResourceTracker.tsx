// Use tracking on the character page (#9): the "Uses" panel (one row per limited-use pool, Short
// and Long Rest buttons), the Use / Cast buttons on cards, and the toast with Undo. Spell cards
// (#48): one Use that spends the lowest free slot, a "Higher" upcast row, Cast for cantrips.
//
// Counter UI: pips + a stepper. Tappable pips (one button per pip, D&D Beyond style) need a
// 44×44px target each, so 5+ pips no longer fit a 360px phone row and a tap on "the third pip"
// is ambiguous (spend? give back?). So the pips only *show* the count (filled = left), and two
// big buttons do the work: "Use" spends one, "+" gives one back. Pools over 12 (Lay On Hands
// up to 100 HP, Focus Points 13–20) show the number instead of pips.
import { useId, useRef, useState } from 'preact/hooks';
import type { Card } from '../data/cardSchema.ts';
import {
  abilityName,
  cantripMessage,
  cardUse,
  castMessage,
  findPool,
  freeCastKey,
  noSlotsText,
  poolLabel,
  rechargeText,
  slotName,
  spellUse,
  type Pool,
  type SlotChoice,
  type SpellUse,
} from './resources.ts';
import type { Tracker } from './useTracker.ts';
import { playCardUse } from '../feedback/cardFeedback.ts';
import { useHeldCounters } from '../feedback/heldCounter.ts';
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
  // #50: right after a card's Use the row still shows the old count until the page has scrolled
  // back to it (feedback/heldCounter.ts); the spend itself, the buttons and the screen-reader text
  // use the real pool.
  const shownUsed = useHeldCounters()(pool.key, pool.used);
  const shown = shownUsed === pool.used ? pool : { ...pool, used: shownUsed, left: pool.max - shownUsed };
  const ask = pool.askMax;
  return (
    <li class="res-row" data-pool={pool.key}>
      <span class="res-name">
        <span class="res-title">{pool.title}</span>
        {pool.unit !== pool.title && pool.unit !== 'uses' && <span class="res-unit">{pool.unit}</span>}
      </span>
      <span class="res-count">
        <Pips pool={shown} />
        <span class="res-left" aria-hidden="true">
          {shown.left}/{shown.max}
        </span>
        <span class="visually-hidden">: {poolLabel(pool)}</span>
      </span>
      <Stepper pool={pool} tracker={tracker} noun={`1 ${pool.unitOne === 'use' ? `${pool.title} use` : pool.unitOne}`} />
      {ask && (
        <span class="res-ask">
          <span class="muted">
            How many: {ask.base !== undefined ? `${ask.base} + ` : ''}your {abilityName(ask.ability)} modifier (min {ask.min})
          </span>
          <span class="res-ask-step">
            <button
              type="button"
              class="res-btn res-small"
              aria-label={`${pool.title}: one fewer use`}
              disabled={pool.max <= (ask.base ?? 0) + ask.min}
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

/**
 * #48 → #50 hook: every successful Use / Cast on a card fires this DOM event from the button. It
 * bubbles, so the card (`event.target.closest('article')`) or the page can play feedback without
 * new props. Not fired when a tap is refused.
 */
export const CARD_USED_EVENT = 'dnd55:card-used';
export interface CardUsedDetail {
  card: Card;
  kind: 'spell' | 'cantrip' | 'feature';
  /** The pool that was spent ("slots:2", "pact-slots", a card id); none for a cantrip. */
  poolKey?: string;
  /** Slot level spent by a spell. */
  slotLevel?: number;
  /** #50: the pool's `used` before and after this Use (the counter shows the old value until the page has scrolled back). */
  usedBefore?: number;
  usedAfter?: number;
}
declare global {
  interface HTMLElementEventMap {
    [CARD_USED_EVENT]: CustomEvent<CardUsedDetail>;
  }
}

function announceUse(el: EventTarget | null, detail: CardUsedDetail, onUsed?: (d: CardUsedDetail) => void) {
  el?.dispatchEvent(new CustomEvent<CardUsedDetail>(CARD_USED_EVENT, { bubbles: true, detail }));
  // #50: glow + sparks on the card, a short vibration on Android.
  playCardUse(el instanceof Element ? el : null, detail.card);
  onUsed?.(detail);
}

const slotShort = (s: SlotChoice) => (s.pool.kind === 'pact' ? 'Pact' : `Lv ${s.level}`);

/**
 * Spell card buttons (#48): one Use that spends the lowest free slot at or above the spell's level,
 * and a "Higher" disclosure that shows a row of the free levels (upcast); it stays while any slot
 * above the spell's level is free, also when the spell's own level is used up. A disclosure
 * (button + aria-expanded + a row of ordinary buttons) rather than an ARIA menu or a <select>:
 * ordinary buttons need no roving focus, every level is a 48px target, the row wraps inside a
 * 360px card, and nothing is spent by moving through a list (a <select> that acts on change can
 * spend a slot on an arrow key: WCAG F36).
 */
function SpellButtons({ card, tracker, use, onUsed }: { card: Card; tracker: Tracker; use: SpellUse; onUsed?: (d: CardUsedDetail) => void }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();
  if (use.cantrip)
    return (
      <div class="card-use">
        <button
          type="button"
          class="res-btn card-use-btn card-use-main"
          aria-label={`Cast ${card.name} (cantrip, no slot used)`}
          onClick={(e) => {
            tracker.notify('done', cantripMessage(card.name));
            announceUse(e.currentTarget, { card, kind: 'cantrip' }, onUsed);
          }}
        >
          Cast
        </button>
      </div>
    );

  const cast = (s: SlotChoice, el: EventTarget | null) => {
    if (tracker.cast(s.pool.key, castMessage(card.name, s))) announceUse(el, { card, kind: 'spell', poolKey: s.pool.key, slotLevel: s.level, usedBefore: s.pool.used, usedAfter: s.pool.used + 1 }, onUsed);
  };
  const auto = use.auto;
  const canPick = use.upcast;
  const shown = open && canPick;
  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };
  return (
    <div class="card-use card-use--spell" role="group" aria-label={`Cast ${card.name}`}>
      <span class="card-use-buttons">
        <button
          type="button"
          class="res-btn card-use-btn card-use-main"
          disabled={!auto}
          aria-describedby={auto ? undefined : `${id}-none`}
          aria-label={auto ? `Use ${card.name} with a ${slotName(auto)} (${auto.pool.left} of ${auto.pool.max} left)` : `Use ${card.name}`}
          onClick={(e) => auto && cast(auto, e.currentTarget)}
        >
          Use{' '}
          {auto && (
            <span class="card-use-left">
              ({slotShort(auto)} · {auto.pool.left} left)
            </span>
          )}
        </button>
        {canPick && (
          <button
            ref={toggle}
            type="button"
            class="res-btn card-use-btn card-use-more"
            aria-expanded={shown}
            aria-controls={`${id}-levels`}
            aria-label={`Cast ${card.name} at a higher level`}
            onClick={() => setOpen((o) => !o)}
          >
            Higher <span aria-hidden="true">{shown ? '▴' : '▾'}</span>
          </button>
        )}
      </span>
      {shown && (
        <div
          class="card-use-levels"
          id={`${id}-levels`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              close();
            }
          }}
        >
          <span class="card-use-label">Cast with a slot of level:</span>
          <span class="card-use-buttons">
            {use.free.map((s) => (
              <button
                key={s.pool.key}
                type="button"
                class="res-btn card-use-btn"
                aria-label={`Cast ${card.name} with a ${slotName(s)} (${s.pool.left} of ${s.pool.max} left)`}
                onClick={(e) => {
                  cast(s, e.currentTarget);
                  close();
                }}
              >
                {slotShort(s)} <span class="card-use-left">({s.pool.left})</span>
              </button>
            ))}
          </span>
        </div>
      )}
      {!auto && (
        <p class="card-use-none" id={`${id}-none`}>
          {noSlotsText(use.pact)}
        </p>
      )}
      {use.ritual && <span class="muted card-use-note">or as a Ritual (+10 minutes): no slot</span>}
    </div>
  );
}

/**
 * The Use / Cast buttons at the bottom of a card on the character page. `onUsed` (and the bubbling
 * CARD_USED_EVENT) runs after every successful Use / Cast, for feedback (#50).
 */
export function CardUseButtons({ card, tracker, onUsed }: { card: Card; tracker: Tracker; onUsed?: (d: CardUsedDetail) => void }) {
  const spell = spellUse(card, tracker.pools);
  // #64: a species spell's free cast (Githzerai Psionics) is its own button, above the slot one.
  const free = card.category === 'spell' ? findPool(tracker.pools, freeCastKey(card.id)) : undefined;
  if (free)
    return (
      <>
        <FreeCastButton card={card} pool={free} tracker={tracker} onUsed={onUsed} />
        {spell && <SpellButtons card={card} tracker={tracker} use={spell} onUsed={onUsed} />}
      </>
    );
  if (spell) return <SpellButtons card={card} tracker={tracker} use={spell} onUsed={onUsed} />;
  if (card.category === 'spell') return null;
  const use = cardUse(card, tracker.pools);
  if (!use) return null;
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
            onClick={(e) => {
              if (tracker.spend(pool.key, amount)) announceUse(e.currentTarget, { card, kind: 'feature', poolKey: pool.key, usedBefore: pool.used, usedAfter: pool.used + amount }, onUsed);
            }}
          >
            Use <span class="card-use-left">({cost})</span>
          </button>
        );
      })}
    </div>
  );
}

/** #64: "Free cast (1 of 1 left)": spends the spell's free-cast counter, no slot. */
function FreeCastButton({ card, pool, tracker, onUsed }: { card: Card; pool: Pool; tracker: Tracker; onUsed?: (d: CardUsedDetail) => void }) {
  return (
    <div class="card-use">
      <button
        type="button"
        class="res-btn card-use-btn card-use-main"
        aria-disabled={pool.left < 1}
        aria-label={`Cast ${card.name} for free, no slot (${pool.left} of ${pool.max} left)`}
        title={pool.left < 1 ? rechargeText(pool) : undefined}
        onClick={(e) => {
          if (tracker.spend(pool.key)) announceUse(e.currentTarget, { card, kind: 'feature', poolKey: pool.key, usedBefore: pool.used, usedAfter: pool.used + 1 }, onUsed);
        }}
      >
        Free cast <span class="card-use-left">({pool.left} of {pool.max} left)</span>
      </button>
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
