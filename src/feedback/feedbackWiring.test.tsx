// #50 wiring: Use / Cast buttons, the character page's HP ring and the player's own card on the
// party table play the feedback (element.animate stubbed, jsdom has none).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';

vi.mock('../character/useRulesData', async (orig) => {
  const real = await orig<typeof import('../character/useRulesData')>();
  const { data } = await import('../character/testData');
  return { ...real, useRulesData: () => ({ status: 'ready', value: data }) };
});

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
import { SCHOOL_COLOURS } from './cardFeedback.ts';

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
let vibrations: unknown[] = [];

beforeEach(() => {
  vi.stubGlobal('fetch', dataFetch());
  vibrations = [];
  vi.stubGlobal('navigator', { ...navigator, vibrate: (p: unknown) => (vibrations.push(p), true) });
  sessionStorage.clear();
  localStorage.clear();
  (Element.prototype as unknown as { animate: unknown }).animate = () => ({ finished: new Promise(() => {}), cancel() {} });
});

afterEach(async () => {
  cleanup();
  clearCardCache();
  clearRulesDataCache();
  vi.unstubAllGlobals();
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
  location.hash = '';
});

async function open(record: CharacterRecord, query = '') {
  await addCharacter({ ...record, pin: await hashPin('1234') });
  sessionStorage.setItem('dnd55.unlocked', JSON.stringify([record.id]));
  location.hash = `#/character/${record.id}${query}`;
  render(<CharacterView />);
  await screen.findByRole('tablist', { name: 'Character sections' });
}
const cardOf = (name: string) => screen.getByRole('heading', { name }).closest('article')!;

describe('card Use feedback on the character page', () => {
  it('spell Use: the card glows in its school colour with sparks, and the phone vibrates', async () => {
    await open(druid5(data), '?tab=spells');
    const moon = cardOf('Moonbeam');
    fireEvent.click(within(moon).getByRole('button', { name: /^Use Moonbeam/ }));
    expect(moon.querySelector<HTMLElement>('.fx-card-glow')!.style.getPropertyValue('--fx-colour')).toBe(SCHOOL_COLOURS.evocation);
    expect(moon.querySelectorAll('.fx-spark')).toHaveLength(12);
    expect(vibrations).toEqual([35]);

    const druidcraft = cardOf('Druidcraft');
    fireEvent.click(within(druidcraft).getByRole('button', { name: /^Cast Druidcraft/ }));
    expect(druidcraft.querySelector('.fx-card-glow')).toBeTruthy();
    expect(vibrations).toHaveLength(2);
  });

  it('a feature Use plays it too; a refused Use (nothing left) does not', async () => {
    await open(monk5(data), '?tab=bonus');
    const flurry = cardOf('Flurry of Blows');
    fireEvent.click(within(flurry).getByRole('button', { name: /^Use Flurry of Blows/ }));
    expect(flurry.querySelector('.fx-card-glow')).toBeTruthy();
    expect(vibrations).toHaveLength(1);
    // Spend the rest of the Focus Points, then one more tap is refused: no feedback.
    for (let i = 0; i < 4; i++) fireEvent.click(within(flurry).getByRole('button', { name: /^Use Flurry of Blows/ }));
    expect(vibrations).toHaveLength(5);
    fireEvent.click(within(flurry).getByRole('button', { name: /^Use Flurry of Blows/ }));
    expect(vibrations).toHaveLength(5);
  });
});

describe('HP ring feedback on the character page', () => {
  it('Damage shakes + flashes red + vibrates; Heal and Temp HP glow green without vibrating', async () => {
    const health = { maxHp: 31, hp: 31, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0 };
    await open({ ...monk5(data), health });
    const panel = within(screen.getByRole('region', { name: 'Hit Points' }));
    const ring = document.querySelector('.hp-ring')!;
    expect(ring.querySelector('.fx-hp')).toBeNull(); // nothing on opening the page
    const type = (v: string) => fireEvent.input(panel.getByRole('textbox', { name: 'Amount of HP' }), { target: { value: v } });

    type('7');
    fireEvent.click(panel.getByRole('button', { name: 'Damage' }));
    expect(ring.querySelector('.fx-hp--hit')).toBeTruthy();
    expect(vibrations).toEqual([[70, 50, 70]]);

    type('3');
    fireEvent.click(panel.getByRole('button', { name: 'Heal' }));
    expect(ring.querySelector('.fx-hp--heal')).toBeTruthy();
    type('4');
    fireEvent.click(panel.getByRole('button', { name: 'Temp HP' }));
    expect(ring.querySelector('.fx-hp--heal')).toBeTruthy();
    expect(vibrations).toHaveLength(1);
  });
});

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

describe('party table: the player\'s own card', () => {
  it('reacts when its HP changes arrive (e.g. the DM\'s damage); other cards and the DM\'s phone stay still', () => {
    const seats = (mine: number, other: number) => [
      { id: 'c0', member: member('Boris', mine, 'me') },
      { id: 'c1', member: member('Mira', other, 'someone') },
    ];
    const view = render(<PartyTable seats={seats(24, 24)} uid="me" />);
    const own = () => document.querySelector('[data-seat="c0"]')!;
    const other = () => document.querySelector('[data-seat="c1"]')!;
    expect(own().querySelector('.fx-hp')).toBeNull();

    view.rerender(<PartyTable seats={seats(17, 10)} uid="me" />);
    expect(own().querySelector('.fx-hp--hit.fx-hp--box')).toBeTruthy();
    expect(other().querySelector('.fx-hp')).toBeNull();
    expect(vibrations).toEqual([[70, 50, 70]]);

    view.rerender(<PartyTable seats={seats(22, 10)} uid="me" />);
    expect(own().querySelector('.fx-hp--heal')).toBeTruthy();
    expect(vibrations).toHaveLength(1);

    // The DM (no own card) sees no feedback and their phone doesn't vibrate.
    cleanup();
    const dm = render(<PartyTable seats={seats(22, 10)} uid="dm" />);
    dm.rerender(<PartyTable seats={seats(5, 5)} uid="dm" />);
    expect(document.querySelector('.fx-hp')).toBeNull();
    expect(vibrations).toHaveLength(1);
  });
});
