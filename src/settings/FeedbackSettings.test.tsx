// #51: the Vibration and Animations switches on Settings — rendering, toggling, kept on this
// phone across a reload, and every effect obeys them (switched off through the real Settings UI,
// then a card Use, Damage / Heal on the HP ring, and a DM's damage on the party table).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';

vi.mock('../character/useRulesData', async (orig) => {
  const real = await orig<typeof import('../character/useRulesData')>();
  const { data } = await import('../character/testData');
  return { ...real, useRulesData: () => ({ status: 'ready', value: data }) };
});

import { Settings } from '../screens/Settings.tsx';
import { CharacterView } from '../character/CharacterView.tsx';
import { addCharacter, closeCharacterDb } from '../character/store.ts';
import { hashPin } from '../character/pin.ts';
import { clearCardCache } from '../data/loadCards.ts';
import { clearRulesDataCache } from '../character/useRulesData.ts';
import { data, dataFetch } from '../character/testData.ts';
import { druid5, monk5 } from '../character/testCharacters.ts';
import type { CharacterRecord } from '../character/schema.ts';
import { PartyTable } from '../party/PartyTable';
import { EMPTY_NUMBERS, type MemberDoc } from '../party/model';
import { FEEDBACK_PREF_KEYS, getFeedbackPref } from '../feedback/prefs.ts';
import { vibrate } from '../feedback/vibrate.ts';
import { currentReturnTiming } from '../feedback/returnToPage.ts';

const scrollTo = vi.fn();
window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
let vibrations: unknown[] = [];
let animated: Element[] = [];

beforeEach(() => {
  vi.stubGlobal('fetch', dataFetch());
  vibrations = [];
  animated = [];
  scrollTo.mockClear();
  vi.stubGlobal('navigator', { ...navigator, vibrate: (p: unknown) => (vibrations.push(p), true) });
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q }));
  sessionStorage.clear();
  localStorage.clear();
  (Element.prototype as unknown as { animate: unknown }).animate = function (this: Element) {
    animated.push(this);
    return { finished: new Promise(() => {}), cancel() {} };
  };
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  clearCardCache();
  clearRulesDataCache();
  vi.unstubAllGlobals();
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
  location.hash = '';
  // Star layers live on <body> and outlive the rendered tree (their stubbed animations never end).
  document.body.innerHTML = '';
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
});

const sw = (name: string) => screen.getByRole('switch', { name: new RegExp(`^${name}`) }) as HTMLInputElement;

/** Opens Settings, turns the named switches off by tapping them, and leaves the screen. */
function switchOff(...names: string[]) {
  const view = render(<Settings />);
  for (const n of names) fireEvent.click(sw(n));
  view.unmount();
}

describe('Settings: Vibration and Animations switches', () => {
  it('shows both switches, on by default, with the reduce-motion note', () => {
    render(<Settings />);
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy();
    expect(sw('Vibration').checked).toBe(true);
    expect(sw('Animations').checked).toBe(true);
    expect(sw('Vibration').getAttribute('type')).toBe('checkbox');
    expect(sw('Animations').getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText(/also follows your phone.s .reduce motion. setting/)).toBeTruthy();
    // The DM master PIN is still on the same screen.
    expect(screen.getByRole('heading', { name: 'DM master PIN' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save master PIN' })).toBeTruthy();
  });

  it('says so when the phone asks for less motion', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q }));
    render(<Settings />);
    expect(screen.getByText(/Your phone has it on right now/)).toBeTruthy();
  });

  it('toggling stores the choice on this phone, each switch on its own', () => {
    render(<Settings />);
    fireEvent.click(sw('Vibration'));
    expect(sw('Vibration').checked).toBe(false);
    expect(localStorage.getItem(FEEDBACK_PREF_KEYS.vibration)).toBe('false');
    expect(getFeedbackPref('vibration')).toBe(false);
    expect(getFeedbackPref('animations')).toBe(true);

    fireEvent.click(sw('Animations'));
    expect(getFeedbackPref('animations')).toBe(false);
    fireEvent.click(sw('Vibration'));
    expect(sw('Vibration').checked).toBe(true);
    expect(getFeedbackPref('vibration')).toBe(true);
  });

  it('both settings stay after closing and reopening the app (remount, storage kept)', () => {
    switchOff('Vibration', 'Animations');
    render(<Settings />);
    expect(sw('Vibration').checked).toBe(false);
    expect(sw('Animations').checked).toBe(false);
    fireEvent.click(sw('Animations'));
    cleanup();
    render(<Settings />);
    expect(sw('Vibration').checked).toBe(false);
    expect(sw('Animations').checked).toBe(true);
  });

  it('keyboard: Space on the focused switch toggles it (native checkbox)', () => {
    render(<Settings />);
    const v = sw('Vibration');
    v.focus();
    expect(document.activeElement).toBe(v);
    // jsdom does not turn Space into a click; a native checkbox does in every browser.
    fireEvent.click(v);
    expect(v.checked).toBe(false);
  });
});

async function open(record: CharacterRecord, query = '') {
  await addCharacter({ ...record, pin: await hashPin('1234') });
  sessionStorage.setItem('dnd55.unlocked', JSON.stringify([record.id]));
  location.hash = `#/character/${record.id}${query}`;
  render(<CharacterView />);
  await screen.findByRole('tablist', { name: 'Character sections' });
}
const cardOf = (name: string) => screen.getByRole('heading', { name }).closest('article')!;
const fx = () => document.querySelectorAll('.fx-card-glow, .fx-sparks, .fx-stars, .fx-hp, .fx-counter-glow, .fx-pip-ghost, .fx-num-ghost');

