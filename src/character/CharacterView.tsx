// The character page (#8), behind its PIN (#7): a short header with the key numbers, Lock and
// Export, then the cards in tabs — Actions, Bonus Actions, Reactions, Spells (by level, slot
// counters on top), Features and Inventory (#11).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Screen } from '../components/Screen.tsx';
import { Card } from '../components/Card.tsx';
import type { Card as CardData } from '../data/cardSchema.ts';
import { findClass, proficiencyBonus } from '../data/rules.ts';
import type { CharacterRecord } from './schema.ts';
import { getCharacter } from './store.ts';
import { characterIdFromHash } from './links.ts';
import { useRulesData } from './useRulesData.ts';
import { casting, findBackground, findSpecies, findSubclass, tableNumbers, type RulesData } from './rules.ts';
import { PinGate } from './PinGate.tsx';
import { ExportButton } from './Backup.tsx';
import { SlotPips } from './SlotPips.tsx';
import { CharacterTabBar, CharacterTabPanel } from './CharacterTabs.tsx';
import { Inventory } from './Inventory.tsx';
import { useTracker } from './useTracker.ts';
import { slotKey, slotRows } from './resources.ts';
import { CardUseButtons, ResourcePanel } from './ResourceTracker.tsx';
import {
  TAB_IDS,
  cardsByTab,
  characterCards,
  hashWithTab,
  initialTab,
  rememberTab,
  spellsByLevel,
  spellsWithCost,
  tabFromHash,
  tabFor,
  type CardTabId,
  type TabId,
} from './characterTabs.ts';
import { useCustomCards } from './CustomCards.tsx';
import { useLiveRecord } from './useLiveRecord.ts';
import { useLevelUp } from './LevelUp.tsx';
import { useEditCharacter } from './EditCharacter.tsx';
import { useHealth } from './useHealth.ts';
import { featChoiceLabels } from './feats.ts';
import { wildShapeTempHp } from '../library/filterBeasts.ts';
import { HealthPanel } from './HealthPanel.tsx';
import type { Tracker } from './useTracker.ts';
import { PartyJoinPanel } from '../party/PartyJoinPanel.tsx';
import { TacticsTab } from '../tactics/TacticsTab.tsx';
import { hasTactics } from '../tactics/loadTactics.ts';
import { useReturnToPage } from '../feedback/useReturnToPage.ts';
import './character.css';

