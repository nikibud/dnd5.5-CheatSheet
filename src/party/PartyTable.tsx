// #35 (F6) The party table: a felt table with one small card per character (name, class icon,
// HP number + bar, condition icons). Tapping a card opens its details in a sheet (a native
// <dialog>); closing returns to the table, with focus back on that card. Everyone in the party
// sees the table; only a DM gets `renderDm` (the DM tools area, #36). A player's own card is dealt
// first and larger, with Damage / Heal / Temp HP right on it (`renderMine`, user requests on
// PR 45): then the card is a box holding a details button and the controls (no controls inside a
// button). Other numbers change on the character page, which the details link to.
import { Fragment, type ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { conditionInfo, MAX_EXHAUSTION } from '../character/hp';
import { characterHref } from '../character/links';
import { useRulesData } from '../character/useRulesData';
import type { RulesData } from '../character/rules';
import { ClassIcon } from './classIcons';
import { DM_SPOT, MAX_PARTY_CHARACTERS, cleanNumbers, type Fight } from './model';
import {
  CARD_ICONS,
  STATE_WORD,
  cardLabel,
  cardLook,
  classLabel,
  conditionNames,
  slotRows,
  speciesLabel,
  subclassLabel,
  tiltFor,
  turnText,
  turnsFor,
  useRows,
  type Seat,
  type TurnInfo,
} from './tableModel';
import { useHpFeedback } from '../feedback/useHpFeedback';
import './partyTable.css';

export interface PartyTableProps {
  seats: Seat[];
  /** This device's uid: its own cards say "you" and link to the character page. */
  uid: string;
  fight?: Fight | null;
  /** The DM's tools inside a card's details. Pass it only to DMs. */
  renderDm?: (seat: Seat) => ComponentChildren;
  /** The player's own HP controls, on their own card at the table (user request on PR 45). */
  renderMine?: (seat: Seat) => ComponentChildren;
}

export function PartyTable({ seats, uid, fight = null, renderDm, renderMine }: PartyTableProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const turns = turnsFor(fight);
  // #38: during a fight the DM's spot (monsters and NPCs) is a card of its own.
  const dmTurn = turns.get(DM_SPOT) ?? null;
  const cardRefs = useRef(new Map<string, HTMLButtonElement>());

  const close = () => {
    const id = openId;
    setOpenId(null);
    // Back to the card that opened it (the browser does this too for showModal(); this covers the fallback).
    if (id) requestAnimationFrame(() => cardRefs.current.get(id)?.focus());
  };

  return (
    <>
      <div class="ptable">
        <div class="ptable-felt">
          {seats.length === 0 ? (
            <p class="ptable-empty">Nobody has joined yet. Share the join code: each player&rsquo;s card is dealt here.</p>
          ) : (
            <ul class="ptable-seats" aria-label={`${seats.length} of ${MAX_PARTY_CHARACTERS} characters at the table`}>
              {ownFirst(seats.slice(0, MAX_PARTY_CHARACTERS), uid).map((seat, i) => (
                <li class={seat.member.ownerUid === uid ? 'ptable-seat ptable-seat--mine' : 'ptable-seat'} key={seat.id}>
                  <SummaryCard
                    seat={seat}
                    index={i}
                    mine={seat.member.ownerUid === uid}
                    turn={turns.get(seat.id) ?? null}
                    controls={seat.member.ownerUid === uid ? renderMine : undefined}
                    onOpen={() => setOpenId(seat.id)}
                    buttonRef={(el) => (el ? cardRefs.current.set(seat.id, el) : cardRefs.current.delete(seat.id))}
                  />
                </li>
              ))}
              {dmTurn && (
                <li class="ptable-seat ptable-seat--dm" key={DM_SPOT}>
                  <DmSpotCard turn={dmTurn} index={seats.length} />
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
      {openId && (
        <DetailsSheet
          seat={seats.find((s) => s.id === openId) ?? null}
          mine={(seat) => seat.member.ownerUid === uid}
          renderDm={renderDm}
          hpOnCard={!!renderMine}
          onClose={close}
        />
      )}
    </>
  );
}

/** A player's own card is dealt first, on its own row and larger (user request on PR 45). The DM has no own card. */
export function ownFirst(seats: Seat[], uid: string | null | undefined): Seat[] {
  if (!uid) return seats;
  const own = seats.filter((s) => s.member.ownerUid === uid);
  return own.length ? [...own, ...seats.filter((s) => s.member.ownerUid !== uid)] : seats;
}

function SummaryCard({
  seat,
  index,
  mine,
  turn,
  controls,
  onOpen,
  buttonRef,
}: {
  seat: Seat;
  index: number;
  mine: boolean;
  turn: TurnInfo | null;
  /** HP controls shown on the card itself (the player's own card only). */
  controls?: (seat: Seat) => ComponentChildren;
  onOpen: () => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
}) {
  const { member } = seat;
  const look = cardLook(member);
  const { health } = look;
  // #50: the player's own card reacts to HP changes (their own taps, or the DM's arriving).
  const root = useRef<HTMLElement | null>(null);
  useHpFeedback(root, health, { key: seat.id, enabled: mine, shape: 'box' });
  const icons = health.conditions.slice(0, CARD_ICONS);
  const more = health.conditions.length - icons.length;
  const cls = [
    'ptable-card',
    'ptable-card--dealt',
    `ptable-card--${look.state}`,
    look.down && 'ptable-card--down',
    look.low && 'ptable-card--low',
    turn?.current && 'ptable-card--turn',
    mine && 'ptable-card--mine',
    controls && 'ptable-card--controls',
  ]
    .filter(Boolean)
    .join(' ');
  const style = { '--tilt': `${tiltFor(index)}deg`, '--seat': index };
  const label = cardLabel(member, { mine, turn });
  const summary = (
    <>
      {turn && <span class="ptable-turn-no">{turn.position}</span>}
      <span class="ptable-card-top">
        <span class="ptable-class">
          <ClassIcon classId={member.classId} size={mine ? 24 : 18} />
        </span>
        <span class="ptable-name">{member.name}</span>
        {mine && <span class="ptable-you">you</span>}
      </span>
      {turn?.current && <span class="ptable-turn-label">{turnText(member.name, mine)}</span>}
      {look.down ? (
        <>
          <span class="ptable-down">{STATE_WORD[look.state]}</span>
          {look.state !== 'dead' && <SavePips successes={health.deathSaves.successes} failures={health.deathSaves.failures} />}
        </>
      ) : (
        <>
          <span class="ptable-hp">
            {health.maxHp === null ? (
              <span class="ptable-hp-max">HP not set</span>
            ) : (
              <span class="ptable-hp-nums">
                <span class="ptable-hp-now">{health.hp}</span> <span class="ptable-hp-max">/ {health.maxHp}</span>
              </span>
            )}
            {health.tempHp > 0 && <span class="ptable-hp-temp">+{health.tempHp}</span>}
          </span>
          <span class="ptable-bar">
            <span class="ptable-bar-fill" style={{ width: `${look.percent}%` }} />
          </span>
        </>
      )}
      {(icons.length > 0 || health.exhaustion > 0) && (
        <span class="ptable-conds">
          {icons.map((c) => (
            <span key={c} title={conditionInfo(c).name}>
              {conditionInfo(c).icon}
            </span>
          ))}
          {more > 0 && <span class="ptable-cond-more">+{more}</span>}
          {health.exhaustion > 0 && (
            <span class="ptable-exh" title={`Exhaustion ${health.exhaustion}`}>
              🥱{health.exhaustion}
            </span>
          )}
        </span>
      )}
    </>
  );
  if (!controls) {
    return (
      <button
        type="button"
        class={cls}
        ref={(el) => {
          root.current = el;
          buttonRef(el);
        }}
        style={style}
        aria-label={label}
        aria-haspopup="dialog"
        data-seat={seat.id}
        onClick={onOpen}
      >
        {summary}
      </button>
    );
  }
  // The own card with HP controls: a box with the summary as a details button, then the controls.
  return (
    <div class={cls} style={style} data-seat={seat.id} ref={(el) => {
        root.current = el;
      }}
    >
      <button type="button" class="ptable-card-open" ref={buttonRef} aria-label={label} aria-haspopup="dialog" onClick={onOpen}>
        {summary}
        <span class="ptable-more" aria-hidden="true">
          Details ›
        </span>
      </button>
      <div class="ptable-card-hp">{controls(seat)}</div>
    </div>
  );
}

/** #38: the DM's spot in the turn order, as a plain card (nothing to open). */
function DmSpotCard({ turn, index }: { turn: TurnInfo; index: number }) {
  const cls = ['ptable-card', 'ptable-card--dealt', 'ptable-card--dm', turn.current && 'ptable-card--turn'].filter(Boolean).join(' ');
  const label = ['DM, monsters and NPCs', turn.current && turnText('DM', false), `number ${turn.position} in the turn order`].filter(Boolean).join(', ');
  return (
    <div class={cls} style={{ '--tilt': `${tiltFor(index)}deg`, '--seat': index }} role="group" aria-label={label} data-seat={DM_SPOT}>
      <span class="ptable-turn-no" aria-hidden="true">
        {turn.position}
      </span>
      <span class="ptable-card-top" aria-hidden="true">
        <span class="ptable-class ptable-dm-crown">👑</span>
        <span class="ptable-name">DM</span>
      </span>
      <span class="ptable-dm-sub" aria-hidden="true">
        Monsters &amp; NPCs
      </span>
      {turn.current && (
        <span class="ptable-turn-label" aria-hidden="true">
          {turnText('DM', false)}
        </span>
      )}
    </div>
  );
}

function SavePips({ successes, failures, label }: { successes: number; failures: number; label?: boolean }) {
  const row = (kind: 'successes' | 'failures', n: number, text: string) => (
    <span class={`ptable-saves-row ptable-saves-row--${kind}`} {...(label ? { role: 'img', 'aria-label': `${text}: ${n} of 3` } : {})}>
      <span aria-hidden={label ? 'true' : undefined}>{text}</span>
      {[0, 1, 2].map((i) => (
        <span key={i} class={`ptable-pip${i < n ? ' ptable-pip--on' : ''}`} />
      ))}
    </span>
  );
  return (
    <span class="ptable-saves">
      {row('successes', successes, label ? 'Successes' : 'Saves')}
      {row('failures', failures, label ? 'Failures' : 'Fails')}
    </span>
  );
}

/** Opens itself as a modal dialog (focus trap, Esc, inert page); jsdom has no showModal(), so then just `open`. */
function DetailsSheet({
  seat,
  mine,
  renderDm,
  hpOnCard,
  onClose,
}: {
  seat: Seat | null;
  mine: (s: Seat) => boolean;
  renderDm?: (seat: Seat) => ComponentChildren;
  /** The player's own card has HP controls on it, so the details only point there. */
  hpOnCard: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // If the character leaves while the sheet is open, keep its name for the message.
  const last = useRef<Seat | null>(seat);
  if (seat) last.current = seat;
  const rules = useRulesData();
  const data: RulesData | null = rules.status === 'ready' ? rules.value : null;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (typeof d.showModal === 'function') {
      if (!d.open) d.showModal();
    } else d.setAttribute('open', '');
    // Focus the close button first: the sheet starts at its top, and screen readers read the heading next.
    d.querySelector<HTMLButtonElement>('.ptable-close')?.focus();
    return () => {
      if (typeof d.close === 'function' && d.open) d.close();
    };
  }, []);

  const shown = seat ?? last.current;
  if (!shown) return null;
  const m = { ...shown.member, ...cleanNumbers(shown.member) };
  const look = cardLook(m);
  const h = look.health;
  const sub = subclassLabel(m.subclassId, data);
  const slots = slotRows(m, data);
  const uses = useRows(m, data);
  const isMine = mine(shown);
  const stateWord = STATE_WORD[look.state] ?? (look.state === 'bloodied' ? 'Bloodied (half HP or less)' : null);

  return (
    <dialog
      ref={ref}
      class="ptable-sheet"
      aria-labelledby="ptable-sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // A tap on the dimmed backdrop (outside the sheet's box) closes it.
        const d = ref.current;
        if (!d || e.target !== d) return;
        const r = d.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
      }}
    >
      <header class="ptable-sheet-head">
        <span class="ptable-class">
          <ClassIcon classId={m.classId} size={24} />
        </span>
        <h2 id="ptable-sheet-title">
          {m.name}
          {isMine && ' (you)'}
          <span class="ptable-sheet-sub">
            {classLabel(m.classId)} {m.level}
            {sub && ` · ${sub}`} · {speciesLabel(m.speciesId, data)}
          </span>
        </h2>
        <button type="button" class="ptable-close" aria-label="Close details" onClick={onClose}>
          ✕
        </button>
      </header>
      <div class="ptable-sheet-body">
        {!seat && (
          <p role="status" class="pin-error">
            {m.name} has left the table.
          </p>
        )}
        <section aria-labelledby="ptable-hp-h">
          <h3 id="ptable-hp-h">Hit Points</h3>
          <dl class="ptable-dl">
            <dt>HP</dt>
            <dd>{h.maxHp === null ? 'Not set yet' : `${h.hp} of ${h.maxHp}`}</dd>
            <dt>Temp HP</dt>
            <dd>{h.tempHp}</dd>
            {stateWord && (
              <>
                <dt>State</dt>
                <dd>{stateWord}</dd>
              </>
            )}
          </dl>
        </section>
        {(look.down || h.deathSaves.successes > 0 || h.deathSaves.failures > 0) && (
          <section class="ptable-ds-view" aria-labelledby="ptable-ds-h">
            <h3 id="ptable-ds-h">Death saves</h3>
            <SavePips successes={h.deathSaves.successes} failures={h.deathSaves.failures} label />
          </section>
        )}
        <section aria-labelledby="ptable-cond-h">
          <h3 id="ptable-cond-h">Conditions</h3>
          {h.conditions.length === 0 && h.exhaustion === 0 ? (
            <p class="muted">None.</p>
          ) : (
            <ul class="ptable-cond-list">
              {conditionNames(h.conditions).map((c) => (
                <li key={c.id}>
                  <span aria-hidden="true">{c.icon}</span> <strong>{c.name}</strong>
                  <small>{c.summary}</small>
                </li>
              ))}
              {h.exhaustion > 0 && (
                <li>
                  <span aria-hidden="true">{conditionInfo('exhaustion').icon}</span>{' '}
                  <strong>
                    Exhaustion {h.exhaustion} of {MAX_EXHAUSTION}
                  </strong>
                  <small>
                    −{2 * h.exhaustion} to D20 Tests, −{5 * h.exhaustion} ft Speed.
                  </small>
                </li>
              )}
            </ul>
          )}
        </section>
        <section aria-labelledby="ptable-slots-h">
          <h3 id="ptable-slots-h">Spell slots</h3>
          {slots.length === 0 ? (
            <p class="muted">{data || rules.status === 'error' ? 'No spell slots.' : 'Loading…'}</p>
          ) : (
            <dl class="ptable-dl">
              {slots.map((s) => (
                <Fragment key={s.key}>
                  <dt>{s.label}</dt>
                  <dd>{s.total === null ? `${s.used} used` : `${s.total - Math.min(s.used, s.total)} of ${s.total} left`}</dd>
                </Fragment>
              ))}
            </dl>
          )}
        </section>
        <section aria-labelledby="ptable-uses-h">
          <h3 id="ptable-uses-h">Uses spent</h3>
          {uses.length === 0 ? (
            <p class="muted">None spent.</p>
          ) : (
            <dl class="ptable-dl">
              {uses.map((u) => (
                <Fragment key={u.id}>
                  <dt>{u.name}</dt>
                  <dd>{u.used} used</dd>
                </Fragment>
              ))}
            </dl>
          )}
        </section>
        {isMine && (
          <section class="ptable-own" aria-label="Your character">
            <p>
              {hpOnCard
                ? 'Change your HP on your card at the table. Conditions, spell slots and uses change on your character page; the table updates live.'
                : 'Your HP, conditions, slots and uses change on your character page; the table updates live.'}
            </p>
            <a class="btn btn-secondary" href={characterHref(shown.id)}>
              Open my character
            </a>
          </section>
        )}
        {seat && renderDm?.(seat)}
      </div>
    </dialog>
  );
}
