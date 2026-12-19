import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { ExportButton, ImportCharacter } from './Backup.tsx';
import { Home } from '../screens/Home.tsx';
import { addCharacter, closeCharacterDb, getCharacter, listCharacters } from './store.ts';
import { exportJson } from './exportImport.ts';
import { clearCardCache } from '../data/loadCards.ts';
import { clearRulesDataCache } from './useRulesData.ts';
import { dataFetch } from './testData.ts';
import { fullRecord } from './testRecord.ts';
import type { CharacterRecord } from './schema.ts';

beforeEach(() => {
  vi.stubGlobal('fetch', dataFetch());
});

afterEach(async () => {
  cleanup();
  clearCardCache();
  clearRulesDataCache();
  vi.unstubAllGlobals();
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
});

const pick = (text: string, name = 'x.dnd55.json') => {
  const input = screen.getByLabelText('Character backup file') as HTMLInputElement;
  const file = new File([text], name, { type: 'application/json' });
  fireEvent.change(input, { target: { files: [file] } });
};

describe('Import character on Home', () => {
  it('imports a file: the character appears in the list with all its data', async () => {
    const r = fullRecord();
    render(<Home />);
    await screen.findByText('No characters on this phone yet.');
    pick(exportJson(r));
    await screen.findByRole('heading', { name: /Mira Thornbloom imported/ });
    expect(screen.getByText(/with its PIN lock/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Mira Thornbloom' }).getAttribute('href')).toBe('#/character/id-mira');
    await screen.findByRole('link', { name: /Mira Thornbloom\s*Level 3 Druid/ });
    expect(await getCharacter(r.id)).toEqual(r);
  });

  it('shows an error for a broken file and changes nothing', async () => {
    await addCharacter(fullRecord('Bree', 'b'));
    const before = await listCharacters();
    render(<ImportCharacter />);
    pick('{"format":"dnd55-character","formatVersion":1,"character":{"schemaVersion":1,"name":""}}');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Can’t import this file/);
    expect(alert.textContent).toMatch(/Nothing was changed/);
    expect(await listCharacters()).toEqual(before);
    fireEvent.click(within(alert).getByRole('button', { name: 'OK' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows an error for a file that isn’t JSON at all', async () => {
    render(<ImportCharacter />);
    pick('\x89PNG garbage', 'photo.png');
    expect((await screen.findByRole('alert')).textContent).toMatch(/isn’t a character file/);
    expect(await listCharacters()).toEqual([]);
  });

  it('name clash → Rename imports a copy as "Name (2)"', async () => {
    const existing = { ...fullRecord('Mira Thornbloom', 'old'), level: 1 };
    await addCharacter(existing);
    const onImported = vi.fn();
    render(<ImportCharacter onImported={onImported} />);
    pick(exportJson(fullRecord('mira thornbloom', 'other-phone')));
    const dialog = await screen.findByRole('dialog', { name: /“Mira Thornbloom” is already on this phone/ });
    const nameInput = within(dialog).getByLabelText('New name for the imported character') as HTMLInputElement;
    expect(nameInput.value).toBe('mira thornbloom (2)');
    fireEvent.input(nameInput, { target: { value: 'Mira the Second' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import as new name' }));
    await screen.findByRole('heading', { name: /Mira the Second imported/ });
    const list = await listCharacters();
    expect(list.map((c) => c.name)).toEqual(['Mira the Second', 'Mira Thornbloom']);
    expect(await getCharacter('old')).toEqual(existing);
    expect(onImported).toHaveBeenCalledOnce();
  });

  it('name clash → rename to another taken name is refused with a message', async () => {
    await addCharacter(fullRecord('Mira', 'a'));
    await addCharacter(fullRecord('Bree', 'b'));
    render(<ImportCharacter />);
    pick(exportJson(fullRecord('Mira', 'c')));
    const dialog = await screen.findByRole('dialog');
    fireEvent.input(within(dialog).getByLabelText(/New name/), { target: { value: 'BREE' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import as new name' }));
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/already a character called/);
    expect(await listCharacters()).toHaveLength(2);
  });

  it('name clash → Replace asks to confirm, then replaces', async () => {
    await addCharacter({ ...fullRecord('Mira', 'old'), level: 1 });
    const incoming: CharacterRecord = fullRecord('Mira', 'new');
    render(<ImportCharacter />);
    pick(exportJson(incoming));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace…' }));
    expect(within(dialog).getByText(/can’t be undone/)).toBeTruthy();
    // Back keeps everything.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace…' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, replace' }));
    await screen.findByRole('heading', { name: /Mira replaced/ });
    expect((await listCharacters()).map((c) => c.id)).toEqual(['new']);
    expect(await getCharacter('new')).toEqual(incoming);
  });

  it('name clash → Cancel changes nothing', async () => {
    await addCharacter(fullRecord('Mira', 'old'));
    render(<ImportCharacter />);
    pick(exportJson(fullRecord('Mira', 'new')));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((await listCharacters()).map((c) => c.id)).toEqual(['old']);
  });

  it('warns about cards this app doesn’t know but keeps them', async () => {
    const r = { ...fullRecord(), features: [...fullRecord().features, 'feature-from-the-future'] };
    render(<ImportCharacter />);
    pick(exportJson(r));
    expect(await screen.findByText(/feature-from-the-future/)).toBeTruthy();
    expect((await getCharacter(r.id))?.features).toContain('feature-from-the-future');
  });
});

describe('ExportButton', () => {
  it('says where the file went', async () => {
    const share = vi.fn(async () => {});
    render(<ExportButton record={fullRecord()} env={{ nav: { share, canShare: () => true } }} />);
    fireEvent.click(screen.getByRole('button', { name: /Export backup/ }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Sent Mira Thornbloom\.dnd55\.json/));
    expect(share).toHaveBeenCalledOnce();
  });
});