export function CharacterView() {
  const id = characterIdFromHash(location.hash);
  const loaded = useRulesData();
  const [record, setRecord] = useState<CharacterRecord | null | string>(null);
  useEffect(() => {
    let alive = true;
    if (!id) {
      setRecord('No character chosen.');
      return;
    }
    getCharacter(id).then(
      (r) => alive && setRecord(r ?? 'This character is not on this phone.'),
      (err: unknown) => alive && setRecord(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      alive = false;
    };
  }, [id]);

  const title = record && typeof record === 'object' ? record.name : 'Character';
  return (
    <Screen title={title} back>
      {record === null || loaded.status === 'loading' ? (
        <p role="status">Loading…</p>
      ) : typeof record === 'string' ? (
        <p class="panel" role="alert">
          {record}
        </p>
      ) : loaded.status === 'error' ? (
        <p class="panel" role="alert">
          Could not load the rules data: {loaded.message}
        </p>
      ) : (
        <PinGate key={record.id} record={record}>
          {(r, lock) => (
            <CharacterPage
              record={r}
              data={loaded.value}
              onLock={() => {
                lock();
                location.hash = '#/';
              }}
            />
          )}
        </PinGate>
      )}
    </Screen>
  );
}

const EMPTY: Record<CardTabId, string> = {
  actions: 'No action cards yet.',
  bonus: 'No bonus actions yet.',
  reactions: 'No reactions yet.',
  spells: 'No spells yet.',
  features: 'No features yet.',
};

const SPELL_COST = { actions: 'action', bonus: 'bonus-action', reactions: 'reaction' } as const;
const COST_WORDS = { actions: 'an action', bonus: 'a Bonus Action', reactions: 'a Reaction' } as const;

/** The standard actions in the 2024 rules glossary (SRD 5.2); names only — they have no cards yet. */
const EVERYONE_ACTIONS = ['Attack', 'Dash', 'Disengage', 'Dodge', 'Help', 'Hide', 'Influence', 'Magic', 'Ready', 'Search', 'Study', 'Utilize'];

/** The Druid's Wild Shape card: its Use adds the Wild Shape Temporary HP. */
export const WILD_SHAPE_CARD = 'feature-druid-wild-shape';

export function CharacterPage(props: { record: CharacterRecord; data: RulesData; onLock: () => void }) {
  // One live record for the whole page (#9 counters, #12 custom cards, #11 inventory): Export gets every change.
  const { record, update } = useLiveRecord(props.record);
  const { data } = props;
  const cast = casting(data.rules, record.classId, record.level, record.choices, record.subclassId ?? undefined);
  const tabs = useMemo(() => cardsByTab(characterCards(record, data)), [record, data]);
  const groups = useMemo(() => spellsByLevel(tabs.spells), [tabs.spells]);
  // A Monk or Fighter has no spells: no empty Spells tab in the way.
  const shown: TabId[] = TAB_IDS.filter((t) => t !== 'spells' || !!cast || tabs.spells.length > 0).filter((t) => t !== 'tactics' || hasTactics(record.classId));
  const [active, setActive] = useState<TabId>(() => initialTab(record.id, location.hash, shown));
  const panelsRef = useRef<HTMLDivElement>(null);
  const stats = { level: record.level };
  const featChoices = useMemo(() => featChoiceLabels(record.choices.featChoices, { cards: data.cards, weapons: data.rules.weapons }), [record, data]);
  // #30: HP block; its messages use the tracker's toast, and the tracker's Long Rest restores HP.
  const notify = useRef<Tracker['notify']>(undefined);
  const health = useHealth(record, update, notify);
  // Wild Shape (2024): its Use (card or Uses panel) gives Temporary HP = Druid level, ×3 for Circle of the Moon.
  const wildShape = (key: string) =>
    key === WILD_SHAPE_CARD && record.classId === 'druid' ? health.wildShapeTempHp(wildShapeTempHp(record.level, record.subclassId === 'circle-of-the-moon')) : undefined;
  const tracker = useTracker(record, data, update, { onLongRest: health.longRest, afterSpend: wildShape });
  notify.current = tracker.notify;
  const custom = useCustomCards({ record, onChange: update, onSaved: (c) => select(tabFor(c)) });
  // #11: the Inventory tab saves the list itself, then puts it in the live record (tab count, Export).
  const levelUp = useLevelUp({ record, data, onChange: update });
  // #76: Edit feats, mastered weapons and spells (the page is already behind the PIN).
  const edit = useEditCharacter({ record, data, onChange: update });
  const setInventory = useCallback((inventory: CharacterRecord['inventory']) => update((r) => ({ ...r, inventory })), [update]);

  // A pasted link or Back/Forward to ?tab=… on the open page.
  // Layout effect: listening from the first paint, so no link is missed.
  const shownKey = shown.join();
  useLayoutEffect(() => {
    const onHash = () => {
      const t = tabFromHash(location.hash);
      if (t && shownKey.split(',').includes(t)) setActive(t);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [shownKey]);

  const select = (t: TabId, keepScroll = false) => {
    setActive(t);
    rememberTab(record.id, t);
    // replaceState: no hashchange (the router would jump to the top) and no history entry per tab.
    history.replaceState(history.state, '', hashWithTab(location.hash || `#/character/${record.id}`, t));
    // Coming from far down a long tab: show the new tab from its start.
    const top = panelsRef.current?.getBoundingClientRect().top;
    if (!keepScroll && top !== undefined && top < 0) window.scrollTo(0, window.scrollY + top - 8);
  };
  // #50: after a Use, bring the changed counter into view (from the Tactics sheet: its tab too).
  const afterUse = useReturnToPage(panelsRef, (t) => select(t, true));

  const counts: Partial<Record<TabId, number>> = {
    actions: tabs.actions.length,
    bonus: tabs.bonus.length,
    reactions: tabs.reactions.length,
    spells: tabs.spells.length,
    features: tabs.features.length,
    inventory: record.inventory.length,
  };

  const cardList = (cards: CardData[], headingLevel: 3 | 4 = 3) => (
    <div class="card-list">
      {cards.map((c) => (
        custom.wrap(c, <Card key={c.id} card={c} stats={stats} headingLevel={headingLevel} choice={featChoices.get(c.id)} action={<CardUseButtons card={c} tracker={tracker} />} />)
      ))}
    </div>
  );

  const actionTab = (t: 'actions' | 'bonus' | 'reactions') => {
    const n = spellsWithCost(tabs.spells, SPELL_COST[t]);
    return (
      <>
        {tabs[t].length ? cardList(tabs[t]) : <p class="panel empty-tab">{EMPTY[t]}</p>}
        {n > 0 && shown.includes('spells') && (
          <p class="spell-hint">
            {n === 1 ? '1 of your spells takes' : `${n} of your spells take`} {COST_WORDS[t]}.{' '}
            <button type="button" class="link-button" onClick={() => select('spells')}>
              See Spells
            </button>
          </p>
        )}
        {t === 'actions' && (
          <section class="panel everyone" aria-labelledby="everyone-heading">
            <h3 id="everyone-heading" class="step-sub">
              Everyone can also
            </h3>
            <p>{EVERYONE_ACTIONS.join(' · ')}</p>
            <p class="muted note">The standard actions every character has. Their rules are in the Rules Glossary (SRD 5.2).</p>
          </section>
        )}
      </>
    );
  };

  if (custom.editor) return custom.editor;
  if (levelUp.flow) return levelUp.flow;
  if (edit.flow) return edit.flow;
  return (
    <div class="char-page">
      <CharacterHeader record={record} data={data} />
      {levelUp.bar}
      <div class="char-tools">
        <button type="button" class="btn btn-secondary" onClick={props.onLock}>
          <span aria-hidden="true">🔒 </span>Lock
        </button>
        <ExportButton record={record} label="Export" />
        {edit.button}
        {custom.addButton}
      </div>
      {edit.notice}
      <HealthPanel controls={health} />
      <ResourcePanel tracker={tracker} showRests />
      <PartyJoinPanel record={record} onChange={update} />

      <CharacterTabBar tabs={shown} active={active} counts={counts} onSelect={select} />

      <div ref={panelsRef} class="char-panels">
        <CharacterTabPanel tab="actions" active={active}>
          {actionTab('actions')}
        </CharacterTabPanel>
        <CharacterTabPanel tab="bonus" active={active}>
          {actionTab('bonus')}
        </CharacterTabPanel>
        <CharacterTabPanel tab="reactions" active={active}>
          {actionTab('reactions')}
        </CharacterTabPanel>
        {shown.includes('spells') && (
          <CharacterTabPanel tab="spells" active={active}>
            <SlotPips slots={slotRows(tracker.pools)} pact={cast?.kind === 'pact'} onUse={(l) => tracker.spend(slotKey(cast, l))} onReturn={(l) => tracker.restore(slotKey(cast, l))} />
            {groups.length ? (
              groups.map((g) => (
                <section key={g.level} class="spell-group" aria-labelledby={`spell-level-${g.level}`}>
                  <h3 id={`spell-level-${g.level}`} class="spell-group-title">
                    {g.label} <span class="muted">({g.spells.length})</span>
                  </h3>
                  {cardList(g.spells, 4)}
                </section>
              ))
            ) : (
              <p class="panel empty-tab">{EMPTY.spells}</p>
            )}
          </CharacterTabPanel>
        )}
        <CharacterTabPanel tab="features" active={active}>
          {tabs.features.length ? cardList(tabs.features) : <p class="panel empty-tab">{EMPTY.features}</p>}
        </CharacterTabPanel>
        {shown.includes('tactics') && (
          <CharacterTabPanel tab="tactics" active={active}>
            <TacticsTab record={record} data={data} stats={stats} cardAction={(c) => <CardUseButtons card={c} tracker={tracker} />} afterUse={afterUse} />
          </CharacterTabPanel>
        )}
        <CharacterTabPanel tab="inventory" active={active}>
          <Inventory characterId={record.id} items={record.inventory} onChange={setInventory} />
        </CharacterTabPanel>
      </div>
    </div>
  );
}

function CharacterHeader({ record, data }: { record: CharacterRecord; data: RulesData }) {
  const cls = findClass(data.rules, record.classId);
  const sub = findSubclass(data.rules, record.subclassId ?? undefined);
  const species = findSpecies(data.rules, record.speciesId);
  // #64: a "detail" choice (Tabaxi size, Githzerai spellcasting ability) is not a lineage name.
  const details = new Set(species?.choices.filter((c) => c.detail).map((c) => c.card));
  const lineage = Object.entries(record.choices.species)
    .filter(([card]) => !details.has(card))
    .map(([, v]) => v)
    .join(', ');
  const background = findBackground(data.rules, record.backgroundId);
  const numbers = [{ label: 'Proficiency Bonus', value: `+${proficiencyBonus(record.level)}` }, ...tableNumbers(data.rules, record.classId, record.level)];
  return (
    <header class="char-header panel">
      <p class="char-class">
        Level {record.level} {cls.name}
        {sub && <span> · {sub.name}</span>}
      </p>
      <p class="char-origin">
        {lineage || species?.name}
        {lineage && species && !lineage.includes(species.name) && ` (${species.name})`}
        {background && ` · ${background.name}`}
      </p>
      <dl class="char-numbers">
        {numbers.map((n) => (
          <div key={n.label}>
            <dt>{n.label}</dt>
            <dd>{n.value}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}
