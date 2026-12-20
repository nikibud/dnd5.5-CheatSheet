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
import { druid5, monk5 } from './testCharacters.ts';
import { parseAmount } from './HealthPanel.tsx';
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
  location.hash = `#/character/${record.id}`;
  const view = render(<CharacterView />);
  await screen.findByRole('tablist', { name: 'Character sections' });
  return view;
}

const panel = () => screen.getByRole('region', { name: 'Hit Points' });
const inPanel = () => within(panel());
const status = () => document.querySelector('.use-toast-region') as HTMLElement;
const saved = async (id: string) => (await getCharacter(id))!.health;
const type = (label: string | RegExp, value: string) => fireEvent.input(inPanel().getByRole('textbox', { name: label }), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(inPanel().getByRole('button', { name }));
const hpText = () => {
  const hp = panel().querySelector('.hp-numbers .visually-hidden')!.textContent;
  const temp = panel().querySelector('.hp-temp');
  return temp ? `${hp}, ${/\+(\d+)/.exec(temp.textContent!)![1]} temporary` : hp;
};

describe('parseAmount', () => {
  it('accepts whole numbers only', () => {
    expect(parseAmount(' 12 ')).toBe(12);
    expect(parseAmount('0')).toBeUndefined();
    expect(parseAmount('-3')).toBeUndefined();
    expect(parseAmount('4.5')).toBeUndefined();
    expect(parseAmount('')).toBeUndefined();
    expect(parseAmount('1000', 999)).toBeUndefined();
  });
});

describe('HP block on the character page', () => {
  it('an old character (no HP saved) opens with "Set max HP"; setting it saves full HP', async () => {
    const record = druid5(data);
    expect(record.health).toBeUndefined();
    await open(record);
    expect(inPanel().getByText(/doesn’t know your Constitution/)).toBeTruthy();
    expect(inPanel().queryByRole('button', { name: 'Damage' })).toBeNull();

    type(/^Max HP/, 'abc');
    press('Set max HP');
    expect(inPanel().getByRole('alert').textContent).toMatch(/whole number from 1 to 999/);
    expect(await saved(record.id)).toBeUndefined();

    type(/^Max HP/, '31');
    press('Set max HP');
    expect(hpText()).toBe('31 of 31 HP');
    await waitFor(async () => expect(await saved(record.id)).toEqual({ maxHp: 31, hp: 31, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0 }));
  });

  it('temp HP first, 0 HP shows death saves, healing clears them, Undo works', async () => {
    const record = { ...monk5(data), health: { maxHp: 31, hp: 31, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0 } };
    await open(record);

    type('Amount of HP', '5');
    press('Temp HP');
    expect(hpText()).toBe('31 of 31 HP, 5 temporary');
    type('Amount of HP', '3');
    press('Temp HP');
    expect(status().textContent).toMatch(/don’t add up: you keep the higher amount \(5\)/);

    type('Amount of HP', '7');
    press('Damage');
    expect(hpText()).toBe('29 of 31 HP');
    expect(status().textContent).toMatch(/Took 7 damage \(5 from temporary HP\)\. 29\/31 HP\./);
    expect(inPanel().getByRole('textbox', { name: 'Amount of HP' })).toHaveProperty('value', '');

    press('Heal');
    expect(inPanel().getByRole('alert').textContent).toMatch(/Type the healing/);

    type('Amount of HP', '40');
    press('Damage');
    expect(hpText()).toBe('0 of 31 HP, low');
    expect(inPanel().getByText(/Unconscious, make Death Saving Throws/)).toBeTruthy();
    const saves = inPanel().getByRole('group', { name: 'Death Saving Throws' });
    fireEvent.click(within(saves).getByRole('button', { name: 'Failure 1' }));
    fireEvent.click(within(saves).getByRole('button', { name: 'Success 1' }));
    expect(within(saves).getByRole('group', { name: /failures: 1 of 3/ })).toBeTruthy();
    await waitFor(async () => expect((await saved(record.id))?.deathSaves).toEqual({ successes: 1, failures: 1 }));

    type('Amount of HP', '3');
    press('Damage');
    expect(within(saves).getByRole('group', { name: /failures: 2 of 3/ })).toBeTruthy();
    fireEvent.click(within(status()).getByRole('button', { name: 'Undo' }));
    expect(within(saves).getByRole('group', { name: /failures: 1 of 3/ })).toBeTruthy();

    type('Amount of HP', '4');
    press('Heal');
    expect(hpText()).toBe('4 of 31 HP, low');
    expect(inPanel().queryByRole('group', { name: 'Death Saving Throws' })).toBeNull();
    await waitFor(async () => expect(await saved(record.id)).toMatchObject({ hp: 4, tempHp: 0, deathSaves: { successes: 0, failures: 0 } }));
  });

  it('conditions with icons and Exhaustion levels; Long Rest restores HP and lowers Exhaustion by 1', async () => {
    const record = { ...druid5(data), health: { maxHp: 30, hp: 12, tempHp: 3, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0 } };
    await open(record);
    press('Add');
    const poisoned = inPanel().getByRole('button', { name: 'Poisoned' });
    expect(poisoned.getAttribute('aria-pressed')).toBe('false');
    expect(poisoned.querySelector('[aria-hidden="true"]')!.textContent).toBe('🤢');
    fireEvent.click(poisoned);
    expect(poisoned.getAttribute('aria-pressed')).toBe('true');
    press('Exhaustion: one level more');
    press('Exhaustion: one level more');
    const list = panel().querySelector('.cond-list') as HTMLElement;
    expect(list.textContent).toMatch(/Poisoned/);
    expect(list.textContent).toMatch(/Exhaustion 2.*−4 to D20 Tests, −10 ft Speed/);
    await waitFor(async () => expect(await saved(record.id)).toMatchObject({ conditions: ['poisoned'], exhaustion: 2 }));

    const rests = screen.getByRole('region', { name: /Uses & rests/ });
    fireEvent.click(within(rests).getByRole('button', { name: /Long Rest/ }));
    expect(within(rests).getByText(/HP back to max/)).toBeTruthy();
    fireEvent.click(within(rests).getByRole('button', { name: 'Take Long Rest' }));
    expect(hpText()).toBe('30 of 30 HP');
    expect(list.textContent).toMatch(/Exhaustion 1/);
    expect(list.textContent).toMatch(/Poisoned/);
    await waitFor(async () => expect(await saved(record.id)).toMatchObject({ hp: 30, tempHp: 0, exhaustion: 1, conditions: ['poisoned'] }));

    fireEvent.click(within(status()).getByRole('button', { name: 'Undo' }));
    expect(hpText()).toBe('12 of 30 HP, 3 temporary');
    await waitFor(async () => expect(await saved(record.id)).toMatchObject({ hp: 12, tempHp: 3, exhaustion: 2 }));

    fireEvent.click(poisoned);
    expect(list.textContent).not.toMatch(/Poisoned/);
  });
});

describe('HP ring', () => {
  it('shows HP in a ring that turns low (flickering red) at 8 HP or less', async () => {
    const health = { maxHp: 30, hp: 9, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0 };
    const view = await open({ ...druid5(data), health });
    const ring = () => view.container.querySelector('.hp-ring')!;
    expect(ring()).toBeTruthy();
    expect(ring().classList.contains('hp-ring--low')).toBe(false);
    expect(within(panel()).getByText('9 of 30 HP')).toBeTruthy();
    fireEvent.input(within(panel()).getByRole('textbox', { name: 'Amount of HP' }), { target: { value: '1' } });
    fireEvent.click(within(panel()).getByRole('button', { name: /Damage/ }));
    await waitFor(() => expect(ring().classList.contains('hp-ring--low')).toBe(true));
    expect(within(panel()).getByText('8 of 30 HP, low')).toBeTruthy();
  });
});
