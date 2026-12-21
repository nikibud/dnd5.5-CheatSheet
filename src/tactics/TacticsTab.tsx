// The Tactics tab of the character page (#49): hand-written combat tips for the character's class,
// subclass and level, built only from cards the character has (engine.ts). Card names in a tip are
// buttons that open that card in a sheet: the same Card component (tap to flip to the full rules)
// and the same Use buttons as in the other tabs, so the player never leaves the tab.
//
// Each tip is a native <details> disclosure, collapsed by default: the row shows the tip's short
// summary phrase and a tap opens the full text with its card links. <details> was picked over a
// button with aria-expanded: the browser gives the expanded/collapsed state to screen readers,
// Enter/Space and find-in-page for free, with no state to keep. The <summary> holds only plain
// words (never a card link), so a tap on it can only open or close the tip, never a card.
//
// The sheet is a native modal <dialog> (showModal: focus stays inside, Esc closes, the page below
// is inert), like the confirm dialog of the DM controls; focus goes back to the tapped name.
// After a successful Use / Cast in the sheet (#50 rework), the Use effect plays, the sheet slides
// away and the page shows the counter that changed (feedback/returnToPage.ts, via `afterUse`).
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Card } from '../components/Card.tsx';
import type { Card as CardData } from '../data/cardSchema.ts';
import type { CharacterStats } from '../data/rules.ts';
import { findClass } from '../data/rules.ts';
import type { CharacterRecord } from '../character/schema.ts';
import { findSubclass, type RulesData } from '../character/rules.ts';
import { characterCards } from '../character/characterTabs.ts';
import { ownedCards, tacticsFor, type ShownTip } from './engine.ts';
import { useTactics } from './loadTactics.ts';
import { CARD_USED_EVENT, type CardUsedDetail } from '../character/ResourceTracker.tsx';
import { restartableWait, sheetOut } from '../feedback/returnToPage.ts';
import { releaseHeld } from '../feedback/heldCounter.ts';
import './tactics.css';

export interface TacticsTabProps {
  record: CharacterRecord;
  data: RulesData;
  stats: CharacterStats;
  /** The Use / Cast buttons for a card, as the other tabs show them. */
  cardAction?: (card: CardData) => ComponentChildren;
  /**
   * After a Use / Cast in the card sheet, once the sheet has closed: show the counter that changed
   * (and put focus on it; `from` is the card name that opened the sheet, for when there is none).
   * Without it, focus just goes back to `from`.
   */
  afterUse?: (used: CardUsedDetail, from: HTMLElement | null) => void;
}

export function TacticsTab(props: TacticsTabProps) {
  const { record, data } = props;
  const state = useTactics(record.classId);
  const [open, setOpen] = useState<{ card: CardData; from: HTMLElement | null } | null>(null);
  // The same card list as the other tabs: features, cantrips, prepared and always-prepared spells, custom cards.
  const owned = useMemo(() => ownedCards(characterCards(record, data)), [record, data]);
  const groups = useMemo(
    () => (state.status === 'ready' ? tacticsFor(state.file, record, owned, data.cards) : []),
    [state, record, owned, data.cards],
  );

  if (state.status === 'loading') return <p role="status">Loading tips…</p>;
  if (state.status === 'error')
    return (
      <p class="panel" role="alert">
        Could not load the tips: {state.message}
      </p>
    );

  const cls = findClass(data.rules, record.classId);
  const sub = findSubclass(data.rules, record.subclassId ?? undefined);
  return (
    <div class="tactics">
      <p class="tactics-intro">
        Ideas for a level {record.level} {cls.name}
        {sub ? ` (${sub.name})` : ''}, built from your own cards. Tap a tip to read it, and a card name to open the card.
      </p>
      {groups.map((g) => {
        const headingId = `tactics-${g.group}`;
        if (!g.tips.length && !g.fallback) return null;
        return (
          <section key={g.group} class={`panel tactics-group tactics-group--${g.group}`} aria-labelledby={headingId}>
            <h3 id={headingId} class="tactics-group-title">
              {g.label}
            </h3>
            {g.tips.length ? (
              <ul class="tactics-tips">
                {g.tips.map((t) => (
                  <TipItem key={t.tip.id} tip={t} onOpen={(card, from) => setOpen({ card, from })} />
                ))}
              </ul>
            ) : (
              <details class="tactics-fallback">
                <summary class="tactics-tip-summary">
                  <span class="tactics-tip-phrase">
                    <span class="tactics-badge">General idea</span> {g.fallbackSummary ?? g.fallback}
                  </span>
                </summary>
                <p class="tactics-tip-text">{g.fallback}</p>
              </details>
            )}
          </section>
        );
      })}
      <p class="muted note">Hand-written ideas, not rules: your table may play it differently.</p>
      {open && (
        <CardSheet
          card={open.card}
          stats={props.stats}
          action={props.cardAction?.(open.card)}
          onClose={(used) => {
            const from = open.from;
            setOpen(null);
            if (used && props.afterUse) props.afterUse(used, from);
            else from?.focus();
          }}
        />
      )}
    </div>
  );
}

