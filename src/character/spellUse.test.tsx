// #48: one Use button on spell cards, the "Higher" upcast row, Cast on cantrips, the grey
// no-slots state, the toast with an exact Undo, Pact slots, and the card-used event for #50.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { CharacterView } from './CharacterView.tsx';
import { addCharacter, closeCharacterDb, getCharacter } from './store.ts';
import { hashPin } from './pin.ts';
import { clearCardCache } from '../data/loadCards.ts';
import { clearRulesDataCache } from './useRulesData.ts';
import { data, dataFetch } from './testData.ts';
import { druid5 } from './testCharacters.ts';
import { featuresUpTo } from '../data/rules.ts';
import { CARD_USED_EVENT, type CardUsedDetail } from './ResourceTracker.tsx';
import type { CharacterRecord } from './schema.ts';

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

beforeEach(() => {
  vi.stubGlobal('fetch', dataFetch());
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

async function open(record: CharacterRecord) {
  await addCharacter({ ...record, pin: await hashPin('1234') });
  sessionStorage.setItem('dnd55.unlocked', JSON.stringify([record.id]));
  location.hash = `#/character/${record.id}?tab=spells`;
  render(<CharacterView />);
  await screen.findByRole('tablist', { name: 'Character sections' });
}

const cardOf = (name: string) => screen.getByRole('heading', { name }).closest('article')!;
const useOf = (name: string) => within(cardOf(name)).getByRole('button', { name: new RegExp(`^Use ${name}`) });
const toast = () => document.querySelector('.use-toast-region') as HTMLElement;
const saved = async (id: string) => (await getCharacter(id))!.resources;
const slotLabel = (level: number) =>
  within(screen.getByRole('region', { name: /slots$/ })).getByRole('button', { name: new RegExp(`^Use a (level ${level}|Pact Magic) slot`) }).getAttribute('aria-label');

function warlock5(): CharacterRecord {
  const base = druid5(data);
  return {
    ...base,
    id: 'warlock5',
    name: 'Vex',
    classId: 'warlock',
    subclassId: null,
    features: featuresUpTo(data.rules, 'warlock', 5),
    spells: { cantrips: ['spell-eldritch-blast'], prepared: ['spell-hex', 'spell-hellish-rebuke'], extra: [] },
    resources: {},
  };
}

describe('spell card Use button (#48)', () => {
  it('Use spends the lowest free slot, names it in the toast, and Undo gives back exactly that slot', async () => {
    await open(druid5(data));
    const btn = useOf('Entangle');
    expect(btn.textContent).toBe('Use (Lv 1 · 4 left)');
    expect(btn.getAttribute('aria-label')).toBe('Use Entangle with a level 1 slot (4 of 4 left)');
    fireEvent.click(btn);
    expect(toast().textContent).toMatch(/Cast Entangle · level 1 slot · 3 left/);
    expect(slotLabel(1)).toMatch(/3 of 4 left/);
    await waitFor(async () => expect(await saved('druid5')).toEqual({ 'slots:1': { spent: 1 } }));

    // Something else changes before Undo (here: a level 2 slot from the slot row): Undo only gives back the level 1 slot.
    fireEvent.click(useOf('Entangle'));
    fireEvent.click(within(screen.getByRole('region', { name: 'Spell slots' })).getByRole('button', { name: /^Use a level 2 slot/ }));
    // The slot row's own toast replaced ours; cast again and undo right away.
    fireEvent.click(useOf('Entangle'));
    expect(toast().textContent).toMatch(/level 1 slot · 1 left/);
    fireEvent.click(within(toast()).getByRole('button', { name: 'Undo' }));
    expect(slotLabel(1)).toMatch(/2 of 4 left/);
    expect(slotLabel(2)).toMatch(/2 of 3 left/);
    await waitFor(async () => expect(await saved('druid5')).toEqual({ 'slots:1': { spent: 2 }, 'slots:2': { spent: 1 } }));
  });

  it('no level 1 slots left: Use takes the next free level; at none Use is grey, not tappable, with the Long Rest text', async () => {
    await open({ ...druid5(data), resources: { 'slots:1': { spent: 4 } } });
    const btn = useOf('Entangle');
    expect(btn.textContent).toBe('Use (Lv 2 · 3 left)');
    // PR 54 review: the higher-level option stays available when level 1 is used up.
    const more = within(cardOf('Entangle')).getByRole('button', { name: 'Cast Entangle at a higher level' });
    fireEvent.click(more);
    expect(within(cardOf('Entangle')).getAllByRole('button', { name: /^Cast Entangle with/ }).map((b) => b.textContent)).toEqual(['Lv 2 (3)', 'Lv 3 (2)']);
    fireEvent.click(more);
    fireEvent.click(btn);
    expect(toast().textContent).toMatch(/Cast Entangle · level 2 slot · 2 left/);
    expect(slotLabel(2)).toMatch(/2 of 3 left/);
    expect(slotLabel(1)).toMatch(/0 of 4 left/);

    // Spend everything else from the slot rows.
    const rows = screen.getByRole('region', { name: 'Spell slots' });
    for (let i = 0; i < 2; i++) fireEvent.click(within(rows).getByRole('button', { name: /^Use a level 2 slot/ }));
    // Only one higher level (3) left: Higher still shows it.
    fireEvent.click(within(cardOf('Entangle')).getByRole('button', { name: 'Cast Entangle at a higher level' }));
    expect(within(cardOf('Entangle')).getAllByRole('button', { name: /^Cast Entangle with/ }).map((b) => b.textContent)).toEqual(['Lv 3 (2)']);
    for (let i = 0; i < 2; i++) fireEvent.click(within(rows).getByRole('button', { name: /^Use a level 3 slot/ }));
    const grey = useOf('Entangle');
    expect(grey).toHaveProperty('disabled', true);
    expect(grey.textContent).toBe('Use ');
    expect(within(cardOf('Entangle')).getByText('No slots left: they come back on a Long Rest')).toBeTruthy();
    expect(within(cardOf('Entangle')).queryByRole('button', { name: /higher level/ })).toBeNull();
    const before = toast().textContent;
    fireEvent.click(grey);
    expect(toast().textContent).toBe(before);
    await waitFor(async () => expect(await saved('druid5')).toEqual({ 'slots:1': { spent: 4 }, 'slots:2': { spent: 3 }, 'slots:3': { spent: 2 } }));
  });

  it('Higher lists only free levels at or above the spell level and spends the one picked; Escape closes it', async () => {
    await open({ ...druid5(data), resources: { 'slots:2': { spent: 3 } } });
    const card = cardOf('Entangle');
    const more = within(card).getByRole('button', { name: 'Cast Entangle at a higher level' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(within(card).getAllByRole('button', { name: /^Cast Entangle with/ }).map((b) => b.textContent)).toEqual(['Lv 1 (4)', 'Lv 3 (2)']);
    fireEvent.keyDown(within(card).getByRole('button', { name: /level 3 slot/ }), { key: 'Escape' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(more);

    fireEvent.click(more);
    fireEvent.click(within(card).getByRole('button', { name: /^Cast Entangle with a level 3 slot/ }));
    expect(toast().textContent).toMatch(/Cast Entangle · level 3 slot · 1 left/);
    expect(slotLabel(3)).toMatch(/1 of 2 left/);
    expect(slotLabel(1)).toMatch(/4 of 4 left/);
    expect(more.getAttribute('aria-expanded')).toBe('false');

    // Moonbeam (level 2, level 2 slots spent) never offers level 1; level 3 is still free, so Higher stays with just Lv 3.
    expect(useOf('Moonbeam').textContent).toBe('Use (Lv 3 · 1 left)');
    fireEvent.click(within(cardOf('Moonbeam')).getByRole('button', { name: 'Cast Moonbeam at a higher level' }));
    expect(within(cardOf('Moonbeam')).getAllByRole('button', { name: /^Cast Moonbeam with/ }).map((b) => b.textContent)).toEqual(['Lv 3 (1)']);
  });

  it('cantrips show Cast, which changes no counters; ritual spells keep the ritual note', async () => {
    await open(druid5(data));
    const card = cardOf('Druidcraft');
    expect(within(card).queryByRole('button', { name: /^Use / })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Cast Druidcraft (cantrip, no slot used)' }));
    expect(toast().textContent).toMatch(/Cast Druidcraft · cantrip, no slot used/);
    expect(within(toast()).queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(slotLabel(1)).toMatch(/4 of 4 left/);
    expect(await saved('druid5')).toEqual({});
  });

  it('Warlock: Use spends a Pact slot, no Higher control, and the out-of-slots text says Short or Long Rest', async () => {
    await open(warlock5());
    const btn = useOf('Hex');
    expect(btn.textContent).toBe('Use (Pact · 2 left)');
    expect(within(cardOf('Hex')).queryByRole('button', { name: /higher level/ })).toBeNull();
    fireEvent.click(btn);
    expect(toast().textContent).toMatch(/Cast Hex · Pact slot \(level 3\) · 1 left/);
    fireEvent.click(useOf('Hellish Rebuke'));
    await waitFor(async () => expect(await saved('warlock5')).toEqual({ 'pact-slots': { spent: 2 } }));
    expect(useOf('Hex')).toHaveProperty('disabled', true);
    expect(within(cardOf('Hex')).getByText('No slots left: they come back on a Short or Long Rest')).toBeTruthy();
    fireEvent.click(within(toast()).getByRole('button', { name: 'Undo' }));
    expect(useOf('Hex').textContent).toBe('Use (Pact · 1 left)');
  });

  it('fires the card-used event (for #50) on every successful Use / Cast, not on a refused tap', async () => {
    await open({ ...druid5(data), resources: { 'slots:2': { spent: 3 }, 'slots:3': { spent: 2 } } });
    const seen: CardUsedDetail[] = [];
    const onUsed = (e: Event) => seen.push((e as CustomEvent<CardUsedDetail>).detail);
    document.addEventListener(CARD_USED_EVENT, onUsed);
    try {
      fireEvent.click(useOf('Entangle'));
      fireEvent.click(within(cardOf('Druidcraft')).getByRole('button', { name: /^Cast Druidcraft/ }));
      fireEvent.click(useOf('Moonbeam')); // disabled: nothing
      expect(seen.map((d) => [d.card.id, d.kind, d.poolKey, d.slotLevel])).toEqual([
        ['spell-entangle', 'spell', 'slots:1', 1],
        ['spell-druidcraft', 'cantrip', undefined, undefined],
      ]);
    } finally {
      document.removeEventListener(CARD_USED_EVENT, onUsed);
    }
  });
});
