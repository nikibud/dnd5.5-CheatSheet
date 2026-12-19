import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { CharacterView } from './CharacterView.tsx';
import { CharacterList } from './CharacterList.tsx';
import { Settings } from '../screens/Settings.tsx';
import { addCharacter, closeCharacterDb, getCharacter, listCharacters } from './store.ts';
import { hashPin, verifyPin, isValidPin } from './pin.ts';
import { changeMasterPin, getMasterPin, isUnlocked } from './lock.ts';
import { clearCardCache } from '../data/loadCards.ts';
import { clearRulesDataCache } from './useRulesData.ts';
import { buildRecord, emptyDraft } from './rules.ts';
import { data, dataFetch } from './testData.ts';
import type { CharacterRecord } from './schema.ts';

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
  vi.useRealTimers();
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
  location.hash = '';
});

async function saveCharacter(id: string, name: string, pin: string | null): Promise<CharacterRecord> {
  const record = {
    ...buildRecord(data, { ...emptyDraft(), name, classId: 'monk', level: 2, speciesId: 'human', backgroundId: 'soldier' }, { id, now: new Date() }),
    pin: pin === null ? null : await hashPin(pin),
  };
  await addCharacter(record);
  return record;
}

function openCharacter(id: string) {
  location.hash = `#/character/${id}`;
  return render(<CharacterView />);
}

const pinBox = (name = /PIN/) => screen.findByLabelText(name);
const typePin = async (pin: string) => {
  const box = await pinBox(/^Enter .*PIN$/);
  await act(async () => {
    fireEvent.input(box, { target: { value: pin } });
  });
};
const opened = () => screen.findByRole('heading', { level: 2, name: /^Features/ });

describe('PIN hashing', () => {
  it('stores a salted PBKDF2 hash, never the PIN itself', async () => {
    const a = await hashPin('1234');
    const b = await hashPin('1234');
    expect(a.algorithm).toBe('PBKDF2-SHA-256');
    expect(a.salt).not.toBe(b.salt); // random salt per PIN
    expect(a.hash).not.toBe(b.hash);
    expect(JSON.stringify(a)).not.toContain('1234');
    expect(await verifyPin('1234', a)).toBe(true);
    expect(await verifyPin('1235', a)).toBe(false);
    expect(await verifyPin('1234', { ...a, hash: 'not base64!' })).toBe(false);
    expect(await verifyPin('1234', null)).toBe(false);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('12345')).toBe(false);
    expect(isValidPin('０１２３')).toBe(false);
    await expect(hashPin('abcd')).rejects.toThrow();
  });
});