function TipItem({ tip, onOpen }: { tip: ShownTip; onOpen: (card: CardData, from: HTMLElement) => void }) {
  return (
    <li class="tactics-tip" data-tip={tip.tip.id}>
      <details class="tactics-tip-details">
        <summary class="tactics-tip-summary">
          <span class="tactics-tip-phrase">{tip.tip.summary}</span>
        </summary>
        <p class="tactics-tip-text">
          {tip.parts.map((p, i) =>
            p.kind === 'text' ? (
              p.text
            ) : (
              <button
                key={i}
                type="button"
                class={`tactics-card-link tactics-card-link--${p.card.type}`}
                aria-haspopup="dialog"
                onClick={(e) => onOpen(p.card, e.currentTarget as HTMLElement)}
              >
                {p.label}
              </button>
            ),
          )}
        </p>
      </details>
    </li>
  );
}

function CardSheet(props: { card: CardData; stats: CharacterStats; action?: ComponentChildren; onClose: (used?: CardUsedDetail) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const latest = useRef(props.onClose);
  latest.current = props.onClose;
  const closed = useRef(false);
  // Close the native dialog first so the page is no longer inert and focus can go back to the link.
  const close = (used?: CardUsedDetail) => {
    if (closed.current) return;
    closed.current = true;
    const d = ref.current;
    if (d && typeof d.close === 'function' && d.open) d.close();
    latest.current(used);
  };

  // A successful Use / Cast on the card (refused taps fire nothing): let its effect play (~2 s; a
  // new Use during the wait starts it again), slide the sheet away, then back to the page.
  // Close / Esc / the backdrop during the wait still work.
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    let leaving = false;
    const wait = restartableWait<CardUsedDetail>((used, t) => {
      if (closed.current) return;
      leaving = true;
      void sheetOut(d, t).then(() => close(used));
    });
    const onUsed = (e: CustomEvent<CardUsedDetail>) => {
      if (!leaving) wait.restart(e.detail);
    };
    d.addEventListener(CARD_USED_EVENT, onUsed);
    return () => {
      wait.cancel();
      // Closed by hand during the wait: no reveal comes, so the spent counter shows its real count now.
      if (!leaving) releaseHeld();
      d.removeEventListener(CARD_USED_EVENT, onUsed);
    };
  }, []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (typeof d.showModal === 'function') {
      if (!d.open) d.showModal();
    } else d.setAttribute('open', '');
    closeRef.current?.focus();
    return () => {
      if (typeof d.close === 'function' && d.open) d.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      class="tactics-sheet"
      aria-label={props.card.name}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      // A tap on the dimmed backdrop (the dialog element itself, outside its content) closes it.
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div class="tactics-sheet-body">
        <div class="tactics-sheet-bar">
          <button ref={closeRef} type="button" class="btn btn-secondary tactics-sheet-close" onClick={() => close()}>
            Close
          </button>
        </div>
        <Card card={props.card} stats={props.stats} headingLevel={2} action={props.action} />
      </div>
    </dialog>
  );
}
