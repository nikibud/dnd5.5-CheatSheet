// Firestore operations for party play (F3–F9). Loaded only through loadParty() (index.ts), so
// the Firebase SDK stays out of the first-load bundle. Every function takes the Firestore
// instance and the signed-in uid, so the rules tests (rules.emulator-test.ts) run these exact
// functions against the emulator.
//
// Offline: writes are queued in the IndexedDB cache and their promises resolve only when the
// server has them. Don't await writes in the UI when offline (fire and forget, watch
// metadata.hasPendingWrites); do await createParty/joinParty/claimDm, which need the server.
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteField,
  doc,
  FieldPath,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type FirestoreError,
  type Unsubscribe,
} from 'firebase/firestore';
import type { PatchOp } from './sync';
import { isDmCode, isJoinCode, newDmCode, newJoinCode, normalizeCode } from './codes';
import {
  MAX_PARTY_CHARACTERS,
  advanceFight,
  cleanNumbers,
  cleanPartyName,
  cleanSummary,
  newFight,
  readMember,
  readParty,
  reorderFight,
  rosterFight,
  type Fight,
  type MemberDoc,
  type MemberNumbers,
  type MemberSummary,
  type PartyDoc,
} from './model';

export const partyRef = (db: Firestore, partyId: string) => doc(db, 'parties', partyId);
export const memberRef = (db: Firestore, partyId: string, characterId: string) =>
  doc(db, 'parties', partyId, 'members', characterId);
const dmSecretRef = (db: Firestore, partyId: string) => doc(db, 'parties', partyId, 'private', 'dm');
const claimRef = (db: Firestore, partyId: string, uid: string) => doc(db, 'parties', partyId, 'dmClaims', uid);
const joinCodeRef = (db: Firestore, code: string) => doc(db, 'joinCodes', code);
const dmCodeRef = (db: Firestore, code: string) => doc(db, 'dmCodes', code);

const isPermissionDenied = (e: unknown) => (e as { code?: string })?.code === 'permission-denied';

// ---- F3: parties ---------------------------------------------------------------------------

export interface CreatedParty {
  partyId: string;
  joinCode: string;
  dmCode: string;
}

/**
 * Creates a party with fresh codes (one batch: party, joinCodes, dmCodes, private/dm). A code
 * that is already taken makes the rules refuse the batch, so it retries with new codes.
 * Needs a connection: the promise resolves when the server has the party.
 */
export async function createParty(db: Firestore, uid: string, name: string, attempts = 5): Promise<CreatedParty> {
  const clean = cleanPartyName(name);
  if (!clean) throw new Error('Type a name for the party.');
  for (let i = 0; ; i++) {
    const party = doc(collection(db, 'parties'));
    const joinCode = newJoinCode();
    const dmCode = newDmCode();
    const batch = writeBatch(db);
    batch.set(party, { name: clean, joinCode, dmUids: [uid], memberUids: [], fight: null, createdAt: serverTimestamp() });
    batch.set(joinCodeRef(db, joinCode), { partyId: party.id });
    batch.set(dmCodeRef(db, dmCode), { partyId: party.id });
    batch.set(dmSecretRef(db, party.id), { dmCode });
    try {
      await batch.commit();
      return { partyId: party.id, joinCode, dmCode };
    } catch (e) {
      if (!isPermissionDenied(e) || i + 1 >= attempts) throw e;
    }
  }
}

/** The DM code of a party (DMs only). */
export async function readDmCode(db: Firestore, partyId: string): Promise<string> {
  const snap = await getDoc(dmSecretRef(db, partyId));
  return String(snap.data()?.dmCode ?? '');
}

/** "I'm the DM": the typed DM code makes this device a DM. Returns the partyId, or null for a wrong code. */
export async function claimDm(db: Firestore, uid: string, typedCode: string): Promise<string | null> {
  const code = normalizeCode(typedCode);
  if (!isDmCode(code)) return null;
  const lookup = await getDoc(dmCodeRef(db, code));
  const partyId = lookup.data()?.partyId;
  if (typeof partyId !== 'string') return null;
  const batch = writeBatch(db);
  batch.set(claimRef(db, partyId, uid), { code, createdAt: serverTimestamp() });
  batch.update(partyRef(db, partyId), { dmUids: arrayUnion(uid) });
  await batch.commit();
  return partyId;
}