describe('Character PIN lock', () => {
  it('Home marks locked characters', async () => {
    await saveCharacter('a', 'Aria', '1111');
    render(<CharacterList />);
    expect(await screen.findByRole('link', { name: /Aria.*locked with a PIN/ })).toBeTruthy();
  });

  it('wrong PIN shows an error and does not open the character', async () => {
    await saveCharacter('a', 'Aria', '1111');
    openCharacter('a');
    expect(await screen.findByRole('heading', { name: /Aria is locked/ })).toBeTruthy();
    await typePin('9999');
    expect((await screen.findByRole('alert')).textContent).toContain('Wrong PIN');
    expect(screen.queryByRole('heading', { name: /^Features/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Lock$/ })).toBeNull();
    expect(isUnlocked('a')).toBe(false);
  });

  it('right PIN opens it, a reload keeps it open, Lock locks it again', async () => {
    await saveCharacter('a', 'Aria', '1111');
    openCharacter('a');
    await typePin('1111');
    await opened();
    expect(isUnlocked('a')).toBe(true);
    cleanup();
    openCharacter('a'); // same session (e.g. page reload)
    await opened();
    fireEvent.click(screen.getByRole('button', { name: /Lock$/ }));
    expect(isUnlocked('a')).toBe(false);
    expect(location.hash).toBe('#/');
  });

  it('5 wrong PINs pause entry for 30 seconds', async () => {
    await saveCharacter('a', 'Aria', '1111');
    openCharacter('a');
    for (let i = 0; i < 5; i++) {
      await typePin('0000');
      await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Wrong PIN|Too many/));
    }
    expect(screen.getByRole('alert').textContent).toContain('Wait 30 seconds');
    expect((screen.getByLabelText(/^Enter .*PIN$/) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Unlock' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('DM master PIN opens any character on this phone', async () => {
    await saveCharacter('a', 'Aria', '1111');
    await saveCharacter('b', 'Bram', '2222');
    expect(await changeMasterPin(null, '7777')).toBe('ok');
    for (const id of ['a', 'b']) {
      openCharacter(id);
      expect(await screen.findByText('DM: your master PIN works too.')).toBeTruthy();
      await typePin('7777');
      await opened();
      cleanup();
    }
  });

  it('forgot PIN: warns, needs the name typed, then deletes the character', async () => {
    await saveCharacter('a', 'Aria', '1111');
    await saveCharacter('b', 'Bram', '2222');
    openCharacter('a');
    fireEvent.click(await screen.findByRole('button', { name: 'Forgot PIN?' }));
    expect(screen.getByRole('heading', { name: 'Forgot the PIN?' })).toBeTruthy();
    expect(screen.getByRole('note').textContent).toContain('can’t be undone');
    expect(screen.getByText(/import a backup file/)).toBeTruthy();
    const del = screen.getByRole('button', { name: 'Delete Aria' }) as HTMLButtonElement;
    expect(del.disabled).toBe(true);
    fireEvent.input(screen.getByLabelText(/To delete, type the name/), { target: { value: 'Arya' } });
    expect(del.disabled).toBe(true);
    fireEvent.input(screen.getByLabelText(/To delete, type the name/), { target: { value: ' aria ' } });
    expect(del.disabled).toBe(false);
    fireEvent.click(del);
    await waitFor(() => expect(location.hash).toBe('#/'));
    expect(await getCharacter('a')).toBeUndefined();
    expect((await listCharacters()).map((c) => c.name)).toEqual(['Bram']);
  });

  it('forgot PIN: Cancel goes back to the PIN box and deletes nothing', async () => {
    await saveCharacter('a', 'Aria', '1111');
    openCharacter('a');
    fireEvent.click(await screen.findByRole('button', { name: 'Forgot PIN?' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await pinBox(/^Enter .*PIN$/)).toBeTruthy();
    expect(await getCharacter('a')).toBeTruthy();
  });

  it('a character saved before PINs must get one before it opens', async () => {
    await saveCharacter('old', 'Olm', null);
    openCharacter('old');
    expect(await screen.findByRole('heading', { name: /Lock Olm with a PIN/ })).toBeTruthy();
    fireEvent.input(screen.getByLabelText('Choose a 4-digit PIN'), { target: { value: '4321' } });
    fireEvent.input(screen.getByLabelText('Type the PIN again'), { target: { value: '4321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save PIN and open' }));
    await opened();
    const saved = await getCharacter('old');
    expect(await verifyPin('4321', saved!.pin)).toBe(true);
    expect(JSON.stringify(saved)).not.toContain('4321');
  });
});

describe('DM master PIN settings', () => {
  const fill = (label: string, value: string) => fireEvent.input(screen.getByLabelText(label), { target: { value } });

  it('sets a hashed master PIN, and changing it needs the old one', async () => {
    render(<Settings />);
    fill('Choose a 4-digit master PIN', '5555');
    fill('Type the new PIN again', '5555');
    fireEvent.click(screen.getByRole('button', { name: 'Save master PIN' }));
    expect((await screen.findByRole('status')).textContent).toContain('Master PIN saved');
    expect(localStorage.getItem('dnd55.masterPin')).not.toContain('5555');
    expect(getMasterPin()).toMatchObject({ algorithm: 'PBKDF2-SHA-256' });

    fill('Current master PIN', '1234');
    fill('New master PIN', '6666');
    fill('Type the new PIN again', '6666');
    fireEvent.click(screen.getByRole('button', { name: 'Change master PIN' }));
    expect((await screen.findByRole('alert')).textContent).toContain('current master PIN is wrong');
    expect(await verifyPin('5555', getMasterPin())).toBe(true);

    fill('Current master PIN', '5555');
    fill('New master PIN', '6666');
    fill('Type the new PIN again', '6666');
    fireEvent.click(screen.getByRole('button', { name: 'Change master PIN' }));
    expect((await screen.findByRole('status')).textContent).toContain('Master PIN changed');
    expect(await verifyPin('6666', getMasterPin())).toBe(true);

    fill('Current master PIN', '6666');
    fireEvent.click(screen.getByRole('button', { name: 'Remove the master PIN' }));
    expect((await screen.findByRole('status')).textContent).toContain('removed');
    expect(getMasterPin()).toBeNull();
  });
});
