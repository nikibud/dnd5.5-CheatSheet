import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { CharacterView } from './CharacterView.tsx';
import { addCharacter, closeCharacterDb, getCharacter, updateInventory } from './store.ts';
import { hashPin } from './pin.ts';
import { clearCardCache } from '../data/loadCards.ts';
import { clearRulesDataCache } from './useRulesData.ts';
import { data, dataFetch } from './testData.ts';
import { monk5 } from './testCharacters.ts';
import { character } from './testLevels.ts';
import { emptyDraft } from './rules.ts';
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
  render(<CharacterView />);
  await screen.findByRole('tablist', { name: 'Character sections' });
}

const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 2, name });
const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));

describe('Level Up on the character page', () => {
  it('Druid 2 → 3: asks for the subclass, then a new spell, shows the new cards, saves, and can be undone', async () => {
    const r = character('druid', 2, { choices: { ...emptyDraft().choices, classOrders: { 'feature-druid-primal-order': 'Warden' } } });
    await open(r);
    fireEvent.click(screen.getByRole('button', { name: /Level Up to 3/ }));
    await heading('Pick your subclass');
    expect(screen.getByText(/Level 2 →/)).toBeTruthy();
    expect(screen.getByText('Step 1 of 3')).toBeTruthy();
    next();
    expect((await screen.findByRole('alert')).textContent).toContain('Pick a Druid subclass.');
    fireEvent.click(screen.getByRole('radio', { name: /Circle of the Land/ }));
    next();

    await heading('Spells');
    expect(screen.getByText(/1 more prepared spell/)).toBeTruthy();
    // Level 2 spells are on offer at Druid 3, level 3 spells are not.
    expect(screen.getByRole('checkbox', { name: /^Moonbeam/ })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /^Call Lightning/ })).toBeNull();
    next();
    expect((await screen.findByRole('alert')).textContent).toContain('Pick 1 more spell.');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Moonbeam/ }));
    next();

    await heading('Check and level up');
    const numbers = screen.getByRole('region', { name: 'Numbers that go up' });
    expect(within(numbers).getByText('Level 2 slots')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Circle of the Land Spells' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Moonbeam' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Level up to 3' }));

    await screen.findByText('Level 3 reached.');
    expect(document.querySelector('.char-class')!.textContent).toBe('Level 3 Druid · Circle of the Land');
    await waitFor(async () => expect((await getCharacter(r.id))!.level).toBe(3));
    const saved = (await getCharacter(r.id))!;
    expect(saved.subclassId).toBe('circle-of-the-land');
    expect(saved.spells.prepared).toContain('spell-moonbeam');
    expect(saved.levelHistory.map((e) => e.level)).toEqual([2, 3]);

    fireEvent.click(screen.getByRole('button', { name: 'Undo last level up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to level 2' }));
    await waitFor(() => expect(document.querySelector('.char-class')!.textContent).toBe('Level 2 Druid'));
    await waitFor(async () => expect((await getCharacter(r.id))!.level).toBe(2));
    expect((await getCharacter(r.id))!.levelHistory).toHaveLength(1);
  });

  it('Monk 5 → 6: straight to the review; Focus Points go to 6 and the spent ones stay spent', async () => {
    const r = { ...monk5(data), resources: { 'feature-monk-monks-focus': { spent: 2 } } };
    await open(r);
    // Something saved elsewhere meanwhile (inventory) must survive the Level Up save.
    await updateInventory(r.id, [{ id: 'i1', name: 'Rope', quantity: 1, notes: '', equipped: false }]);
    const panel = () => screen.getByRole('region', { name: /Uses & rests/ });
    expect(panel().querySelector('[data-pool="feature-monk-monks-focus"]')!.textContent).toContain('3');
    fireEvent.click(screen.getByRole('button', { name: /Level Up to 6/ }));
    await heading('Check and level up');
    expect(screen.getByText('Step 1 of 1')).toBeTruthy();
    const numbers = screen.getByRole('region', { name: 'Numbers that go up' });
    expect(within(numbers).getByText('Focus Points').nextElementSibling!.textContent).toBe('5 → 6');
    fireEvent.click(screen.getByRole('button', { name: 'Level up to 6' }));
    await screen.findByText('Level 6 reached.');
    expect(screen.getAllByLabelText(/Focus Points: 4 of 6 left/).length).toBeGreaterThan(0);
    await waitFor(async () => expect((await getCharacter(r.id))!.level).toBe(6));
    const saved = (await getCharacter(r.id))!;
    expect(saved.resources).toEqual({ 'feature-monk-monks-focus': { spent: 2 } });
    expect(saved.inventory).toHaveLength(1);
  });

  it('Cancel leaves the character as it was; no Level Up button at 20', async () => {
    const r = character('druid', 2, { choices: { ...emptyDraft().choices, classOrders: { 'feature-druid-primal-order': 'Warden' } } });
    await open(r);
    fireEvent.click(screen.getByRole('button', { name: /Level Up to 3/ }));
    await heading('Pick your subclass');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await screen.findByRole('tablist', { name: 'Character sections' });
    expect((await getCharacter(r.id))!.level).toBe(2);
    cleanup();

    await open(character('barbarian', 20, { subclassId: 'path-of-the-berserker' }));
    expect(screen.queryByRole('button', { name: /Level Up/ })).toBeNull();
    expect(screen.getByText(/Level 20: the highest level/)).toBeTruthy();
  });

  it('#70 Fighter 3 → 4: Weapon Mastery asks for a 4th weapon, the new card shows up, and the Graze card lands on the Actions tab', async () => {
    const r = character('fighter', 3, { subclassId: 'champion', choices: { ...emptyDraft().choices, classOptions: { 'feature-fighter-fighting-style': ['feat-defense'] }, weaponMasteries: ['handaxe', 'longsword', 'maul'] } });
    await open(r);
    fireEvent.click(screen.getByRole('button', { name: /Level Up to 4/ }));
    await heading('New choices');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Ability Score Improvement/ }));
    next();
    await heading('Weapon Mastery');
    expect(screen.getByText(/you master 4 kinds of weapons \(was 3\)/)).toBeTruthy();
    expect(screen.getByText('3 of 4 weapons picked')).toBeTruthy();
    next();
    expect((await screen.findByRole('alert')).textContent).toContain('Pick 1 more weapon.');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Greatsword/ }));
    next();
    await heading('Check and level up');
    expect(screen.getByRole('button', { name: 'Graze' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Level up to 4' }));
    await screen.findByText('Level 4 reached.');
    expect((await getCharacter(r.id))?.choices.weaponMasteries).toEqual(['handaxe', 'longsword', 'maul', 'greatsword']);
    expect(within(screen.getByRole('tabpanel')).getByRole('button', { name: 'Graze' })).toBeTruthy();
  });
});
