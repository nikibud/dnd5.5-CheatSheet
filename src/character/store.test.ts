import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { addCharacter, closeCharacterDb, DuplicateNameError, getCharacter, isNameTaken, listCharacters, requestPersistentStorage } from './store.ts';
import { buildRecord, emptyDraft } from './rules.ts';
import { data } from './testData.ts';

const make = (name: string, id: string) =>
  buildRecord(data, { ...emptyDraft(), name, classId: 'monk', level: 2, speciesId: 'human', backgroundId: 'soldier' }, { id, now: new Date() });

afterEach(async () => {
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
});

describe('character store', () => {
  it('saved character survives an app restart (new connection)', async () => {
    await addCharacter(make('Bree', 'id-1'));
    await closeCharacterDb();
    const list = await listCharacters();
    expect(list.map((c) => c.name)).toEqual(['Bree']);
    expect((await getCharacter('id-1'))?.features).toContain('feature-monk-monks-focus');
  });

  it('refuses a duplicate name (any case / spacing) with a message', async () => {
    await addCharacter(make('Bree Oak', 'id-1'));
    expect(await isNameTaken('  bree   OAK ')).toBe(true);
    expect(await isNameTaken('Other')).toBe(false);
    await expect(addCharacter(make('bree  oak', 'id-2'))).rejects.toThrow(DuplicateNameError);
    await expect(addCharacter(make('BREE OAK', 'id-3'))).rejects.toThrow(/already a character called/);
    expect(await listCharacters()).toHaveLength(1);
  });

  it('lists characters sorted by name', async () => {
    await addCharacter(make('zed', 'a'));
    await addCharacter(make('Amy', 'b'));
    expect((await listCharacters()).map((c) => c.name)).toEqual(['Amy', 'zed']);
  });

  it('requestPersistentStorage handles every browser answer', async () => {
    expect(await requestPersistentStorage(undefined)).toBe('unsupported');
    expect(await requestPersistentStorage({ persist: async () => true, persisted: async () => false })).toBe('persisted');
    expect(await requestPersistentStorage({ persist: async () => false, persisted: async () => false })).toBe('denied');
    expect(await requestPersistentStorage({ persist: async () => { throw new Error('x'); }, persisted: async () => false })).toBe('unsupported');
  });
});
