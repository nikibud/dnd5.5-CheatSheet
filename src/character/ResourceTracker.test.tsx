import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { CharacterView } from './CharacterView.tsx';
import { addCharacter, closeCharacterDb, getCharacter, updateResources } from './store.ts';
import { hashPin } from './pin.ts';
import { clearCardCache } from '../data/loadCards.ts';
import { clearRulesDataCache } from './useRulesData.ts';
import { data, dataFetch } from './testData.ts';
import { druid5, monk5 } from './testCharacters.ts';
import { exportJson, parseExport } from './exportImport.ts';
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

async function open(record: CharacterRecord, hash = '') {
  await addCharacter({ ...record, pin: await hashPin('1234') });
  sessionStorage.setItem('dnd55.unlocked', JSON.stringify([record.id]));
  location.hash = `#/character/${record.id}${hash}`;
  const view = render(<CharacterView />);
  await screen.findByRole('tablist', { name: 'Character sections' });
  return view;
}

const panel = () => screen.getByRole('region', { name: /Uses & rests/ });
const row = (key: string) => panel().querySelector(`[data-pool="${key}"]`) as HTMLElement;
const useBtn = (key: string) => within(row(key)).getByRole('button', { name: /^Use / });
const status = () => document.querySelector('.use-toast-region') as HTMLElement;
const saved = async (id: string) => (await getCharacter(id))!.resources;

