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

async function open(record: CharacterRecord, unlocked = true) {
  await addCharacter({ ...record, pin: await hashPin('1234') });
  if (unlocked) sessionStorage.setItem('dnd55.unlocked', JSON.stringify([record.id]));
  location.hash = `#/character/${record.id}`;
  render(<CharacterView />);
  if (unlocked) await screen.findByRole('tablist', { name: 'Character sections' });
}

const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 2, name });

describe('Edit on the character page (#76)', () => {
  it('is not there until the PIN is entered', async () => {
    await open(druid5(data), false);
    await screen.findByLabelText(/PIN/);
    expect(screen.queryByRole('button', { name: /Edit/ })).toBeNull();
    fireEvent.input(screen.getByLabelText(/PIN/), { target: { value: '1234' } });
    fireEvent.submit(screen.getByLabelText(/PIN/).closest('form')!);
    expect(await screen.findByRole('button', { name: /Edit/ })).toBeTruthy();
  });

  it('a level 5 Druid swaps Entangle for Plant Growth and the page shows it', async () => {
    const r = druid5(data);
    await open(r);
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }));
    await heading('What do you want to change?');
    expect(screen.getByText(/Species, background, class, subclass and ability scores stay as they are/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Change Spells' }));
    await heading('Spells');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Entangle/ }));
    // Level 3 spells are on offer, level 4 not.
    expect(screen.queryByRole('checkbox', { name: /^Ice Storm/ })).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Pick 1 more spell.');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Plant Growth/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await heading('What do you want to change?');
    const changes = screen.getByRole('region', { name: 'Your changes' });
    expect(changes.textContent).toContain('New: Plant Growth');
    expect(changes.textContent).toContain('Removed: Entangle');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect((await screen.findByText('Changes saved.')).closest('[role=status]')!.textContent).toContain('New: Plant Growth');
    await waitFor(async () => expect((await getCharacter(r.id))!.spells.prepared).toContain('spell-plant-growth'));
    expect((await getCharacter(r.id))!.spells.prepared).not.toContain('spell-entangle');
    fireEvent.click(screen.getByRole('tab', { name: /Spells/ }));
    expect(screen.getByRole('heading', { name: 'Plant Growth' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Entangle' })).toBeNull();
  });

  it('can’t save while a section has problems', async () => {
    await open(druid5(data));
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Change Spells' }));
    await heading('Spells');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Entangle/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await heading('What do you want to change?');
    expect(screen.getByText('Pick 1 more spell.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Fix the sections marked above first.');
  });

  it('a Fighter swaps a weapon and its mastery card changes', async () => {
    const r = character('fighter', 1, {
      choices: { ...emptyDraft().choices, speciesFeats: { 'species-human-versatile': 'feat-alert' },
        classOptions: { 'feature-fighter-fighting-style': ['feat-dueling'] },
        weaponMasteries: ['greatsword', 'handaxe', 'longsword'] },
    });
    await open(r);
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Change Weapon Mastery' }));
    await heading('Weapon Mastery');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Handaxe/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /^Longbow/ }));
    const cards = screen.getByRole('heading', { name: /Your mastery cards/ });
    expect(cards.textContent).toContain('3');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    const changes = within(await screen.findByRole('region', { name: 'Your changes' }));
    expect(changes.getByText(/Slow/)).toBeTruthy();
    expect(changes.getByText(/Vex/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(async () => expect((await getCharacter(r.id))!.features).toContain('weapon-mastery-slow'));
    expect((await getCharacter(r.id))!.features).not.toContain('weapon-mastery-vex');
  });
});
