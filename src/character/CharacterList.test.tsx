import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { CharacterList } from './CharacterList.tsx';
import { addCharacter, closeCharacterDb, getCharacter } from './store.ts';
import { hashPin } from './pin.ts';
import { changeMasterPin, markUnlocked } from './lock.ts';
import { buildRecord, emptyDraft } from './rules.ts';
import { data } from './testData.ts';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(async () => {
  cleanup();
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
});

async function saveCharacter(id: string, name: string, pin: string | null) {
  const record = {
    ...buildRecord(
      data,
      {
        ...emptyDraft(),
        name,
        classId: 'druid',
        level: 2,
        speciesId: 'orc',
        backgroundId: 'soldier',
      },
      { id, now: new Date() },
    ),
    pin: pin === null ? null : await hashPin(pin),
  };
  await addCharacter(record);
}

const openDelete = async (name: string) => {
  fireEvent.click(await screen.findByRole('button', { name: `Delete ${name}` }));
  return screen.findByRole('group', { name: `Delete ${name}?` });
};
const confirm = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: `Yes, delete ${name}` }));
  });
};
const typePin = async (pin: string) => {
  const box = screen.getByLabelText(/PIN to delete/);
  await act(async () => {
    fireEvent.input(box, { target: { value: pin } });
  });
};

describe('Delete a character from the Home list', () => {
  it('asks first, Cancel keeps it, Delete removes it from the list and the phone', async () => {
    await saveCharacter('a', 'Aria', null);
    await saveCharacter('b', 'Boris', null);
    render(<CharacterList />);
    const panel = await openDelete('Boris');
    expect(panel.textContent).toContain('can’t be undone');
    expect(screen.queryByLabelText(/PIN to delete/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'Delete Boris?' })).toBeNull();
    expect(await getCharacter('b')).toBeTruthy();

    await openDelete('Boris');
    await confirm('Boris');
    expect((await screen.findByRole('status')).textContent).toBe('Boris was deleted.');
    expect(screen.queryByRole('link', { name: /Boris/ })).toBeNull();
    expect(screen.getByRole('link', { name: /Aria/ })).toBeTruthy();
    expect(await getCharacter('b')).toBeUndefined();
  });

  it('a PIN-locked character needs its PIN: a wrong one keeps it, the right one deletes it', async () => {
    await saveCharacter('b', 'Boris', '2468');
    render(<CharacterList />);
    await openDelete('Boris');
    await typePin('1111');
    await confirm('Boris');
    expect((await screen.findByRole('alert')).textContent).toContain('Wrong PIN');
    expect(await getCharacter('b')).toBeTruthy();
    await typePin('2468');
    await confirm('Boris');
    expect(await screen.findByText('Boris was deleted.')).toBeTruthy();
    expect(await getCharacter('b')).toBeUndefined();
    expect(screen.getByText('No characters on this phone yet.')).toBeTruthy();
  });

  it('the DM master PIN works too, and an unlocked character needs no PIN', async () => {
    await changeMasterPin(null, '9090');
    await saveCharacter('a', 'Aria', '1111');
    await saveCharacter('b', 'Boris', '2468');
    markUnlocked('a');
    render(<CharacterList />);
    await openDelete('Aria');
    expect(screen.queryByLabelText(/PIN to delete/)).toBeNull();
    await confirm('Aria');
    await waitFor(async () => expect(await getCharacter('a')).toBeUndefined());

    await openDelete('Boris');
    expect(screen.getByText('DM: your master PIN works too.')).toBeTruthy();
    await typePin('9090');
    await confirm('Boris');
    await waitFor(async () => expect(await getCharacter('b')).toBeUndefined());
  });
});
