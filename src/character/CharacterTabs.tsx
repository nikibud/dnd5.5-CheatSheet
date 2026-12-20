// The tab bar of the character page (#8), following the WAI-ARIA APG Tabs pattern
// (https://www.w3.org/WAI/ARIA/apg/patterns/tabs/): role tablist / tab / tabpanel,
// aria-selected + aria-controls, roving tabindex, Left/Right (wrapping) and Home/End.
// Activation is automatic (a tab shows its panel on focus) because every panel is already in
// memory, which is what the APG recommends when panels show without delay.
//
// The bar is fixed to the bottom of the screen, inside the thumb's reach for one-handed play,
// with the iPhone home-indicator inset added under it (see character.css).
import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { TypeIcon } from '../components/cardIcons.tsx';
import type { CardType } from '../data/cardSchema.ts';
import { TAB_LABELS, type TabId } from './characterTabs.ts';
import { TacticsIcon } from '../tactics/TacticsIcon.tsx';

/** Short visible labels so six tabs fit a 360px phone; the rest is read out by screen readers. */
const SHORT: Record<TabId, [string, string]> = {
  actions: ['Actions', ''],
  bonus: ['Bonus', ' Actions'],
  reactions: ['Reactions', ''],
  spells: ['Spells', ''],
  features: ['Features', ''],
  tactics: ['Tactics', ''],
  inventory: ['Inventory', ''],
};

const ICON: Record<Exclude<TabId, 'inventory' | 'tactics'>, CardType> = {
  actions: 'action',
  bonus: 'bonus-action',
  reactions: 'reaction',
  spells: 'spell',
  features: 'passive',
};

export const tabDomId = (t: TabId) => `char-tab-${t}`;
export const panelDomId = (t: TabId) => `char-panel-${t}`;

export function CharacterTabBar(props: {
  tabs: readonly TabId[];
  active: TabId;
  counts: Partial<Record<TabId, number>>;
  onSelect: (t: TabId) => void;
}) {
  const refs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const { tabs, active } = props;

  const go = (t: TabId) => {
    props.onSelect(t);
    refs.current[t]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // From the focused tab (APG); falls back to the selected one.
    const focused = tabs.find((t) => refs.current[t] === e.target);
    const i = tabs.indexOf(focused ?? active);
    let next: TabId | undefined;
    if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
    else if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
    else if (e.key === 'Home') next = tabs[0];
    else if (e.key === 'End') next = tabs[tabs.length - 1];
    if (!next) return;
    e.preventDefault();
    go(next);
  };

  return (
    <nav class="char-tabbar" aria-label="Character page">
      <div role="tablist" aria-label="Character sections" class="char-tabs" onKeyDown={onKeyDown}>
        {tabs.map((t) => {
          const selected = t === active;
          const count = props.counts[t];
          const [label, hidden] = SHORT[t];
          return (
            <button
              key={t}
              ref={(el) => {
                refs.current[t] = el;
              }}
              type="button"
              role="tab"
              id={tabDomId(t)}
              class={`char-tab char-tab--${t}`}
              aria-selected={selected}
              aria-controls={panelDomId(t)}
              tabIndex={selected ? 0 : -1}
              onClick={() => go(t)}
            >
              <span class="char-tab-icon">
                {t === 'inventory' ? <BagIcon /> : t === 'tactics' ? <TacticsIcon /> : <TypeIcon type={ICON[t]} size={22} />}
                {count !== undefined && <span class="char-tab-count">{count}</span>}
              </span>
              <span class="char-tab-label">
                {label}
                {hidden && <span class="visually-hidden">{hidden}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function CharacterTabPanel(props: { tab: TabId; active: TabId; children: ComponentChildren }) {
  return (
    <section
      role="tabpanel"
      id={panelDomId(props.tab)}
      aria-labelledby={tabDomId(props.tab)}
      class="char-panel"
      hidden={props.tab !== props.active}
      tabIndex={0}
    >
      <h2 class="visually-hidden">{TAB_LABELS[props.tab]}</h2>
      {props.children}
    </section>
  );
}

function BagIcon() {
  return (
    <svg class="type-icon" viewBox="0 0 24 24" width={22} height={22} aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M9 2h6l-1.2 3.2c3.9 1.3 7.2 5.4 7.2 9.8 0 4.2-3.3 7-9 7s-9-2.8-9-7c0-4.4 3.3-8.5 7.2-9.8zm1.8 6.3v1.4c-1.3.3-2.2 1.2-2.2 2.4 0 1.5 1.2 2.1 2.7 2.4 1 .2 1.4.5 1.4.9 0 .5-.6.8-1.4.8-.9 0-1.6-.4-1.9-1l-1.3.7c.4.9 1.4 1.5 2.7 1.7V19h1.4v-1.4c1.4-.3 2.3-1.2 2.3-2.5 0-1.4-1.1-2-2.7-2.4-1-.2-1.4-.5-1.4-.9s.5-.8 1.2-.8c.7 0 1.3.3 1.6.8l1.2-.8c-.4-.7-1.2-1.2-2.2-1.4V8.3z"
      />
    </svg>
  );
}
