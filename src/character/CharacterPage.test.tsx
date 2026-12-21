import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { CharacterView } from './CharacterView.tsx';
import { addCharacter, closeCharacterDb } from './store.ts';
import { hashPin } from './pin.ts';
import { clearCardCache } from '../data/loadCards.ts';
import { clearRulesDataCache } from './useRulesData.ts';
import { stepProblems, type StepId } from './rules.ts';
import { data, dataFetch } from './testData.ts';
import { druid5, druid5Draft, monk5, monk5Draft } from './testCharacters.ts';
import {
  TAB_IDS,
  cardsByTab,
  characterCards,
  hashWithTab,
  initialTab,
  rememberTab,
  spellsByLevel,
  tabFor,
  tabFromHash,
} from './characterTabs.ts';
import { usesTextFor } from '../components/cardFormat.ts';
import type { CharacterRecord } from './schema.ts';

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

beforeEach(() => {
  vi.stubGlobal('fetch', dataFetch());
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(async () => {
  cleanup();
  clearCardCache();
  clearRulesDataCache();
  vi.unstubAllGlobals();
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
  location.hash = '';
});

const STEPS: StepId[] = ['species', 'class', 'subclass', 'background', 'choices', 'spells'];

describe('test characters', () => {
  it('the level 5 Druid and Monk are complete, valid characters', () => {
    for (const draft of [druid5Draft(), monk5Draft()])
      for (const step of STEPS) expect(stepProblems(step, data, draft, false), `${draft.classId} ${step}`).toEqual([]);
  });
});

describe('which tab a card goes in', () => {
  const all = [...data.cards.values()];

  it('every card in the data has exactly one tab, matching its action cost', () => {
    for (const c of all) {
      const tab = tabFor(c);
      if (c.category === 'spell') expect(tab).toBe('spells');
      else if (c.id === 'feature-fighter-action-surge') expect(tab).toBe('actions'); // gives an action, costs none
      else if (c.tags.includes('weapon-mastery')) expect(tab).toBe('actions'); // #70: part of an attack, costs none
      else expect(tab, c.id).toBe({ action: 'actions', 'bonus-action': 'bonus', reaction: 'reactions' }[c.actionCost as string] ?? 'features');
    }
  });

  it.each([
    ['druid', druid5],
    ['monk', monk5],
  ] as const)('level 5 %s: each card appears in exactly one tab', (_, make) => {
    const record = make(data);
    const cards = characterCards(record, data);
    const tabs = cardsByTab(cards);
    const placed = Object.values(tabs).flat().map((c) => c.id);
    expect(placed.sort()).toEqual(cards.map((c) => c.id).sort());
    expect(new Set(placed).size).toBe(placed.length);
    // and nothing the character owns is lost
    const owned = new Set([...record.features, ...record.spells.cantrips, ...record.spells.prepared, ...record.spells.extra.flatMap((e) => [...e.cantrips, ...e.spells])]);
    expect(cards.map((c) => c.id).sort()).toEqual([...owned].filter((id) => data.cards.has(id)).sort());
  });

  it('Monk 5 tabs hold the expected cards', () => {
    const tabs = cardsByTab(characterCards(monk5(data), data));
    const names = (k: keyof typeof tabs) => tabs[k].map((c) => c.name).sort();
    expect(names('bonus')).toEqual(['Flurry of Blows', 'Martial Arts', 'Patient Defense', 'Step of the Wind']);
    expect(names('reactions')).toEqual(['Deflect Attacks', 'Slow Fall']);
    expect(names('features')).toEqual(expect.arrayContaining(["Monk's Focus", 'Extra Attack', 'Stunning Strike', 'Alert']));
    expect(tabs.spells).toEqual([]);
  });

  it('Druid 5: a Bonus Action spell stays in Spells; Wild Shape is a Bonus Action', () => {
    const tabs = cardsByTab(characterCards(druid5(data), data));
    expect(tabs.spells.map((c) => c.name)).toContain('Healing Word');
    expect(tabs.bonus.map((c) => c.name)).toEqual(['Wild Shape']);
    expect(tabs.actions.map((c) => c.name).sort()).toEqual(["Land's Aid", 'Wild Companion']);
  });

  it('groups spells by level, cantrips first, names sorted', () => {
    const groups = spellsByLevel(cardsByTab(characterCards(druid5(data), data)).spells);
    expect(groups.map((g) => g.label)).toEqual(['Cantrips', 'Level 1', 'Level 2', 'Level 3']);
    expect(groups[0].spells.map((s) => s.name)).toEqual(['Druidcraft', 'Fire Bolt', 'Guidance', 'Mage Hand', 'Produce Flame', 'Shillelagh']);
    expect(groups.map((g) => g.spells.length)).toEqual([6, 5, 3, 2]);
  });
});

describe('tab state helpers', () => {
  it('reads and writes ?tab= in the hash', () => {
    expect(tabFromHash('#/character/abc?tab=spells')).toBe('spells');
    expect(tabFromHash('#/character/abc?tab=nope')).toBeUndefined();
    expect(tabFromHash('#/character/abc')).toBeUndefined();
    expect(hashWithTab('#/character/abc', 'bonus')).toBe('#/character/abc?tab=bonus');
    expect(hashWithTab('#/character/abc?tab=spells', 'features')).toBe('#/character/abc?tab=features');
  });

  it('link first, then the remembered tab, then Actions; never a hidden tab', () => {
    const all = [...TAB_IDS];
    expect(initialTab('x', '#/character/x', all)).toBe('actions');
    rememberTab('x', 'features');
    expect(initialTab('x', '#/character/x', all)).toBe('features');
    expect(initialTab('x', '#/character/x?tab=reactions', all)).toBe('reactions');
    expect(initialTab('x', '#/character/x?tab=spells', all.filter((t) => t !== 'spells'))).toBe('features');
  });

  it('uses show the number for the character’s level', () => {
    const wildShape = data.cards.get('feature-druid-wild-shape')!.uses!;
    expect(usesTextFor(wildShape, { level: 5 })).toBe('2 times per Long Rest; regain 1 on a Short Rest');
    const focus = data.cards.get('feature-monk-monks-focus')!.uses!;
    expect(usesTextFor(focus, { level: 5 })).toBe('5 times per Short or Long Rest');
    // #65: a Wisdom-modifier pool that comes back on a Short Rest from level 6.
    const flare = data.cards.get('feature-light-domain-warding-flare')!.uses!;
    expect(usesTextFor(flare, { level: 5 })).toBe('Wisdom modifier times (min 1) per Long Rest');
    expect(usesTextFor(flare, { level: 6 })).toBe('Wisdom modifier times (min 1) per Short or Long Rest');
  });
});

// ---------- The page ----------

async function save(record: CharacterRecord, pin = '1234') {
  const withPin = { ...record, pin: await hashPin(pin) };
  await addCharacter(withPin);
  return withPin;
}

async function openUnlocked(record: CharacterRecord, hash = '') {
  await save(record);
  sessionStorage.setItem('dnd55.unlocked', JSON.stringify([record.id]));
  location.hash = `#/character/${record.id}${hash}`;
  render(<CharacterView />);
  return screen.findByRole('tablist', { name: 'Character sections' });
}

const tab = (name: RegExp) => screen.getByRole('tab', { name });
const activePanel = () => screen.getByRole('tabpanel');

describe('Character page', () => {
  it('still needs the PIN, and Lock locks it again', async () => {
    await save(druid5(data));
    location.hash = '#/character/druid5';
    render(<CharacterView />);
    const box = await screen.findByLabelText(/^Enter .*PIN$/);
    expect(screen.queryByRole('tablist')).toBeNull();
    await act(async () => {
      fireEvent.input(box, { target: { value: '1234' } });
    });
    await screen.findByRole('tablist', { name: 'Character sections' });
    expect(screen.getByRole('button', { name: /Export/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Lock/ }));
    expect(location.hash).toBe('#/');
    expect(sessionStorage.getItem('dnd55.unlocked')).not.toContain('druid5');
  });

  it('Druid 5: header, counts per tab and the Actions tab', async () => {
    await openUnlocked(druid5(data));
    expect(screen.getByText('Level 5 Druid')).toBeTruthy();
    expect(screen.getByText('· Circle of the Land')).toBeTruthy();
    expect(document.querySelector('.char-origin')?.textContent).toBe('Wood Elf · Sage');
    expect(screen.getByText('Proficiency Bonus').nextElementSibling?.textContent).toBe('+3');
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['2Actions', '1Bonus Actions', '0Reactions', '16Spells', expect.stringMatching(/^\d+Features$/), 'Tactics', '0Inventory']);
    expect(document.getElementById('char-tab-actions')?.getAttribute('aria-selected')).toBe('true');
    const panel = activePanel();
    expect(panel.getAttribute('aria-labelledby')).toBe('char-tab-actions');
    expect(within(panel).getByRole('button', { name: 'Wild Companion' })).toBeTruthy();
    expect(within(panel).getByText(/Everyone can also/)).toBeTruthy();
    expect(within(panel).getByText(/of your spells take an action/)).toBeTruthy();
  });

  it('Spells tab: slot counters on top, then spells grouped by level', async () => {
    await openUnlocked(druid5(data), '?tab=spells');
    const panel = activePanel();
    expect(panel.id).toBe('char-panel-spells');
    const headings = within(panel).getAllByRole('heading', { level: 2 }).concat(within(panel).getAllByRole('heading', { level: 3 }));
    expect(headings.map((h) => h.textContent)).toEqual(['Spells', 'Spell slots', 'Cantrips (6)', 'Level 1 (5)', 'Level 2 (3)', 'Level 3 (2)']);
    // Slots before the first spell group in the page order.
    const slots = within(panel).getByRole('heading', { name: 'Spell slots' });
    const cantrips = within(panel).getByRole('heading', { name: /Cantrips/ });
    expect(slots.compareDocumentPosition(cantrips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Druid 5: 4 / 3 / 2 slots.
    const rows = within(panel).getAllByRole('listitem');
    expect(rows.map((r) => `${r.querySelector('.slot-level')?.textContent}${r.querySelector('.slot-left')?.textContent}`)).toEqual([
      'Level 14 of 4 level 1 slots left',
      'Level 23 of 3 level 2 slots left',
      'Level 32 of 2 level 3 slots left',
    ]);
    expect(rows[0].querySelectorAll('.slot-pip.is-full')).toHaveLength(4);
    const healing = within(panel).getByRole('heading', { name: 'Healing Word' });
    expect(healing.closest('section')?.getAttribute('aria-labelledby')).toBe('spell-level-1');
  });

  it('Monk 5: no Spells tab; Bonus Actions show Focus spending cards; uses show the level number', async () => {
    await openUnlocked(monk5(data));
    expect(screen.queryByRole('tab', { name: /Spells/ })).toBeNull();
    fireEvent.click(tab(/Bonus/));
    const bonus = activePanel();
    expect(within(bonus).getAllByRole('heading', { level: 3 }).map((h) => h.textContent).sort()).toEqual([
      'Flurry of Blows',
      'Martial Arts',
      'Patient Defense',
      'Step of the Wind',
    ]);
    fireEvent.click(tab(/Features/));
    const focus = within(activePanel()).getByRole('heading', { name: "Monk's Focus" }).closest('article')!;
    expect(focus.textContent).toContain('5 times per Short or Long Rest');
  });

  it('empty tabs and the empty Inventory', async () => {
    await openUnlocked(druid5(data));
    fireEvent.click(tab(/Reactions/));
    expect(activePanel().textContent).toContain('No reactions yet.');
    expect(activePanel().textContent).toContain('1 of your spells takes a Reaction.');
    fireEvent.click(tab(/Inventory/));
    expect(activePanel().textContent).toContain('No items yet');
  });

  it('keyboard: arrows move and wrap, Home/End jump, one tab in the Tab order', async () => {
    await openUnlocked(druid5(data));
    const tabs = () => screen.getAllByRole('tab');
    const focused = () => document.activeElement?.id;
    expect(tabs().filter((t) => t.tabIndex === 0)).toHaveLength(1);
    tabs()[0].focus();
    fireEvent.keyDown(tabs()[0], { key: 'ArrowRight' });
    expect(focused()).toBe('char-tab-bonus');
    expect(tab(/Bonus/).getAttribute('aria-selected')).toBe('true');
    expect(activePanel().id).toBe('char-panel-bonus');
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(focused()).toBe('char-tab-inventory');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(focused()).toBe('char-tab-actions');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    expect(focused()).toBe('char-tab-inventory');
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(focused()).toBe('char-tab-actions');
    // Arrows count from the focused tab, even when another tab is selected.
    fireEvent.click(tab(/Features/));
    tabs()[0].focus();
    fireEvent.keyDown(tabs()[0], { key: 'ArrowRight' });
    expect(focused()).toBe('char-tab-bonus');
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(tabs().filter((t) => t.tabIndex === 0).map((t) => t.id)).toEqual(['char-tab-actions']);
    // Only the selected panel is shown.
    expect(document.querySelectorAll('[role="tabpanel"]:not([hidden])')).toHaveLength(1);
  });

  it('remembers the last tab per character and puts it in the link', async () => {
    await openUnlocked(druid5(data));
    fireEvent.click(tab(/Features/));
    expect(location.hash).toBe('#/character/druid5?tab=features');
    expect(sessionStorage.getItem('dnd55.tab.druid5')).toBe('features');
    cleanup();
    location.hash = '#/character/druid5';
    render(<CharacterView />);
    await screen.findByRole('tablist');
    expect(tab(/Features/).getAttribute('aria-selected')).toBe('true');
    // A link to another tab while the page is open.
    await act(async () => {
      location.hash = '#/character/druid5?tab=spells';
      window.dispatchEvent(new Event('hashchange'));
    });
    await waitFor(() => expect(tab(/Spells/).getAttribute('aria-selected')).toBe('true'));
  });
});
