// Characters are saved on this phone only, in IndexedDB (database "dnd55", store
// "characters"). `idb` is a ~1 kB promise wrapper over IndexedDB (no event/callback
// boilerplate, safe upgrade handling). The unique index on `nameKey` makes the database
// itself refuse a second character with the same name, even if two tabs save at once.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { migrate, normalizeName, type CharacterRecord } from './schema.ts';
import { withLevelFields, type LevelFields } from './levelUp.ts';
import { withEditFields } from './edit.ts';

export const DB_NAME = 'dnd55';
export const DB_VERSION = 1;
const STORE = 'characters';

interface Db extends DBSchema {
  characters: {
    key: string;
    value: CharacterRecord;
    indexes: { nameKey: string };
  };
}

/** Thrown by addCharacter when the name is taken. `message` is shown to the player. */
export class DuplicateNameError extends Error {
  constructor(name: string) {
    super(`There is already a character called “${name}” on this phone. Pick another name.`);
    this.name = 'DuplicateNameError';
  }
}

/** Thrown when this browser can't store data (very old browser, some private modes). */
export class StorageUnavailableError extends Error {
  constructor(cause?: unknown) {
    super(
      'This browser can’t save characters. If you are in a private window, open the app in a normal window or from your Home Screen.',
    );
    this.name = 'StorageUnavailableError';
    this.cause = cause;
  }
}

let dbPromise: Promise<IDBPDatabase<Db>> | undefined;

export function openCharacterDb(): Promise<IDBPDatabase<Db>> {
  if (!dbPromise) {
    if (typeof indexedDB === 'undefined') return Promise.reject(new StorageUnavailableError());
    const pending = openDB<Db>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // One `if` per version, so an old database is upgraded step by step.
        if (oldVersion < 1) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('nameKey', 'nameKey', { unique: true });
        }
      },
      blocking() {
        // A newer version of the app (another tab) wants to upgrade: let it.
        void pending.then((db) => db.close());
        dbPromise = undefined;
      },
      terminated() {
        // The browser closed the connection (e.g. storage cleared); reopen next time.
        dbPromise = undefined;
      },
    }).catch((err: unknown) => {
      dbPromise = undefined;
      throw new StorageUnavailableError(err);
    });
    dbPromise = pending;
  }
  return dbPromise;
}

/** Close the connection (tests use this to simulate an app restart). */
export async function closeCharacterDb(): Promise<void> {
  const pending = dbPromise;
  dbPromise = undefined;
  if (pending) (await pending.catch(() => undefined))?.close();
}

export async function listCharacters(): Promise<CharacterRecord[]> {
  const db = await openCharacterDb();
  const all = await db.getAll(STORE);
  return all.map(migrate).sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export async function getCharacter(id: string): Promise<CharacterRecord | undefined> {
  const db = await openCharacterDb();
  const r = await db.get(STORE, id);
  return r && migrate(r);
}

export async function isNameTaken(name: string): Promise<boolean> {
  return (await existingName(name)) !== undefined;
}

/** The saved spelling of a character whose name matches (ignoring case and spaces), if any. */
export async function existingName(name: string): Promise<string | undefined> {
  const db = await openCharacterDb();
  return (await db.getFromIndex(STORE, 'nameKey', normalizeName(name)))?.name;
}

/** Save a new character. Throws DuplicateNameError when the name is already used. */
export async function addCharacter(record: CharacterRecord): Promise<void> {
  const db = await openCharacterDb();
  const toSave = { ...record, nameKey: normalizeName(record.name) };
  try {
    await db.add(STORE, toSave);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'ConstraintError') throw new DuplicateNameError(record.name);
    throw err;
  }
}

export type PersistResult = 'persisted' | 'denied' | 'unsupported';

/**
 * Ask the browser to keep our storage even when the phone runs low on space (and, in Safari,
 * not to wipe it after 7 days without a visit). Chrome and Safari decide silently (an
 * installed Home Screen app is favoured); Firefox may ask the player. Never throws.
 */
export async function requestPersistentStorage(
  storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined = globalThis.navigator?.storage,
): Promise<PersistResult> {
  if (!storage?.persist) return 'unsupported';
  try {
    if (storage.persisted && (await storage.persisted())) return 'persisted';
    return (await storage.persist()) ? 'persisted' : 'denied';
  } catch {
    return 'unsupported';
  }
}

/** #7: save a (hashed) PIN on a character that has none yet, e.g. one saved before PINs existed. */
export async function setCharacterPin(id: string, pin: CharacterRecord['pin']): Promise<void> {
  const db = await openCharacterDb();
  const tx = db.transaction(STORE, 'readwrite');
  const record = await tx.store.get(id);
  if (!record) throw new Error('This character is not on this phone.');
  if (record.pin) throw new Error('This character already has a PIN.');
  await tx.store.put({ ...record, pin, updatedAt: new Date().toISOString() });
  await tx.done;
}

/** #7: delete a character from this phone for good ("Forgot PIN"). */
export async function deleteCharacter(id: string): Promise<void> {
  const db = await openCharacterDb();
  await db.delete(STORE, id);
}

/**
 * Save an imported character (#13) in one transaction. `replace: true` first deletes the
 * character with the same name; otherwise a clash throws DuplicateNameError. The imported id is
 * kept unless another character on this phone already uses it, then it gets a new one.
 */
