import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { CharacterView } from '../character/CharacterView.tsx';
import { addCharacter, closeCharacterDb } from '../character/store.ts';
import { hashPin } from '../character/pin.ts';
import { clearCardCache } from '../data/loadCards.ts';
import { clearRulesDataCache } from '../character/useRulesData.ts';
import { data, dataFetch } from '../character/testData.ts';
import { monk5 } from '../character/testCharacters.ts';
import type { CharacterRecord } from '../character/schema.ts';
import { boris, borisWithEntangle } from './testBoris.ts';
import { druid1 } from './testDruid1.ts';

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

async function openTactics(record: CharacterRecord) {
  await addCharacter({ ...record, pin: await hashPin('1234') });
  sessionStorage.setItem('dnd55.unlocked', JSON.stringify([record.id]));
  location.hash = `#/character/${record.id}?tab=tactics`;
  render(<CharacterView />);
  await screen.findByRole('tablist', { name: 'Character sections' });
  const panel = screen.getByRole('tabpanel');
  expect(panel.id).toBe('char-panel-tactics');
  await within(panel).findByRole('heading', { name: 'Opening move' });
  return panel;
}

const tipTexts = (panel: HTMLElement) => [...panel.querySelectorAll('.tactics-tip')].map((li) => li.textContent);

describe('Tactics tab', () => {
  it('Boris with Entangle: four groups, the Entangle + Wild Shape tip first, card names as links', async () => {
    const panel = await openTactics(borisWithEntangle());
    expect(within(panel).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Opening move',
      'Every turn',
      'When things go wrong',
      'Out of combat',
    ]);
    expect(within(panel).getByText(/level 5 Druid \(Circle of the Moon\)/)).toBeTruthy();
    expect(tipTexts(panel)[0]).toMatch(/^Open with Entangle, then use Wild Shape as a Bonus Action/);
    const links = within(panel).getAllByRole('button', { name: 'Entangle' });
    expect(links[0].getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('Boris without Entangle: that tip is hidden', async () => {
    const panel = await openTactics(boris());
    expect(tipTexts(panel).some((t) => t?.includes('Entangle'))).toBe(false);
    expect(within(panel).queryByRole('button', { name: 'Entangle' })).toBeNull();
    expect(tipTexts(panel).some((t) => t?.includes('Moonbeam'))).toBe(true);
  });

  it('a level 1 Druid: no Wild Shape tips, and the empty Opening move group shows a general tip', async () => {
    const panel = await openTactics(druid1(data));
    expect(tipTexts(panel).some((t) => t?.includes('Wild Shape'))).toBe(false);
    const opening = within(panel).getByRole('heading', { name: 'Opening move' }).closest('section')!;
    expect(opening.querySelector('.tactics-tip')).toBeNull();
    expect(opening.textContent).toContain('General idea');
    expect(opening.textContent).toContain('a spell that makes enemies easier for your party to hit');
  });

  it('tapping a card name opens that card; Close (or Esc) returns to the tip', async () => {
    const panel = await openTactics(borisWithEntangle());
    const link = within(panel).getAllByRole('button', { name: 'Wild Shape' })[0];
    fireEvent.click(link);
    const sheet = await screen.findByRole('dialog', { name: 'Wild Shape' });
    // The real card, with its name button (tap to flip) and the same Use button as the other tabs.
    const nameButton = within(sheet).getByRole('button', { name: 'Wild Shape' });
    expect(nameButton.closest('article')?.className).toContain('card--bonus-action');
    expect(within(sheet).getByRole('button', { name: /^Use/ })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(link);

    fireEvent.click(within(panel).getAllByRole('button', { name: 'Entangle' })[0]);
    const again = await screen.findByRole('dialog', { name: 'Entangle' });
    await act(async () => {
      fireEvent(again, new Event('cancel', { cancelable: true }));
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('classes without tips yet have no Tactics tab', async () => {
    await addCharacter({ ...monk5(data), pin: await hashPin('1234') });
    sessionStorage.setItem('dnd55.unlocked', JSON.stringify(['monk5']));
    location.hash = '#/character/monk5?tab=tactics';
    render(<CharacterView />);
    await screen.findByRole('tablist', { name: 'Character sections' });
    expect(screen.queryByRole('tab', { name: /Tactics/ })).toBeNull();
    expect(screen.getByRole('tabpanel').id).toBe('char-panel-actions');
  });
});
