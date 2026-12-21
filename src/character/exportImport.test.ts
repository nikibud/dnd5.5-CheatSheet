import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EXPORT_FORMAT,
  exportFileName,
  exportJson,
  ImportError,
  MAX_IMPORT_BYTES,
  parseExport,
  readImportFile,
  saveExport,
  suggestRename,
  unknownIds,
} from './exportImport.ts';
import { addCharacter, closeCharacterDb, DuplicateNameError, getCharacter, listCharacters, saveImportedCharacter } from './store.ts';
import type { CharacterRecord } from './schema.ts';
import { data } from './testData.ts';
import { fullRecord } from './testRecord.ts';

afterEach(async () => {
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
  vi.useRealTimers();
});

const fileOf = (record: CharacterRecord) => JSON.parse(exportJson(record)) as Record<string, unknown> & { character: Record<string, unknown> };
const textOf = (o: unknown) => JSON.stringify(o);

describe('export file', () => {
  it('is versioned JSON with the whole record', () => {
    const r = fullRecord();
    const f = fileOf(r);
    expect(f.format).toBe(EXPORT_FORMAT);
    expect(f.formatVersion).toBe(1);
    expect(typeof f.exportedAt).toBe('string');
    expect(f.character).toEqual(r);
  });

  it('file name is the character name, safe for file systems', () => {
    expect(exportFileName('Mira Thornbloom')).toBe('Mira Thornbloom.dnd55.json');
    expect(exportFileName('a/b:c*?')).toBe('abc.dnd55.json');
    expect(exportFileName('...')).toBe('character.dnd55.json');
  });
});

describe('round trip', () => {
  it('export → import on another phone recreates the character exactly (PIN, counters, inventory, custom cards)', async () => {
    const original = fullRecord();
    await addCharacter(original);
    const text = exportJson((await getCharacter(original.id))!);
    // "Another phone": a brand-new empty database.
    await closeCharacterDb();
    globalThis.indexedDB = new IDBFactory();
    const saved = await saveImportedCharacter(parseExport(text));
    expect(saved).toEqual(original);
    await closeCharacterDb();
    expect(await getCharacter(original.id)).toEqual(original);
  });

  it('keeps any PIN value unchanged (#7 may store a different shape)', () => {
    const r = { ...fullRecord(), pin: { v: 2, kdf: { name: 'PBKDF2', n: [1, 2, 3] }, hash: 'x' } } as unknown as CharacterRecord;
    expect(parseExport(exportJson(r)).pin).toEqual(r.pin);
    expect(parseExport(exportJson({ ...r, pin: null })).pin).toBeNull();
  });

  it('keeps feat choices and the feat HP bonus (#61)', () => {
    const base = fullRecord();
    const r: CharacterRecord = {
      ...base,
      choices: { ...base.choices, featChoices: { 'feat-resilient@x@4': { ability: ['wis'] } } },
      health: { maxHp: 40, hp: 40, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [], exhaustion: 0, featHp: 8 },
    };
    const back = parseExport(exportJson(r));
    expect(back.choices.featChoices).toEqual({ 'feat-resilient@x@4': { ability: ['wis'] } });
    expect(back.health?.featHp).toBe(8);
    const f = fileOf(r);
    (f.character.health as Record<string, unknown>).featHp = 99;
    expect(() => parseExport(textOf(f))).toThrow(ImportError);
  });

  it('accepts a UTF-8 BOM and recomputes nameKey', () => {
    const f = fileOf(fullRecord());
    f.character.nameKey = 'something else';
    expect(parseExport('\uFEFF' + textOf(f)).nameKey).toBe('mira thornbloom');
  });

  it('drops unknown keys instead of storing them', () => {
    const f = fileOf(fullRecord());
    f.character.evil = 'x';
    const r = parseExport(textOf(f)) as unknown as Record<string, unknown>;
    expect(r.evil).toBeUndefined();
  });
});