export async function saveImportedCharacter(
  record: CharacterRecord,
  opts: { replace?: boolean; newId?: () => string } = {},
): Promise<CharacterRecord> {
  const db = await openCharacterDb();
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  const toSave = { ...record, nameKey: normalizeName(record.name) };
  try {
    const existing = await store.index('nameKey').get(toSave.nameKey);
    if (existing && !opts.replace) throw new DuplicateNameError(record.name);
    if (existing) await store.delete(existing.id);
    if (await store.get(toSave.id)) toSave.id = (opts.newId ?? (() => crypto.randomUUID()))();
    await store.add(toSave);
    await tx.done;
    return toSave;
  } catch (err) {
    try {
      tx.abort();
    } catch {
      // already finished
    }
    await tx.done.catch(() => undefined);
    if (err instanceof DOMException && err.name === 'ConstraintError') throw new DuplicateNameError(record.name);
    throw err;
  }
}

/**
 * #11: save the character's inventory list (replaces the whole list). Returns the saved record.
 * Each call is its own transaction; IndexedDB runs them in order, so quick +/− taps end on the
 * last list. Only this field is written (read-modify-write), so it never undoes another change.
 */
export async function updateInventory(id: string, inventory: CharacterRecord['inventory']): Promise<CharacterRecord> {
  const db = await openCharacterDb();
  const tx = db.transaction(STORE, 'readwrite');
  const record = await tx.store.get(id);
  if (!record) throw new Error('This character is not on this phone.');
  const saved = { ...record, inventory, updatedAt: new Date().toISOString() };
  await tx.store.put(saved);
  await tx.done;
  return migrate(saved);
}

/**
 * #12: change a character's custom cards. `change` gets the record as saved now (read in the
 * same transaction, so nothing saved meanwhile, e.g. spent uses, is lost) and returns the new one.
 */
export async function updateCustomCards(
  id: string,
  change: (record: CharacterRecord) => CharacterRecord,
): Promise<CharacterRecord> {
  const db = await openCharacterDb();
  const tx = db.transaction(STORE, 'readwrite');
  const saved = await tx.store.get(id);
  if (!saved) throw new Error('This character is not on this phone.');
  const next = { ...change(migrate(saved)), id: saved.id, nameKey: saved.nameKey, updatedAt: new Date().toISOString() };
  await tx.store.put(next);
  await tx.done;
  return next;
}

/**
 * #9: save the use counters (spent spell slots, Focus Points, Wild Shape…). Only this field is
 * written, read-modify-write in one transaction, so it never undoes another change to the record.
 */
export async function updateResources(id: string, resources: CharacterRecord['resources']): Promise<void> {
  const db = await openCharacterDb();
  const tx = db.transaction(STORE, 'readwrite');
  const record = await tx.store.get(id);
  if (!record) throw new Error('This character is not on this phone.');
  await tx.store.put({ ...record, resources, updatedAt: new Date().toISOString() });
  await tx.done;
}

/**
 * #10: save a Level Up (or its undo): only the leveled fields (level, subclass, choices, spells,
 * features, levelHistory, rulesVersion) are written, read-modify-write in one transaction, so
 * spent uses, inventory or custom cards saved meanwhile are kept.
 */
export async function updateLevel(id: string, fields: LevelFields): Promise<void> {
  const db = await openCharacterDb();
  const tx = db.transaction(STORE, 'readwrite');
  const record = await tx.store.get(id);
  if (!record) throw new Error('This character is not on this phone.');
  await tx.store.put(withLevelFields(record, fields));
  await tx.done;
}

/**
 * #76: save an edit (feats, mastered weapons, spells): the same fields as a Level Up, plus
 * spent uses of removed cards dropped, read-modify-write in one transaction.
 */
export async function updateBuild(id: string, fields: LevelFields): Promise<void> {
  const db = await openCharacterDb();
  const tx = db.transaction(STORE, 'readwrite');
  const record = await tx.store.get(id);
  if (!record) throw new Error('This character is not on this phone.');
  await tx.store.put(withEditFields(record, fields));
  await tx.done;
}

/**
 * #30: save the character's HP, death saves, conditions and Exhaustion. Only this field is
 * written, read-modify-write in one transaction, like updateResources.
 */
export async function updateHealth(id: string, health: NonNullable<CharacterRecord['health']>): Promise<void> {
  const db = await openCharacterDb();
  const tx = db.transaction(STORE, 'readwrite');
  const record = await tx.store.get(id);
  if (!record) throw new Error('This character is not on this phone.');
  await tx.store.put({ ...record, health, updatedAt: new Date().toISOString() });
  await tx.done;
}

/**
 * #33: set (join) or clear (leave, removed by the DM) the character's party link. Only this
 * field is written, read-modify-write in one transaction, like updateHealth.
 */
export async function updatePartyLink(id: string, party: CharacterRecord['party'] | null): Promise<void> {
  const db = await openCharacterDb();
  const tx = db.transaction(STORE, 'readwrite');
  const record = await tx.store.get(id);
  if (!record) throw new Error('This character is not on this phone.');
  const next: CharacterRecord = { ...record };
  if (party) next.party = party;
  else delete next.party;
  await tx.store.put(next);
  await tx.done;
}