describe('Uses & rests panel', () => {
  it('Monk: spend Focus Points, blocked at 0 with a hint, Short Rest gives them all back, survives a reopen', async () => {
    const view = await open(monk5(data));
    const focus = useBtn('feature-monk-monks-focus');
    expect(focus.getAttribute('aria-label')).toBe("Use 1 Focus Point (Monk's Focus, Focus Points: 5 of 5 left)");
    for (let i = 0; i < 5; i++) fireEvent.click(useBtn('feature-monk-monks-focus'));
    expect(useBtn('feature-monk-monks-focus').getAttribute('aria-label')).toMatch(/0 of 5 left/);
    expect(useBtn('feature-monk-monks-focus').getAttribute('aria-disabled')).toBe('true');
    await waitFor(async () => expect(await saved('monk5')).toEqual({ 'feature-monk-monks-focus': { spent: 5 } }));

    fireEvent.click(useBtn('feature-monk-monks-focus'));
    expect(status().textContent).toMatch(/No Focus Points left\. They come back on a Short or Long Rest\./);
    expect(await saved('monk5')).toEqual({ 'feature-monk-monks-focus': { spent: 5 } });

    // Close and reopen the app: the counters are still spent.
    view.unmount();
    await closeCharacterDb();
    render(<CharacterView />);
    await screen.findByRole('tablist', { name: 'Character sections' });
    expect(useBtn('feature-monk-monks-focus').getAttribute('aria-label')).toMatch(/0 of 5 left/);

    fireEvent.click(screen.getByRole('button', { name: /Short Rest/ }));
    expect(useBtn('feature-monk-monks-focus').getAttribute('aria-label')).toMatch(/5 of 5 left/);
    expect(status().textContent).toMatch(/Short Rest done\. Back: 5 Focus Points\./);
    await waitFor(async () => expect(await saved('monk5')).toEqual({}));
  });

  it('a card with `spends` offers "Use (–1 Focus Point)" and Undo puts it back', async () => {
    await open(monk5(data), '?tab=bonus');
    const flurry = screen.getByRole('heading', { name: 'Flurry of Blows' }).closest('article')!;
    const btn = within(flurry).getByRole('button', { name: /^Use Flurry of Blows/ });
    expect(btn.textContent).toBe('Use (–1 Focus Point)');
    fireEvent.click(btn);
    expect(useBtn('feature-monk-monks-focus').getAttribute('aria-label')).toMatch(/4 of 5 left/);
    expect(status().textContent).toMatch(/Used 1 Focus Point/);
    fireEvent.click(within(status()).getByRole('button', { name: 'Undo' }));
    expect(useBtn('feature-monk-monks-focus').getAttribute('aria-label')).toMatch(/5 of 5 left/);
    await waitFor(async () => expect(await saved('monk5')).toEqual({}));
  });

  it('Druid: Short Rest gives back one Wild Shape, not spell slots; Long Rest (after confirming) gives back everything', async () => {
    await open(druid5(data), '?tab=spells');
    fireEvent.click(useBtn('feature-druid-wild-shape'));
    fireEvent.click(useBtn('feature-druid-wild-shape'));
    const slots = screen.getByRole('region', { name: 'Spell slots' });
    fireEvent.click(within(slots).getByRole('button', { name: /Use a level 1 slot/ }));
    // Cast Moonbeam with a level 3 slot from its card (#48: "Higher" opens the upcast row).
    const moon = screen.getByRole('heading', { name: 'Moonbeam' }).closest('article')!;
    fireEvent.click(within(moon).getByRole('button', { name: 'Cast Moonbeam at a higher level' }));
    expect(within(moon).getAllByRole('button', { name: /^Cast Moonbeam with/ }).map((b) => b.textContent)).toEqual(['Lv 2 (3)', 'Lv 3 (2)']);
    fireEvent.click(within(moon).getByRole('button', { name: /^Cast Moonbeam with a level 3 slot/ }));
    expect(within(slots).getByRole('button', { name: /Use a level 3 slot/ }).getAttribute('aria-label')).toMatch(/1 of 2 left/);

    fireEvent.click(screen.getByRole('button', { name: /Short Rest/ }));
    expect(useBtn('feature-druid-wild-shape').getAttribute('aria-label')).toMatch(/1 of 2 left/);
    expect(within(slots).getByRole('button', { name: /Use a level 1 slot/ }).getAttribute('aria-label')).toMatch(/3 of 4 left/);
    await waitFor(async () => expect(await saved('druid5')).toEqual({ 'feature-druid-wild-shape': { spent: 1 }, 'slots:1': { spent: 1 }, 'slots:3': { spent: 1 } }));

    fireEvent.click(screen.getByRole('button', { name: /Long Rest/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(useBtn('feature-druid-wild-shape').getAttribute('aria-label')).toMatch(/1 of 2 left/);
    fireEvent.click(screen.getByRole('button', { name: /Long Rest/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Take Long Rest' }));
    expect(useBtn('feature-druid-wild-shape').getAttribute('aria-label')).toMatch(/2 of 2 left/);
    expect(within(slots).getByRole('button', { name: /Use a level 3 slot/ }).getAttribute('aria-label')).toMatch(/2 of 2 left/);
    await waitFor(async () => expect(await saved('druid5')).toEqual({}));
  });
});

describe('store + export round trip', () => {
  it('updateResources saves only the counters; export/import keeps them (with a player-set max)', async () => {
    const r = { ...druid5(data), pin: await hashPin('1234') };
    await addCharacter(r);
    const counters = { 'feature-druid-wild-shape': { spent: 1 }, 'slots:2': { spent: 3 }, 'feature-bard-bardic-inspiration': { spent: 2, max: 4 } };
    await updateResources(r.id, counters);
    const back = (await getCharacter(r.id))!;
    expect(back.resources).toEqual(counters);
    expect(back.name).toBe(r.name);
    expect(parseExport(exportJson(back)).resources).toEqual(counters);
  });

  it('Wild Shape Use gives Temporary HP: Druid level, or 3 × level for Circle of the Moon', async () => {
    const health = async (id: string) => (await getCharacter(id))!.health;
    const view = await open(druid5(data));
    fireEvent.click(useBtn('feature-druid-wild-shape'));
    await waitFor(async () => expect((await health('druid5'))?.tempHp).toBe(5));
    expect(status().textContent).toContain('Wild Shape: 5 temporary HP');
    view.unmount();
    cleanup();
    await closeCharacterDb();
    globalThis.indexedDB = new IDBFactory();
    await open({ ...druid5(data), id: 'moon5', name: 'Moon Five', nameKey: 'moon five', subclassId: 'circle-of-the-moon' });
    fireEvent.click(useBtn('feature-druid-wild-shape'));
    await waitFor(async () => expect((await health('moon5'))?.tempHp).toBe(15));
  });
});