/** Live list of the parties this device is a DM of, newest first. */
export function watchMyParties(
  db: Firestore,
  uid: string,
  onChange: (parties: { id: string; party: PartyDoc }[]) => void,
  onError?: (e: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'parties'), where('dmUids', 'array-contains', uid)),
    (snap) => {
      const list = snap.docs.flatMap((d) => {
        const party = readParty(d.data());
        return party ? [{ id: d.id, party }] : [];
      });
      list.sort((a, b) => (b.party.createdAt?.getTime() ?? Infinity) - (a.party.createdAt?.getTime() ?? Infinity));
      onChange(list);
    },
    onError,
  );
}

/** Rename a party (DM). */
export function renameParty(db: Firestore, partyId: string, name: string): Promise<void> {
  return updateDoc(partyRef(db, partyId), { name: cleanPartyName(name) });
}

/** Deletes the party and everything in it (DM): members' online numbers, codes and claims. */
export async function deleteParty(db: Firestore, partyId: string): Promise<void> {
  const partySnap = await getDoc(partyRef(db, partyId));
  const party = readParty(partySnap.data());
  if (!party) return;
  const dmCode = await readDmCode(db, partyId);
  const [members, claims] = await Promise.all([
    getDocs(collection(db, 'parties', partyId, 'members')),
    getDocs(collection(db, 'parties', partyId, 'dmClaims')),
  ]);
  const batch = writeBatch(db);
  members.docs.forEach((d) => batch.delete(d.ref));
  claims.docs.forEach((d) => batch.delete(d.ref));
  if (dmCode) batch.delete(dmCodeRef(db, dmCode));
  batch.delete(joinCodeRef(db, party.joinCode));
  batch.delete(dmSecretRef(db, partyId));
  batch.delete(partyRef(db, partyId));
  await batch.commit();
}

// ---- F4: join and leave --------------------------------------------------------------------

/** The party for a typed join code, or null ("No party with that code"). */
export async function findPartyByJoinCode(db: Firestore, typedCode: string): Promise<string | null> {
  const code = normalizeCode(typedCode);
  if (!isJoinCode(code)) return null;
  const snap = await getDoc(joinCodeRef(db, code));
  const partyId = snap.data()?.partyId;
  return typeof partyId === 'string' ? partyId : null;
}

/** Joins with a character: adds this device to the party and writes the character's summary and numbers. */
export async function joinParty(
  db: Firestore,
  uid: string,
  partyId: string,
  characterId: string,
  summary: MemberSummary,
  numbers: MemberNumbers,
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(partyRef(db, partyId), { memberUids: arrayUnion(uid) });
  batch.set(memberRef(db, partyId, characterId), {
    ownerUid: uid,
    ...cleanSummary(summary),
    ...cleanNumbers(numbers),
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });
  await batch.commit();
}

/**
 * Leaves: deletes the character's online data. Pass keepSeat when this device still has
 * another character in the party, so it keeps seeing the table.
 */
export async function leaveParty(db: Firestore, uid: string, partyId: string, characterId: string, keepSeat = false): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(memberRef(db, partyId, characterId));
  if (!keepSeat) batch.update(partyRef(db, partyId), { memberUids: arrayRemove(uid) });
  await batch.commit();
}

/** DM removes a character. Pass removeDevice when its owner has no other character in the party. */
export async function removeMember(db: Firestore, partyId: string, characterId: string, removeDevice?: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(memberRef(db, partyId, characterId));
  if (removeDevice) batch.update(partyRef(db, partyId), { memberUids: arrayRemove(removeDevice) });
  await batch.commit();
}

/** This device's characters in a party (e.g. to decide keepSeat). */
export async function myCharacterIds(db: Firestore, uid: string, partyId: string): Promise<string[]> {
  const snap = await getDocs(query(collection(db, 'parties', partyId, 'members'), where('ownerUid', '==', uid)));
  return snap.docs.map((d) => d.id);
}

// ---- F4 (#33): join with a code from the character page, leave, notice a removal -----------

/** The party already has MAX_PARTY_CHARACTERS characters (or 8 player devices). Nothing was written. */
export class PartyFullError extends Error {
  readonly code = 'party-full';
  constructor() {
    super(`This party is full (${MAX_PARTY_CHARACTERS} characters). Ask the DM to make room.`);
  }
}

/** This character's card at that table belongs to another device (e.g. an imported copy). Nothing was written. */
export class CharacterTakenError extends Error {
  readonly code = 'character-taken';
  constructor() {
    super('This character is already at that table from another phone. Ask the DM to remove it first.');
  }
}

export interface JoinedParty {
  partyId: string;
  name: string;
}

