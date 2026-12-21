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
import type { ClassId } from '../data/cardSchema.ts';

// Every class gets a tips file in the end (#52, #53), so the "no tips yet" case hides one class's file.
const noTips = vi.hoisted(() => new Set<string>());
vi.mock('./loadTactics.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./loadTactics.ts')>();
  return { ...real, hasTactics: (classId: ClassId) => !noTips.has(classId) && real.hasTactics(classId) };
});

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
  noTips.clear();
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

const tipTexts = (panel: HTMLElement) => [...panel.querySelectorAll('.tactics-tip .tactics-tip-text')].map((p) => p.textContent);
const summaries = (panel: HTMLElement) => [...panel.querySelectorAll('.tactics-tip-summary')].map((s) => s.textContent);

/** Opens a tip by tapping its summary row; returns its <details>. */
function expand(panel: HTMLElement, summary: string) {
  const row = within(panel).getByText(summary, { selector: '.tactics-tip-phrase' }).closest('summary')!;
  fireEvent.click(row);
  return row.closest('details')!;
}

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
    expect(summaries(panel)[0]).toBe('Entangle, then Wild Shape');
    expect(tipTexts(panel)[0]).toMatch(/^Open with Entangle, then use Wild Shape as a Bonus Action/);
    const links = within(panel).getAllByRole('button', { name: 'Entangle' });
    expect(links[0].getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('tips start collapsed to a summary phrase; tapping it opens the full text, tapping again closes it', async () => {
    const panel = await openTactics(borisWithEntangle());
    const all = [...panel.querySelectorAll('details')];
    expect(all.length).toBeGreaterThan(8);
    expect(all.every((d) => !d.open)).toBe(true);
    // The summary row is plain words: no card links in it, so a tap there never opens a card.
    for (const s of panel.querySelectorAll('summary')) expect(s.querySelector('button')).toBeNull();
    const details = expand(panel, 'Entangle, then Wild Shape');
    expect(details.open).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(details).getByRole('button', { name: 'Entangle' })).toBeTruthy();
    expect([...panel.querySelectorAll('details')].filter((d) => d.open)).toEqual([details]);
    fireEvent.click(details.querySelector('summary')!);
    expect(details.open).toBe(false);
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
    const general = opening.querySelector<HTMLDetailsElement>('details.tactics-fallback')!;
    expect(general.querySelector('summary')!.textContent).toBe('General idea Make enemies easy to hit');
    expect(general.open).toBe(false);
    expect(general.querySelector('.tactics-tip-text')!.textContent).toContain('a spell that makes enemies easier for your party to hit');
  });

  it('tapping a card name opens that card; Close (or Esc) returns to the tip', async () => {
    const panel = await openTactics(borisWithEntangle());
    const tip = expand(panel, 'Entangle, then Wild Shape');
    const link = within(tip).getByRole('button', { name: 'Wild Shape' });
    fireEvent.click(link);
    const sheet = await screen.findByRole('dialog', { name: 'Wild Shape' });
    // The real card, with its name button (tap to flip) and the same Use button as the other tabs.
    const nameButton = within(sheet).getByRole('button', { name: 'Wild Shape' });
    expect(nameButton.closest('article')?.className).toContain('card--bonus-action');
    expect(within(sheet).getByRole('button', { name: /^Use/ })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(link);
    expect(tip.open).toBe(true);

    fireEvent.click(within(panel).getAllByRole('button', { name: 'Entangle' })[0]);
    const again = await screen.findByRole('dialog', { name: 'Entangle' });
    await act(async () => {
      fireEvent(again, new Event('cancel', { cancelable: true }));
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('classes without tips yet have no Tactics tab', async () => {
    noTips.add('monk');
    await addCharacter({ ...monk5(data), pin: await hashPin('1234') });
    sessionStorage.setItem('dnd55.unlocked', JSON.stringify(['monk5']));
    location.hash = '#/character/monk5?tab=tactics';
    render(<CharacterView />);
    await screen.findByRole('tablist', { name: 'Character sections' });
    expect(screen.queryByRole('tab', { name: /Tactics/ })).toBeNull();
    expect(screen.getByRole('tabpanel').id).toBe('char-panel-actions');
  });
});
