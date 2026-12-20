// #33: the party link on the local character record (schema `party`), and what joining puts online.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { addCharacter, closeCharacterDb, getCharacter, updatePartyLink } from '../character/store';
import { exportJson, parseExport } from '../character/exportImport';
import { fullRecord } from '../character/testRecord';
import { memberFromRecord, numbersFromRecord } from './fromRecord';

const link = { partyId: 'party-1', name: 'Friday group', joinedAt: '2026-12-20T10:00:00.000Z' };

afterEach(async () => {
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
});

describe('party link (record.party)', () => {
  it('is saved and cleared without touching anything else', async () => {
    const r = fullRecord();
    await addCharacter(r);
    await updatePartyLink(r.id, link);
    expect((await getCharacter(r.id))?.party).toEqual(link);
    await updatePartyLink(r.id, null);
    const after = await getCharacter(r.id);
    expect(after && 'party' in after).toBe(false);
    expect(after).toEqual({ ...r, nameKey: after?.nameKey });
  });

  it('throws for a character that is not on this phone', async () => {
    await expect(updatePartyLink('nope', link)).rejects.toThrow(/not on this phone/);
  });

  it('an imported copy is not in the party (it is on another device)', () => {
    const imported = parseExport(exportJson({ ...fullRecord(), party: link }));
    expect(imported.party).toBeUndefined();
  });
});

describe('what joining puts online', () => {
  it('a character saved before HP tracking: HP not set, spent uses only', () => {
    const r = fullRecord();
    expect(numbersFromRecord(r)).toEqual({
      hp: { current: 0, max: null, temp: 0 },
      deathSaves: { successes: 0, failures: 0 },
      conditions: [],
      exhaustion: 0,
      slotsSpent: { '1': 2 },
      resourcesSpent: { 'feature-druid-wild-shape': 1 },
    });
  });

  it('the public summary and numbers only', () => {
    const r = { ...fullRecord(), health: { maxHp: 31, hp: 0, tempHp: 0, deathSaves: { successes: 1, failures: 2 }, conditions: ['prone' as const, 'unconscious' as const], exhaustion: 0 } };
    const { summary, numbers } = memberFromRecord(r);
    expect(Object.keys(summary).sort()).toEqual(['classId', 'level', 'name', 'speciesId', 'subclassId']);
    expect(numbers.hp).toEqual({ current: 0, max: 31, temp: 0 });
    expect(numbers.deathSaves).toEqual({ successes: 1, failures: 2 });
    expect(numbers.conditions).toEqual(['prone', 'unconscious']);
  });
});