describe('broken or wrong files are refused', () => {
  const bad = (mutate: (f: ReturnType<typeof fileOf>) => unknown) => {
    const f = fileOf(fullRecord());
    const out = mutate(f);
    return () => parseExport(typeof out === 'string' ? out : textOf(out ?? f));
  };
  it.each([
    ['not JSON', () => 'hello {'],
    ['truncated JSON', () => exportJson(fullRecord()).slice(0, 200)],
    ['JSON array', () => '[]'],
    ['another app’s JSON', () => ({ name: 'Mira', hp: 12 })],
    ['missing character', (f: ReturnType<typeof fileOf>) => ({ ...f, character: undefined })],
    ['no schemaVersion', (f: ReturnType<typeof fileOf>) => void delete f.character.schemaVersion],
    ['empty name', (f: ReturnType<typeof fileOf>) => void (f.character.name = '  ')],
    ['too long name', (f: ReturnType<typeof fileOf>) => void (f.character.name = 'x'.repeat(41))],
    ['unknown class', (f: ReturnType<typeof fileOf>) => void (f.character.classId = 'necromancer')],
    ['level 21', (f: ReturnType<typeof fileOf>) => void (f.character.level = 21)],
    ['features not a list', (f: ReturnType<typeof fileOf>) => void (f.character.features = 'spell-x')],
    ['feature id not text', (f: ReturnType<typeof fileOf>) => void (f.character.features = [1])],
    ['pin a string', (f: ReturnType<typeof fileOf>) => void (f.character.pin = '1234')],
    ['bad inventory item', (f: ReturnType<typeof fileOf>) => void (f.character.inventory = [{ name: 'x' }])],
    ['negative spent', (f: ReturnType<typeof fileOf>) => void (f.character.resources = { a: { spent: -1 } })],
    ['__proto__ key', () => exportJson(fullRecord()).replace('"species": {', '"species": {"__proto__": "x",')],
    ['invalid custom card', (f: ReturnType<typeof fileOf>) => void (f.character.customCards = [{ id: 'x' }])],
  ])('%s', (_label, mutate) => {
    expect(bad(mutate as never)).toThrow(ImportError);
  });

  it('says to update the app for a newer file', () => {
    expect(bad((f) => void (f.formatVersion = 99))).toThrow(/newer version of the app/);
    expect(bad((f) => void (f.character.schemaVersion = 2))).toThrow(/newer version of the app/);
  });

  it('refuses files over 1 MB without reading them', async () => {
    expect(() => parseExport('x'.repeat(MAX_IMPORT_BYTES + 1))).toThrow(/too big/);
    await expect(readImportFile(new Blob(['x'.repeat(MAX_IMPORT_BYTES + 1)]))).rejects.toThrow(/too big/);
  });

  it('a refused file changes nothing in storage', async () => {
    await addCharacter(fullRecord());
    const before = await listCharacters();
    expect(() => parseExport('nope')).toThrow(ImportError);
    expect(await listCharacters()).toEqual(before);
  });
});

describe('#70 mastered weapons', () => {
  const fighter = (): CharacterRecord => ({
    ...fullRecord('King', 'id-king'),
    classId: 'fighter',
    choices: { ...fullRecord().choices, weaponMasteries: ['greatsword', 'handaxe', 'longsword'] },
  });

  it('travel in the export file and come back on import', () => {
    expect(parseExport(exportJson(fighter())).choices.weaponMasteries).toEqual(['greatsword', 'handaxe', 'longsword']);
  });

  it('files from before #70 (no weaponMasteries) still import, without the field', () => {
    const r = fullRecord();
    expect('weaponMasteries' in r.choices).toBe(false);
    expect('weaponMasteries' in parseExport(exportJson(r)).choices).toBe(false);
  });

  it('a broken list is refused; an unknown weapon is kept and reported', () => {
    const f = fileOf(fighter());
    (f.character.choices as Record<string, unknown>).weaponMasteries = 'greatsword';
    expect(() => parseExport(textOf(f))).toThrow(ImportError);
    const future = { ...fighter(), choices: { ...fighter().choices, weaponMasteries: ['laser-sword'] } };
    expect(unknownIds(parseExport(exportJson(future)), data)).toEqual(['laser-sword']);
  });
});

describe('unknown card ids', () => {
  it('are kept and reported', () => {
    const r = { ...fullRecord(), features: [...fullRecord().features, 'feature-from-the-future'] };
    expect(unknownIds(parseExport(exportJson(r)), data)).toEqual(['feature-from-the-future']);
    expect(unknownIds(fullRecord(), data)).toEqual([]);
  });
});

describe('name clash', () => {
  it('suggests "Name (2)", then the next free number', () => {
    expect(suggestRename('Mira')).toBe('Mira (2)');
    expect(suggestRename('Mira (2)')).toBe('Mira (3)');
    expect(suggestRename('Mira', (n) => n === 'Mira (2)')).toBe('Mira (3)');
    expect(suggestRename('x'.repeat(40)).length).toBe(40);
  });

  it('refuses without replace, keeps the old one', async () => {
    await addCharacter(fullRecord('Mira', 'old'));
    await expect(saveImportedCharacter(fullRecord('mira', 'new'))).rejects.toThrow(DuplicateNameError);
    expect((await listCharacters()).map((c) => c.id)).toEqual(['old']);
  });

  it('replace deletes the old character and saves the imported one', async () => {
    await addCharacter({ ...fullRecord('Mira', 'old'), level: 1 });
    await addCharacter(fullRecord('Other', 'other'));
    const imported = fullRecord('Mira', 'new');
    await saveImportedCharacter(imported, { replace: true });
    const list = await listCharacters();
    expect(list.map((c) => c.id)).toEqual(['new', 'other']);
    expect(await getCharacter('new')).toEqual(imported);
  });

  it('rename imports a copy; a used id gets a new one', async () => {
    await addCharacter(fullRecord('Mira', 'same-id'));
    const saved = await saveImportedCharacter({ ...fullRecord('Mira', 'same-id'), name: 'Mira (2)' }, { newId: () => 'fresh' });
    expect(saved.id).toBe('fresh');
    expect(saved.nameKey).toBe('mira (2)');
    expect((await listCharacters()).map((c) => c.name)).toEqual(['Mira', 'Mira (2)']);
  });
});