/**
 * Joins with a typed join code (F4). Returns null for a wrong code ("No party with that code"),
 * with nothing written. Security rules can't count documents, so the 8-character cap is
 * checked here: take a seat (memberUids, needed to read the members), count the characters,
 * then write this character's card — or give the seat back and throw PartyFullError.
 * Joining again with a character that is already there (same device) just rewrites its card.
 * Needs a connection.
 */
export async function joinWithCode(
  db: Firestore,
  uid: string,
  typedCode: string,
  characterId: string,
  summary: MemberSummary,
  numbers: MemberNumbers,
): Promise<JoinedParty | null> {
  const partyId = await findPartyByJoinCode(db, typedCode);
  if (!partyId) return null;
  try {
    await updateDoc(partyRef(db, partyId), { memberUids: arrayUnion(uid) });
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === 'not-found') return null; // closed a moment ago; its code is a leftover
    if (isPermissionDenied(e)) throw new PartyFullError(); // the rules allow 8 player devices
    throw e;
  }
  const [partySnap, members] = await Promise.all([
    getDoc(partyRef(db, partyId)),
    getDocs(collection(db, 'parties', partyId, 'members')),
  ]);
  const party = readParty(partySnap.data());
  if (!party) return null;
  const owners = new Map(members.docs.map((d) => [d.id, String(d.data().ownerUid ?? '')]));
  const giveSeatBack = async () => {
    const mine = [...owners].some(([id, owner]) => id !== characterId && owner === uid);
    if (!mine) await updateDoc(partyRef(db, partyId), { memberUids: arrayRemove(uid) }).catch(() => undefined);
  };
  const owner = owners.get(characterId);
  if (owner !== undefined && owner !== uid) {
    await giveSeatBack();
    throw new CharacterTakenError();
  }
  if (owner === undefined && owners.size >= MAX_PARTY_CHARACTERS) {
    await giveSeatBack();
    throw new PartyFullError();
  }
  await joinParty(db, uid, partyId, characterId, summary, numbers);
  return { partyId, name: party.name };
}

/**
 * "Leave party": deletes this character's card, and this device's seat unless it still has
 * another character at the table. Already removed (by the DM): just tidies the seat.
 * Needs a connection.
 */
export async function leaveWithCharacter(db: Firestore, uid: string, partyId: string, characterId: string): Promise<void> {
  let mine: string[];
  try {
    mine = await myCharacterIds(db, uid, partyId);
  } catch (e) {
    if (isPermissionDenied(e)) return; // no longer at the table (removed, or the party is closed)
    throw e;
  }
  const keepSeat = mine.some((id) => id !== characterId);
  if (mine.includes(characterId)) return leaveParty(db, uid, partyId, characterId, keepSeat);
  if (!keepSeat) await updateDoc(partyRef(db, partyId), { memberUids: arrayRemove(uid) }).catch(() => undefined);
}

/**
 * Why this character's card is gone (its watchMember() said null, or failed): the party was
 * closed (deleted), or the DM removed the character. Needs a connection; defaults to 'removed'.
 */
export async function whyGone(db: Firestore, partyId: string): Promise<'closed' | 'removed'> {
  try {
    const snap = await getDocFromServer(partyRef(db, partyId));
    return snap.exists() ? 'removed' : 'closed';
  } catch {
    return 'removed'; // permission-denied: this device no longer has a seat
  }
}

// ---- F5–F7: live numbers -------------------------------------------------------------------

/**
 * Writes changed numbers (owner or DM). Uses update, never set: if the member was removed
 * meanwhile, the write fails instead of bringing the character back.
 */
export function updateNumbers(db: Firestore, uid: string, partyId: string, characterId: string, numbers: MemberNumbers): Promise<void> {
  return updateDoc(memberRef(db, partyId, characterId), { ...cleanNumbers(numbers), updatedAt: serverTimestamp(), updatedBy: uid });
}

/**
 * #34: writes only the changed units of the numbers (sync.ts: numbersPatch / NumbersSync), as
 * field paths, so changes to different fields by the player and the DM never undo each other.
 * Owner or DM. Like updateNumbers: an update, so a removed character never comes back. Offline
 * it is queued (IndexedDB) and the promise resolves once the server has it: don't await it in
 * the UI. Resolves at once for an empty patch.
 */