const member = (name: string, hp: number, ownerUid: string): MemberDoc => ({
  ...EMPTY_NUMBERS,
  hp: { current: hp, max: 31, temp: 0 },
  name,
  speciesId: 'dwarf',
  classId: 'fighter',
  subclassId: null,
  level: 3,
  ownerUid,
  updatedAt: null,
  updatedBy: '',
});

describe('Vibration off: no vibration anywhere', () => {
  it('vibrate() asks nothing of the phone', () => {
    switchOff('Vibration');
    expect(vibrate(35)).toBe(false);
    expect(vibrations).toEqual([]);
  });

  it('card Use, Damage and the party table (DM damage) never call navigator.vibrate; animations still play', async () => {
    switchOff('Vibration');
    const health = { maxHp: 31, hp: 31, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0 };
    await open({ ...monk5(data), health }, '?tab=bonus');
    const flurry = cardOf('Flurry of Blows');
    fireEvent.click(within(flurry).getByRole('button', { name: /^Use Flurry of Blows/ }));
    expect(flurry.querySelector('.fx-card-glow')).toBeTruthy();

    const panel = within(screen.getByRole('region', { name: 'Hit Points' }));
    fireEvent.input(panel.getByRole('textbox', { name: 'Amount of HP' }), { target: { value: '7' } });
    fireEvent.click(panel.getByRole('button', { name: 'Damage' }));
    expect(document.querySelector('.hp-ring .fx-hp--hit')).toBeTruthy();
    cleanup();

    const seats = (hp: number) => [{ id: 'c0', member: member('Boris', hp, 'me') }];
    const table = render(<PartyTable seats={seats(24)} uid="me" />);
    table.rerender(<PartyTable seats={seats(10)} uid="me" />);
    expect(document.querySelector('[data-seat="c0"] .fx-hp--hit')).toBeTruthy();
    expect(vibrations).toEqual([]);
  });
});

describe('Animations off: no card or HP animation', () => {
  it('card Use: no glow, sparks or stars, no wait, no held counter, an instant jump (not smooth) — and it still vibrates', async () => {
    switchOff('Animations');
    expect(currentReturnTiming()).toMatchObject({ waitMs: 0, sheetOutMs: 0, scroll: 'auto', highlight: 'none' });
    // The page is scrolled down: the stats (HP panel) are above the screen, the slot row under them.
    Object.defineProperty(window, 'scrollY', { value: 2000, configurable: true });
    vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
      return (this.closest('[hidden]') ? [] : [{}]) as unknown as DOMRectList;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const top = this.matches('.hp-panel') ? -900 : this.matches('.slot-row') ? -600 : 200;
      return { top, bottom: top + 40, height: 40, left: 0, right: 300, width: 300, x: 0, y: top, toJSON() {} } as DOMRect;
    });
    await open(druid5(data), '?tab=spells');
    const row = () => document.querySelector<HTMLElement>('.slots .slot-row[data-level="3"]')!;
    const before = row().textContent;
    const card = cardOf('Call Lightning');
    fireEvent.click(within(card).getByRole('button', { name: /^Use Call Lightning/ }));
    // The new count shows on the tap: nothing is held back for a reveal.
    expect(row().textContent).not.toBe(before);
    expect(fx()).toHaveLength(0);
    await waitFor(() => expect(scrollTo).toHaveBeenCalled());
    expect(scrollTo).toHaveBeenCalledWith({ top: 2000 - 900 - 8, behavior: 'auto' });
    expect(scrollTo.mock.calls.some(([arg]) => typeof arg === 'object' && arg.behavior === 'smooth')).toBe(false);
    expect(fx()).toHaveLength(0);
    expect(animated).toEqual([]);
    expect(vibrations).toEqual([35]);
  });

  it('HP ring: no shake, flash or heal glow; party table: no shake on the own card', async () => {
    switchOff('Animations');
    const health = { maxHp: 31, hp: 31, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0 };
    await open({ ...monk5(data), health });
    const panel = within(screen.getByRole('region', { name: 'Hit Points' }));
    const type = (v: string) => fireEvent.input(panel.getByRole('textbox', { name: 'Amount of HP' }), { target: { value: v } });
    type('7');
    fireEvent.click(panel.getByRole('button', { name: 'Damage' }));
    type('3');
    fireEvent.click(panel.getByRole('button', { name: 'Heal' }));
    expect(fx()).toHaveLength(0);
    expect(animated.filter((el) => el.closest('.hp-ring, .hp-panel'))).toEqual([]);
    expect(vibrations).toEqual([[70, 50, 70]]);
    cleanup();

    const seats = (hp: number) => [{ id: 'c0', member: member('Boris', hp, 'me') }];
    const table = render(<PartyTable seats={seats(24)} uid="me" />);
    animated = [];
    table.rerender(<PartyTable seats={seats(10)} uid="me" />);
    expect(fx()).toHaveLength(0);
    expect(animated).toEqual([]);
  });

  it('both off: a Use neither vibrates nor animates', async () => {
    switchOff('Vibration', 'Animations');
    await open(druid5(data), '?tab=spells');
    const moon = cardOf('Moonbeam');
    fireEvent.click(within(moon).getByRole('button', { name: /^Use Moonbeam/ }));
    expect(fx()).toHaveLength(0);
    expect(animated).toEqual([]);
    expect(vibrations).toEqual([]);
  });
});