describe('saveExport', () => {
  const record = fullRecord();
  const docStub = () => {
    const clicks: { href: string; download: string }[] = [];
    const doc = {
      createElement: () => {
        const a = { href: '', download: '', rel: '', style: {}, click: () => clicks.push({ href: a.href, download: a.download }), remove: () => {} };
        return a;
      },
      body: { append: () => {} },
    } as unknown as Document;
    return { doc, clicks };
  };

  it('uses the share sheet with a JSON File when the browser can share it', async () => {
    const share = vi.fn<(d: ShareData) => Promise<void>>(async () => {});
    const result = await saveExport(record, { nav: { share, canShare: () => true } });
    expect(result).toBe('shared');
    const file = share.mock.calls[0][0].files![0];
    expect(file.name).toBe('Mira Thornbloom.dnd55.json');
    expect(file.type).toBe('application/json');
    expect(parseExport(await file.text())).toEqual(record);
  });

  it('closing the share sheet does nothing', async () => {
    const { doc, clicks } = docStub();
    const share = async () => {
      throw new DOMException('cancel', 'AbortError');
    };
    expect(await saveExport(record, { nav: { share, canShare: () => true }, doc })).toBe('cancelled');
    expect(clicks).toEqual([]);
  });

  it('falls back to a download when files can’t be shared (Chrome on Android, desktop)', async () => {
    vi.useFakeTimers();
    const { doc, clicks } = docStub();
    const revoke = vi.fn();
    const share = vi.fn();
    const result = await saveExport(record, { nav: { share, canShare: () => false }, doc, createObjectURL: () => 'blob:x', revokeObjectURL: revoke });
    expect(result).toBe('downloaded');
    expect(share).not.toHaveBeenCalled();
    expect(clicks).toEqual([{ href: 'blob:x', download: 'Mira Thornbloom.dnd55.json' }]);
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });

  it('falls back to a download when share is refused (no tap activation)', async () => {
    const { doc, clicks } = docStub();
    const share = async () => {
      throw new DOMException('no', 'NotAllowedError');
    };
    expect(await saveExport(record, { nav: { share, canShare: () => true }, doc, createObjectURL: () => 'blob:y', revokeObjectURL: () => {} })).toBe('downloaded');
    expect(clicks).toHaveLength(1);
  });
});

describe('#30 health (HP, death saves, conditions, Exhaustion)', () => {
  const health = {
    maxHp: 31,
    hp: 0,
    tempHp: 4,
    deathSaves: { successes: 1, failures: 2 },
    conditions: ['poisoned', 'prone'],
    exhaustion: 2,
  } as const;
  const withHealth = (): CharacterRecord => ({ ...fullRecord(), health: { ...health, deathSaves: { ...health.deathSaves }, conditions: [...health.conditions] } });

  it('round-trips through export → import → storage', async () => {
    const original = withHealth();
    const imported = parseExport(exportJson(original));
    expect(imported.health).toEqual(original.health);
    const saved = await saveImportedCharacter(imported);
    expect(saved).toEqual(original);
    await closeCharacterDb();
    expect((await getCharacter(original.id))!.health).toEqual(original.health);
  });

  it('a character from before #30 (no health) imports fine and stays without it', () => {
    const r = parseExport(exportJson(fullRecord()));
    expect('health' in r).toBe(false);
  });

  it('max HP not set yet (null) is accepted', () => {
    const r = { ...fullRecord(), health: { ...health, maxHp: null, hp: 0 } } as unknown as CharacterRecord;
    expect(parseExport(exportJson(r)).health?.maxHp).toBeNull();
  });

  it('drops conditions this app doesn’t know (a newer app may have more)', () => {
    const r = { ...withHealth(), health: { ...health, conditions: ['prone', 'bloodied'] } } as unknown as CharacterRecord;
    expect(parseExport(exportJson(r)).health?.conditions).toEqual(['prone']);
  });

  it.each([
    ['not an object', 'x', 'health'],
    ['HP above max', { ...health, hp: 40 }, 'health.hp'],
    ['negative HP', { ...health, hp: -1 }, 'health.hp'],
    ['max HP 0', { ...health, maxHp: 0 }, 'health.maxHp'],
    ['temp HP not a number', { ...health, tempHp: '5' }, 'health.tempHp'],
    ['4 death save failures', { ...health, deathSaves: { successes: 0, failures: 4 } }, 'health.deathSaves'],
    ['conditions not a list', { ...health, conditions: 'prone' }, 'health.conditions'],
    ['Exhaustion 7', { ...health, exhaustion: 7 }, 'health.exhaustion'],
  ])('refuses %s', (_, bad, field) => {
    const r = { ...fullRecord(), health: bad } as unknown as CharacterRecord;
    try {
      parseExport(exportJson(r));
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ImportError);
      expect((err as ImportError).details.join()).toContain(field);
    }
  });
});