export function patchNumbers(db: Firestore, uid: string, partyId: string, characterId: string, ops: PatchOp[]): Promise<void> {
  if (!ops.length) return Promise.resolve();
  const pairs: unknown[] = [];
  for (const op of ops) {
    const path = new FieldPath(...op.path);
    if ('set' in op) pairs.push(path, op.set);
    else if ('delete' in op) pairs.push(path, deleteField());
    else if ('add' in op) pairs.push(path, arrayUnion(...op.add));
    else pairs.push(path, arrayRemove(...op.remove));
  }
  pairs.push('updatedAt', serverTimestamp(), 'updatedBy', uid);
  const [first, value, ...more] = pairs;
  return updateDoc(memberRef(db, partyId, characterId), first as FieldPath, value, ...more);
}

/** Owner only: name/level/subclass changed on the phone (e.g. after Level Up). */
export function updateSummary(db: Firestore, uid: string, partyId: string, characterId: string, summary: MemberSummary): Promise<void> {
  return updateDoc(memberRef(db, partyId, characterId), { ...cleanSummary(summary), updatedAt: serverTimestamp(), updatedBy: uid });
}

export interface Synced<T> {
  value: T;
  /** Local changes not yet on the server (F8 banner). */
  pending: boolean;
  /** Shown from the local cache, not confirmed by the server. */
  fromCache: boolean;
}

/** Live party document. `null` value: the party no longer exists. */
export function watchParty(
  db: Firestore,
  partyId: string,
  onChange: (p: Synced<PartyDoc | null>) => void,
  onError?: (e: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    partyRef(db, partyId),
    { includeMetadataChanges: true },
    (s) => onChange({ value: s.exists() ? readParty(s.data()) : null, pending: s.metadata.hasPendingWrites, fromCache: s.metadata.fromCache }),
    onError,
  );
}

/** Live members (characterId → document). */
export function watchMembers(
  db: Firestore,
  partyId: string,
  onChange: (m: Synced<{ id: string; member: MemberDoc }[]>) => void,
  onError?: (e: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'parties', partyId, 'members'),
    { includeMetadataChanges: true },
    (s) =>
      onChange({
        value: s.docs.flatMap((d) => {
          const member = readMember(d.data());
          return member ? [{ id: d.id, member }] : [];
        }),
        pending: s.metadata.hasPendingWrites,
        fromCache: s.metadata.fromCache,
      }),
    onError,
  );
}

/** One character's live document; `null` value: removed from the party (or party closed). */
export function watchMember(
  db: Firestore,
  partyId: string,
  characterId: string,
  onChange: (m: Synced<MemberDoc | null>) => void,
  onError?: (e: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    memberRef(db, partyId, characterId),
    { includeMetadataChanges: true },
    (s) => onChange({ value: s.exists() ? readMember(s.data()) : null, pending: s.metadata.hasPendingWrites, fromCache: s.metadata.fromCache }),
    onError,
  );
}

// ---- F9: fight -----------------------------------------------------------------------------

const setFight = (db: Firestore, partyId: string, fight: Fight | null) => updateDoc(partyRef(db, partyId), { fight });

/** DM: start with everyone's number (1 goes first). Throws when a number is missing or repeated. */
export const startFight = (db: Firestore, partyId: string, entries: { id: string; position: number | null }[]) =>
  setFight(db, partyId, newFight(entries));

/**
 * "Next turn" (DM) or "End my turn" (the player whose turn it is). Pass the fight as this
 * device sees it: if someone else moved the turn on first, the rules refuse this write, so a
 * turn never moves twice.
 */
export const nextTurn = (db: Firestore, partyId: string, seen: Fight) => setFight(db, partyId, advanceFight(seen));

/** DM: change the numbers mid-fight (players joined or were removed). */
export const reorder = (db: Firestore, partyId: string, seen: Fight, entries: { id: string; position: number | null }[]) =>
  setFight(db, partyId, reorderFight(seen, entries));

/**
 * DM's phone (#38): keeps the order in step with the table — characters who left or were
 * removed drop out, characters who joined mid-fight go at the end (model.rosterFight). Writes
 * nothing when the order already fits. Like nextTurn, a change based on an old turn is refused.
 */
export function syncRoster(db: Firestore, partyId: string, seen: Fight, memberIds: string[]): Promise<void> {
  const next = rosterFight(seen, memberIds);
  return next ? setFight(db, partyId, next) : Promise.resolve();
}

/** DM: end the fight for everyone. */
export const endFight = (db: Firestore, partyId: string) => setFight(db, partyId, null);

// ---- connection check (Settings) -----------------------------------------------------------

/**
 * Reads a party that never exists, straight from the server. Succeeds only when sign-in
 * worked, the database exists and the rules from firestore.rules are published.
 */
export async function checkConnection(db: Firestore): Promise<void> {
  await getDocFromServer(doc(db, 'parties', '_connection-check'));
}
