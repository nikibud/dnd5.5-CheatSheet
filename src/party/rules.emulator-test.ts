// Firestore security rules (firestore.rules) against the emulator: `npm run test:rules`.
// Uses the app's own party functions (api.ts) for the allowed paths, and hand-made writes for
// the attacks. Covers F3 (parties, DM code), F4 (join/leave), F5–F7 (numbers, DM changes) and
// F9 (fight and turn order).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import * as api from './api';
import { DM_SPOT, EMPTY_NUMBERS, advanceFight, newFight, type Fight, type MemberNumbers, type MemberSummary } from './model';
import { isDmCode, isJoinCode } from './codes';
import { numbersPatch, type PatchOp } from './sync';
import { memberFromRecord } from './fromRecord';
import * as dm from './dmActions';
import { fullRecord } from '../character/testRecord';
import rules from '../../firestore.rules?raw';

let env: RulesTestEnvironment;
const dbs = new Map<string, Firestore>();
/** One Firestore per signed-in device (uid). */
const as = (uid: string): Firestore => {
  if (!dbs.has(uid)) dbs.set(uid, env.authenticatedContext(uid).firestore() as unknown as Firestore);
  return dbs.get(uid)!;
};
const anon = () => env.unauthenticatedContext().firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-dnd55',
    firestore: { rules },
  });
});
afterAll(() => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
});

const boris: MemberSummary = { name: 'Boris', speciesId: 'species-dwarf', classId: 'fighter', subclassId: null, level: 3 };
const elara: MemberSummary = { name: 'Elara', speciesId: 'species-elf', classId: 'druid', subclassId: 'subclass-druid-moon', level: 5 };
const numbers = (over: Partial<MemberNumbers> = {}): MemberNumbers => ({
  ...EMPTY_NUMBERS,
  hp: { current: 31, max: 31, temp: 0 },
  slotsSpent: { '1': 1 },
  resourcesSpent: { 'feature-fighter-second-wind': 1 },
  ...over,
});

/** A party with DM "dm" and two players: "p1" (Boris, c1) and "p2" (Elara, c2). */
async function table() {
  const created = await api.createParty(as('dm'), 'dm', 'The Red Hand');
  await api.joinParty(as('p1'), 'p1', created.partyId, 'c1', boris, numbers());
  await api.joinParty(as('p2'), 'p2', created.partyId, 'c2', elara, numbers({ hp: { current: 20, max: 38, temp: 5 } }));
  return created;
}
const partyDoc = (uid: string, partyId: string) => doc(as(uid), 'parties', partyId);
const memberDoc = (uid: string, partyId: string, c: string) => doc(as(uid), 'parties', partyId, 'members', c);

/** A full, valid member document for direct writes. */
const memberData = (owner: string, by = owner, over: Record<string, unknown> = {}) => ({
  ownerUid: owner,
  ...boris,
  ...numbers(),
  updatedAt: serverTimestamp(),
  updatedBy: by,
  ...over,
});

// ---- signed out ----------------------------------------------------------------------------

describe('signed-out devices', () => {
  it('can read or write nothing', async () => {
    const { partyId, joinCode } = await table();
    const db = anon();
    await assertFails(getDoc(doc(db, 'parties', partyId)));
    await assertFails(getDoc(doc(db, 'joinCodes', joinCode)));
    await assertFails(getDocs(collection(db, 'parties', partyId, 'members')));
    await assertFails(setDoc(doc(db, 'parties', 'x'), { name: 'x' }));
  });
});

// ---- F3: parties ---------------------------------------------------------------------------

describe('F3 create a party', () => {
  it('creates the party with a join code and a DM code (one batch)', async () => {
    const { partyId, joinCode, dmCode } = await api.createParty(as('dm'), 'dm', '  The   Red Hand ');
    expect(isJoinCode(joinCode)).toBe(true);
    expect(isDmCode(dmCode)).toBe(true);
    const snap = await assertSucceeds(getDoc(partyDoc('dm', partyId)));
    expect(snap.data()).toMatchObject({ name: 'The Red Hand', joinCode, dmUids: ['dm'], memberUids: [], fight: null });
    expect(await api.readDmCode(as('dm'), partyId)).toBe(dmCode);
    expect(await api.findPartyByJoinCode(as('stranger'), joinCode.toLowerCase())).toBe(partyId);
  });

  async function forge(uid: string, over: Record<string, unknown> = {}, opts: { joinFor?: string; noSecret?: boolean; noJoin?: boolean } = {}) {
    const db = as(uid);
    const party = doc(collection(db, 'parties'));
    const joinCode = 'ABCDEF';
    const b = writeBatch(db);
    b.set(party, { name: 'P', joinCode, dmUids: [uid], memberUids: [], fight: null, createdAt: serverTimestamp(), ...over });
    if (!opts.noJoin) b.set(doc(db, 'joinCodes', joinCode), { partyId: opts.joinFor ?? party.id });
    b.set(doc(db, 'dmCodes', 'ABCDEFGHJK'), { partyId: party.id });
    if (!opts.noSecret) b.set(doc(db, 'parties', party.id, 'private', 'dm'), { dmCode: 'ABCDEFGHJK' });
    return b.commit();
  }

  it('accepts the hand-made happy path (control for the cases below)', async () => {
    await assertSucceeds(forge('dm'));
  });
  it.each([
    ['another DM', { dmUids: ['dm', 'friend'] }],
    ['members already in it', { memberUids: ['p1'] }],
    ['a fight', { fight: newFight([{ id: DM_SPOT, position: 1 }]) }],
    ['a made-up creation time', { createdAt: Timestamp.fromDate(new Date(2020, 0, 1)) }],
    ['an empty name', { name: '' }],
    ['a 41-letter name', { name: 'x'.repeat(41) }],
    ['a look-alike letter in the join code', { joinCode: 'ABCDE0' }],
    ['an extra field', { secret: 1 }],
  ])('refuses a party with %s', async (_label, over) => {
    await assertFails(forge('dm', over));
  });
  it('refuses a party whose join code is missing, points elsewhere, or has no DM code', async () => {
    await assertFails(forge('dm', {}, { noJoin: true }));
    await assertFails(forge('dm', {}, { joinFor: 'other-party' }));
    await assertFails(forge('dm', {}, { noSecret: true }));
  });
  it('refuses a join code that is already taken (the client then retries with a new code)', async () => {
    await assertSucceeds(forge('dm'));
    await assertFails(forge('dm2'));
  });
});

describe('F3 reading and listing parties', () => {
  it('DMs and members can read the party; strangers cannot', async () => {
    const { partyId } = await table();
    await assertSucceeds(getDoc(partyDoc('dm', partyId)));
    await assertSucceeds(getDoc(partyDoc('p1', partyId)));
    await assertFails(getDoc(partyDoc('stranger', partyId)));
  });
  it('anyone signed in learns that a party does not exist (closed party)', async () => {
    await assertSucceeds(getDoc(partyDoc('p1', 'gone')));
    await assertSucceeds(api.checkConnection(as('p1')));
  });
  it('the DM lists their own parties, nobody can list all parties', async () => {
    await table();
    await api.createParty(as('dm'), 'dm', 'Second party');
    await api.createParty(as('other-dm'), 'other-dm', 'Not mine');
    const mine = await assertSucceeds(getDocs(query(collection(as('dm'), 'parties'), where('dmUids', 'array-contains', 'dm'))));
    expect(mine.size).toBe(2);
    await assertFails(getDocs(collection(as('dm'), 'parties')));
    await assertFails(getDocs(query(collection(as('p1'), 'parties'), where('dmUids', 'array-contains', 'dm'))));
  });
});

describe('F3 changing a party', () => {
  it('the DM can rename it, but not change its code or creation time', async () => {
    const { partyId } = await table();
    await assertSucceeds(api.renameParty(as('dm'), partyId, 'Red Hand II'));
    await assertFails(updateDoc(partyDoc('dm', partyId), { joinCode: 'ZZZZZZ' }));
    await assertFails(updateDoc(partyDoc('dm', partyId), { createdAt: serverTimestamp() }));
    await assertFails(updateDoc(partyDoc('dm', partyId), { name: 'x'.repeat(41) }));
    await assertFails(updateDoc(partyDoc('dm', partyId), { extra: true }));
  });
  it('a player cannot rename it, add someone else or make themselves DM', async () => {
    const { partyId } = await table();
    await assertFails(updateDoc(partyDoc('p1', partyId), { name: 'Mine now' }));
    await assertFails(updateDoc(partyDoc('p1', partyId), { memberUids: arrayUnion('friend') }));
    await assertFails(updateDoc(partyDoc('p1', partyId), { memberUids: arrayRemove('p2') }));
    await assertFails(updateDoc(partyDoc('p1', partyId), { dmUids: arrayUnion('p1') }));
    await assertFails(updateDoc(partyDoc('p1', partyId), { dmUids: ['p1'] }));
  });
  it('at most 8 player devices', async () => {
    const { partyId } = await api.createParty(as('dm'), 'dm', 'Big');
    for (let i = 1; i <= 8; i++) await assertSucceeds(api.joinParty(as(`u${i}`), `u${i}`, partyId, `c${i}`, boris, numbers()));
    await assertFails(api.joinParty(as('u9'), 'u9', partyId, 'c9', boris, numbers()));
  });
  it('only a DM deletes the party, which removes members, codes and the secret', async () => {
    const { partyId, joinCode, dmCode } = await table();
    await assertFails(deleteDoc(partyDoc('p1', partyId)));
    await assertFails(api.deleteParty(as('p1'), partyId));
    await assertSucceeds(api.deleteParty(as('dm'), partyId));
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      expect((await getDoc(doc(db, 'parties', partyId))).exists()).toBe(false);
      expect((await getDocs(collection(db, 'parties', partyId, 'members'))).size).toBe(0);
      expect((await getDoc(doc(db, 'joinCodes', joinCode))).exists()).toBe(false);
      expect((await getDoc(doc(db, 'dmCodes', dmCode))).exists()).toBe(false);
      expect((await getDoc(doc(db, 'parties', partyId, 'private', 'dm'))).exists()).toBe(false);
    });
    // A closed party: the player's phone learns it is gone.
    expect((await getDoc(partyDoc('p1', partyId))).exists()).toBe(false);
  });
});

describe('F3 code lookups', () => {
  it('a code can be looked up one at a time but never listed', async () => {
    const { joinCode, dmCode } = await table();
    await assertSucceeds(getDoc(doc(as('stranger'), 'joinCodes', joinCode)));
    await assertSucceeds(getDoc(doc(as('stranger'), 'dmCodes', dmCode)));
    await assertFails(getDocs(collection(as('stranger'), 'joinCodes')));
    await assertFails(getDocs(collection(as('dm'), 'dmCodes')));
  });
  it('codes cannot be changed, pointed at another party, or deleted by players', async () => {
    const { partyId, joinCode, dmCode } = await table();
    const other = await api.createParty(as('dm2'), 'dm2', 'Other');
    await assertFails(updateDoc(doc(as('dm'), 'joinCodes', joinCode), { partyId: other.partyId }));
    await assertFails(setDoc(doc(as('dm'), 'joinCodes', 'QQQQQQ'), { partyId }));
    await assertFails(setDoc(doc(as('dm'), 'dmCodes', 'QQQQQQQQQQ'), { partyId }));
    await assertFails(deleteDoc(doc(as('p1'), 'joinCodes', joinCode)));
    await assertFails(deleteDoc(doc(as('p1'), 'dmCodes', dmCode)));
    await assertSucceeds(deleteDoc(doc(as('dm'), 'joinCodes', joinCode)));
  });
  it('leftover codes of a deleted party can be cleaned up by anyone signed in', async () => {
    const { partyId, joinCode } = await table();
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore() as unknown as Firestore, 'parties', partyId));
    });
    await assertSucceeds(deleteDoc(doc(as('stranger'), 'joinCodes', joinCode)));
  });
});

describe('F3 the DM code', () => {
  it('only DMs can read it', async () => {
    const { partyId } = await table();
    await assertSucceeds(getDoc(doc(as('dm'), 'parties', partyId, 'private', 'dm')));
    await assertFails(getDoc(doc(as('p1'), 'parties', partyId, 'private', 'dm')));
    await assertFails(getDoc(doc(as('stranger'), 'parties', partyId, 'private', 'dm')));
    await assertFails(getDocs(collection(as('p1'), 'parties', partyId, 'private')));
  });
  it('it cannot be changed, even by the DM, and players cannot plant one', async () => {
    const { partyId } = await table();
    await assertFails(updateDoc(doc(as('dm'), 'parties', partyId, 'private', 'dm'), { dmCode: 'ZZZZZZZZZZ' }));
    await assertFails(setDoc(doc(as('p1'), 'parties', partyId, 'private', 'mine'), { dmCode: 'ZZZZZZZZZZ' }));
  });
  it('typing it on another device makes that device a DM', async () => {
    const { partyId, dmCode } = await table();
    expect(await api.claimDm(as('dm-tablet'), 'dm-tablet', dmCode.toLowerCase().replace(/(.{5})/, '$1-'))).toBe(partyId);
    await assertSucceeds(getDoc(partyDoc('dm-tablet', partyId)));
    expect(await api.readDmCode(as('dm-tablet'), partyId)).toBe(dmCode);
    await assertSucceeds(api.updateNumbers(as('dm-tablet'), 'dm-tablet', partyId, 'c1', numbers({ hp: { current: 24, max: 31, temp: 0 } })));
  });
  it('a player who is already in the party can become DM with the code', async () => {
    const { partyId, dmCode } = await table();
    expect(await api.claimDm(as('p1'), 'p1', dmCode)).toBe(partyId);
  });
  it('a wrong code changes nothing', async () => {
    const { partyId } = await table();
    expect(await api.claimDm(as('p1'), 'p1', 'ABCDEFGHJK')).toBeNull();
    expect(await api.claimDm(as('p1'), 'p1', 'nonsense')).toBeNull();
    const snap = await getDoc(partyDoc('dm', partyId));
    expect(snap.data()?.dmUids).toEqual(['dm']);
  });
  it('a forged claim (right party, wrong code) is refused', async () => {
    const { partyId } = await table();
    const db = as('p1');
    const b = writeBatch(db);
    b.set(doc(db, 'parties', partyId, 'dmClaims', 'p1'), { code: 'ABCDEFGHJK', createdAt: serverTimestamp() });
    b.update(doc(db, 'parties', partyId), { dmUids: arrayUnion('p1') });
    await assertFails(b.commit());
    await assertFails(setDoc(doc(db, 'parties', partyId, 'dmClaims', 'p1'), { code: 'ABCDEFGHJK', createdAt: serverTimestamp() }));
  });
  it('the right code cannot be used to add someone else, or written for someone else', async () => {
    const { partyId, dmCode } = await table();
    const db = as('p1');
    const b = writeBatch(db);
    b.set(doc(db, 'parties', partyId, 'dmClaims', 'p1'), { code: dmCode, createdAt: serverTimestamp() });
    b.update(doc(db, 'parties', partyId), { dmUids: arrayUnion('friend') });
    await assertFails(b.commit());
    await assertFails(setDoc(doc(db, 'parties', partyId, 'dmClaims', 'friend'), { code: dmCode, createdAt: serverTimestamp() }));
  });
  it("other players can't read a device's claim (it holds the code)", async () => {
    const { partyId, dmCode } = await table();
    await api.claimDm(as('dm-tablet'), 'dm-tablet', dmCode);
    await assertSucceeds(getDoc(doc(as('dm-tablet'), 'parties', partyId, 'dmClaims', 'dm-tablet')));
    await assertSucceeds(getDoc(doc(as('dm'), 'parties', partyId, 'dmClaims', 'dm-tablet')));
    await assertFails(getDoc(doc(as('p1'), 'parties', partyId, 'dmClaims', 'dm-tablet')));
  });
});

// ---- F4: join and leave --------------------------------------------------------------------

describe('F4 join and leave', () => {
  it('a player joins with the code and sees the whole table', async () => {
    const { partyId, joinCode } = await table();
    const found = await api.findPartyByJoinCode(as('p3'), joinCode);
    expect(found).toBe(partyId);
    expect(await api.findPartyByJoinCode(as('p3'), 'ZZZZZZ')).toBeNull();
    await assertSucceeds(api.joinParty(as('p3'), 'p3', partyId, 'c3', elara, numbers()));
    const members = await assertSucceeds(getDocs(collection(as('p3'), 'parties', partyId, 'members')));
    expect(members.docs.map((d) => d.id).sort()).toEqual(['c1', 'c2', 'c3']);
    await assertSucceeds(getDoc(partyDoc('p3', partyId)));
  });
  it('strangers cannot read the members', async () => {
    const { partyId } = await table();
    await assertFails(getDocs(collection(as('stranger'), 'parties', partyId, 'members')));
    await assertFails(getDoc(memberDoc('stranger', partyId, 'c1')));
  });
  it("a member document can only be created for yourself, after taking a seat", async () => {
    const { partyId } = await table();
    await assertFails(setDoc(memberDoc('p1', partyId, 'c9'), memberData('p2', 'p1')));
    await assertFails(setDoc(memberDoc('p1', partyId, 'c9'), memberData('p2', 'p2')));
    await assertFails(setDoc(memberDoc('stranger', partyId, 'c9'), memberData('stranger')));
    await assertSucceeds(setDoc(memberDoc('p1', partyId, 'c9'), memberData('p1')));
  });
  it("joining can't take over another character's card", async () => {
    const { partyId } = await table();
    await assertFails(api.joinParty(as('p2'), 'p2', partyId, 'c1', boris, numbers()));
    // e.g. a phone whose storage was cleared (new anonymous uid): the DM removes the old card first
    await assertFails(api.joinParty(as('p1-new'), 'p1-new', partyId, 'c1', boris, numbers()));
    await api.removeMember(as('dm'), partyId, 'c1', 'p1');
    await assertSucceeds(api.joinParty(as('p1-new'), 'p1-new', partyId, 'c1', boris, numbers()));
  });
  it('the DM can also play a character', async () => {
    const { partyId } = await table();
    await assertSucceeds(setDoc(memberDoc('dm', partyId, 'npc'), memberData('dm')));
  });
  it('leaving deletes the character online and the seat', async () => {
    const { partyId } = await table();
    await assertSucceeds(api.leaveParty(as('p1'), 'p1', partyId, 'c1'));
    await assertFails(getDoc(partyDoc('p1', partyId)));
    await assertFails(getDocs(collection(as('p1'), 'parties', partyId, 'members')));
    expect((await getDocs(collection(as('dm'), 'parties', partyId, 'members'))).size).toBe(1);
  });
  it('keepSeat leaves the other character of the same device in place', async () => {
    const { partyId } = await table();
    await api.joinParty(as('p1'), 'p1', partyId, 'c1b', elara, numbers());
    expect((await api.myCharacterIds(as('p1'), 'p1', partyId)).sort()).toEqual(['c1', 'c1b']);
    await assertSucceeds(api.leaveParty(as('p1'), 'p1', partyId, 'c1', true));
    await assertSucceeds(getDoc(memberDoc('p1', partyId, 'c1b')));
  });
  it("a player can't delete another player's character; the DM can remove anyone", async () => {
    const { partyId } = await table();
    await assertFails(deleteDoc(memberDoc('p1', partyId, 'c2')));
    await assertFails(api.removeMember(as('p1'), partyId, 'c2', 'p2'));
    await assertSucceeds(api.removeMember(as('dm'), partyId, 'c2', 'p2'));
    // The removed player's phone: its pending change can't bring the character back.
    await assertFails(api.updateNumbers(as('p2'), 'p2', partyId, 'c2', numbers()));
    await assertFails(getDoc(partyDoc('p2', partyId)));
  });
});

// ---- F4 (#33): join from the character page, leave, removed by the DM -----------------------

describe('F4 joining with a code (#33)', () => {
  it('a wrong code writes nothing; a right one (any case, spaces) joins and returns the party name', async () => {
    const { partyId, joinCode } = await table();
    expect(await api.joinWithCode(as('p3'), 'p3', 'ZZZZZZ', 'c3', elara, numbers())).toBeNull();
    expect(await api.joinWithCode(as('p3'), 'p3', 'nonsense', 'c3', elara, numbers())).toBeNull();
    expect((await getDoc(partyDoc('dm', partyId))).data()?.memberUids).toEqual(['p1', 'p2']);
    const typed = ` ${joinCode.slice(0, 3).toLowerCase()} ${joinCode.slice(3)} `;
    expect(await api.joinWithCode(as('p3'), 'p3', typed, 'c3', elara, numbers())).toEqual({ partyId, name: 'The Red Hand' });
    expect((await getDoc(memberDoc('dm', partyId, 'c3'))).data()).toMatchObject({ ownerUid: 'p3', name: 'Elara', level: 5 });
  });
  it('joining again with the same character just rewrites its card', async () => {
    const { joinCode, partyId } = await table();
    await api.joinWithCode(as('p1'), 'p1', joinCode, 'c1', { ...boris, level: 4 }, numbers());
    expect((await getDoc(memberDoc('dm', partyId, 'c1'))).data()).toMatchObject({ level: 4 });
    expect((await getDocs(collection(as('dm'), 'parties', partyId, 'members'))).size).toBe(2);
  });
  it('a full party (8 characters) refuses a 9th and gives the seat back', async () => {
    const { partyId, joinCode } = await table();
    // p1 plays 6 more characters: 8 at the table, on 2 devices.
    for (let i = 0; i < 6; i++) await api.joinWithCode(as('p1'), 'p1', joinCode, `c1-${i}`, boris, numbers());
    await expect(api.joinWithCode(as('p3'), 'p3', joinCode, 'c3', elara, numbers())).rejects.toBeInstanceOf(api.PartyFullError);
    expect((await getDoc(partyDoc('dm', partyId))).data()?.memberUids).toEqual(['p1', 'p2']);
    await expect(api.joinWithCode(as('p2'), 'p2', joinCode, 'c2-b', elara, numbers())).rejects.toBeInstanceOf(api.PartyFullError);
    expect((await getDoc(partyDoc('dm', partyId))).data()?.memberUids).toEqual(['p1', 'p2']); // p2 keeps its seat (c2)
    expect((await getDocs(collection(as('dm'), 'parties', partyId, 'members'))).size).toBe(8);
  });
  it("another phone can't join with a character that is already at the table", async () => {
    const { partyId, joinCode } = await table();
    await expect(api.joinWithCode(as('p1-copy'), 'p1-copy', joinCode, 'c1', boris, numbers())).rejects.toBeInstanceOf(api.CharacterTakenError);
    expect((await getDoc(partyDoc('dm', partyId))).data()?.memberUids).toEqual(['p1', 'p2']);
  });
  it('leaving after the DM already removed the character just tidies up', async () => {
    const { partyId } = await table();
    await api.removeMember(as('dm'), partyId, 'c1');
    await assertSucceeds(api.leaveWithCharacter(as('p1'), 'p1', partyId, 'c1'));
    expect((await getDoc(partyDoc('dm', partyId))).data()?.memberUids).toEqual(['p2']);
    await api.removeMember(as('dm'), partyId, 'c2', 'p2');
    await assertSucceeds(api.leaveWithCharacter(as('p2'), 'p2', partyId, 'c2'));
  });
  it('leaveWithCharacter keeps the seat while the device has another character there', async () => {
    const { partyId } = await table();
    await api.joinParty(as('p1'), 'p1', partyId, 'c1b', elara, numbers());
    await api.leaveWithCharacter(as('p1'), 'p1', partyId, 'c1');
    expect((await getDoc(partyDoc('dm', partyId))).data()?.memberUids).toEqual(['p1', 'p2']);
    await api.leaveWithCharacter(as('p1'), 'p1', partyId, 'c1b');
    expect((await getDoc(partyDoc('dm', partyId))).data()?.memberUids).toEqual(['p2']);
  });
  it('whyGone tells a removal from a closed party', async () => {
    const { partyId } = await table();
    await api.removeMember(as('dm'), partyId, 'c1');
    expect(await api.whyGone(as('p1'), partyId)).toBe('removed');
    await api.removeMember(as('dm'), partyId, 'c2', 'p2');
    expect(await api.whyGone(as('p2'), partyId)).toBe('removed');
    await api.deleteParty(as('dm'), partyId);
    expect(await api.whyGone(as('p1'), partyId)).toBe('closed');
  });
});

describe("F4 a player can only write their own character's data", () => {
  it("can't create, change, rewrite or delete another player's card, or take it over", async () => {
    const { partyId } = await table();
    const stamp = { updatedAt: serverTimestamp(), updatedBy: 'p1' };
    // numbers, summary, a whole rewrite, a takeover, a delete — all refused
    await assertFails(api.updateNumbers(as('p1'), 'p1', partyId, 'c2', numbers()));
    await assertFails(api.updateSummary(as('p1'), 'p1', partyId, 'c2', { ...elara, name: 'Elara the Bad' }));
    await assertFails(setDoc(memberDoc('p1', partyId, 'c2'), memberData('p2', 'p1')));
    await assertFails(setDoc(memberDoc('p1', partyId, 'c2'), memberData('p1')));
    await assertFails(updateDoc(memberDoc('p1', partyId, 'c2'), { ownerUid: 'p1', ...stamp }));
    await assertFails(deleteDoc(memberDoc('p1', partyId, 'c2')));
    // a card for a new character always belongs to the writer
    await assertFails(setDoc(memberDoc('p1', partyId, 'c9'), memberData('p2', 'p1')));
    // their own card: every part
    await assertSucceeds(api.updateNumbers(as('p1'), 'p1', partyId, 'c1', numbers({ exhaustion: 2 })));
    await assertSucceeds(api.updateSummary(as('p1'), 'p1', partyId, 'c1', { ...boris, level: 4 }));
    await assertSucceeds(deleteDoc(memberDoc('p1', partyId, 'c1')));
    expect((await getDoc(memberDoc('p2', partyId, 'c2'))).data()).toMatchObject({ name: 'Elara', ownerUid: 'p2' });
  });
});

// ---- F5–F7: live numbers -------------------------------------------------------------------

describe('F5 a player changes their own numbers', () => {
  it('HP, temp HP, death saves, conditions, exhaustion, slots and uses', async () => {
    const { partyId } = await table();
    await assertSucceeds(
      api.updateNumbers(as('p1'), 'p1', partyId, 'c1', {
        hp: { current: 0, max: 31, temp: 0 },
        deathSaves: { successes: 1, failures: 2 },
        conditions: ['poisoned', 'prone', 'unconscious'],
        exhaustion: 2,
        slotsSpent: { '1': 2, '3': 1, pact: 1 },
        resourcesSpent: { 'feature-fighter-second-wind': 1, 'feature-fighter-action-surge': 1 },
      }),
    );
    const snap = await getDoc(memberDoc('dm', partyId, 'c1'));
    expect(snap.data()).toMatchObject({ hp: { current: 0, max: 31, temp: 0 }, conditions: ['poisoned', 'prone', 'unconscious'], updatedBy: 'p1' });
  });
  it('their own summary after Level Up, but never the owner', async () => {
    const { partyId } = await table();
    await assertSucceeds(api.updateSummary(as('p1'), 'p1', partyId, 'c1', { ...boris, level: 4, subclassId: 'subclass-fighter-champion' }));
    await assertFails(updateDoc(memberDoc('p1', partyId, 'c1'), { ownerUid: 'p2', updatedAt: serverTimestamp(), updatedBy: 'p1' }));
  });
  it('every change is stamped with the server time and the writer', async () => {
    const { partyId } = await table();
    await assertFails(updateDoc(memberDoc('p1', partyId, 'c1'), { 'hp.current': 10 }));
    await assertFails(updateDoc(memberDoc('p1', partyId, 'c1'), { 'hp.current': 10, updatedAt: Timestamp.now(), updatedBy: 'p1' }));
    await assertFails(updateDoc(memberDoc('p1', partyId, 'c1'), { 'hp.current': 10, updatedAt: serverTimestamp(), updatedBy: 'dm' }));
    await assertSucceeds(updateDoc(memberDoc('p1', partyId, 'c1'), { 'hp.current': 10, updatedAt: serverTimestamp(), updatedBy: 'p1' }));
  });
  it("only the listed fields go online (no PIN, inventory, spells)", async () => {
    const { partyId } = await table();
    for (const extra of [{ pin: { hash: 'x' } }, { inventory: [] }, { spells: { prepared: [] } }, { notes: 'x' }]) {
      await assertFails(updateDoc(memberDoc('p1', partyId, 'c1'), { ...extra, updatedAt: serverTimestamp(), updatedBy: 'p1' }));
    }
  });
});

describe('F5 field types and sizes', () => {
  const bad: [string, Record<string, unknown>][] = [
    ['level 0', { level: 0 }],
    ['level 21', { level: 21 }],
    ['level as text', { level: '3' }],
    ['level 2.5', { level: 2.5 }],
    ['an empty name', { name: '' }],
    ['a 41-letter name', { name: 'x'.repeat(41) }],
    ['a number as species', { speciesId: 5 }],
    ['a 33-letter class', { classId: 'x'.repeat(33) }],
    ['a number as subclass', { subclassId: 5 }],
    ['HP below 0', { hp: { current: -1, max: 31, temp: 0 } }],
    ['HP over 999', { hp: { current: 1000, max: 31, temp: 0 } }],
    ['max HP 0', { hp: { current: 0, max: 0, temp: 0 } }],
    ['temp HP 1.5', { hp: { current: 1, max: 31, temp: 1.5 } }],
    ['an extra HP field', { hp: { current: 1, max: 31, temp: 0, x: 1 } }],
    ['a missing HP field', { hp: { current: 1, max: 31 } }],
    ['4 death save failures', { deathSaves: { successes: 0, failures: 4 } }],
    ['a made-up condition', { conditions: ['cursed'] }],
    ['conditions as text', { conditions: 'poisoned' }],
    ['15 conditions', { conditions: Array(15).fill('prone') }],
    ['exhaustion 7', { exhaustion: 7 }],
    ['exhaustion -1', { exhaustion: -1 }],
    ['spell level 10', { slotsSpent: { '10': 1 } }],
    ['negative slots', { slotsSpent: { '1': -1 } }],
    ['21 slots spent', { slotsSpent: { '2': 21 } }],
    ['slots as text', { slotsSpent: { '2': '1' } }],
    ['41 resources', { resourcesSpent: Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`r${i}`, 1])) }],
    ['resources as a list', { resourcesSpent: [1, 2] }],
    ['an extra field', { inventory: [] }],
  ];
  it.each(bad)('refuses %s', async (_label, over) => {
    const { partyId } = await table();
    await assertFails(setDoc(memberDoc('p1', partyId, 'c1-new'), memberData('p1', 'p1', over)));
    await assertFails(updateDoc(memberDoc('p1', partyId, 'c1'), { ...over, updatedAt: serverTimestamp(), updatedBy: 'p1' }));
  });
  it('accepts the edges: no max HP yet, 999 HP, 3/3 death saves, exhaustion 6, all 14 conditions', async () => {
    const { partyId } = await table();
    await assertSucceeds(
      updateDoc(memberDoc('p1', partyId, 'c1'), {
        hp: { current: 999, max: null, temp: 999 },
        deathSaves: { successes: 3, failures: 3 },
        exhaustion: 6,
        conditions: ['blinded', 'charmed', 'deafened', 'frightened', 'grappled', 'incapacitated', 'invisible', 'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious'],
        slotsSpent: { '9': 20, pact: 4 },
        level: 20,
        updatedAt: serverTimestamp(),
        updatedBy: 'p1',
      }),
    );
  });
  it('a member must have every field', async () => {
    const { partyId } = await table();
    const data: Record<string, unknown> = memberData('p1');
    delete data.exhaustion;
    await assertFails(setDoc(memberDoc('p1', partyId, 'c1-new'), data));
  });
});

describe('F6/F7 the DM and the other players', () => {
  it("players see the others but can't change them", async () => {
    const { partyId } = await table();
    await assertSucceeds(getDoc(memberDoc('p1', partyId, 'c2')));
    await assertFails(api.updateNumbers(as('p1'), 'p1', partyId, 'c2', numbers({ hp: { current: 1, max: 38, temp: 0 } })));
    await assertFails(updateDoc(memberDoc('p1', partyId, 'c2'), { 'hp.current': 1, updatedAt: serverTimestamp(), updatedBy: 'p2' }));
  });
  it('the DM changes HP, conditions, exhaustion, slots and uses', async () => {
    const { partyId } = await table();
    await assertSucceeds(
      api.updateNumbers(as('dm'), 'dm', partyId, 'c1', numbers({ hp: { current: 24, max: 31, temp: 0 }, conditions: ['poisoned'], exhaustion: 1 })),
    );
    await assertSucceeds(updateDoc(memberDoc('dm', partyId, 'c2'), { 'slotsSpent.2': 1, updatedAt: serverTimestamp(), updatedBy: 'dm' }));
    const snap = await getDoc(memberDoc('p1', partyId, 'c1'));
    expect(snap.data()).toMatchObject({ hp: { current: 24 }, conditions: ['poisoned'], updatedBy: 'dm' });
  });
  it("the DM can't change a character's name, class, level or owner", async () => {
    const { partyId } = await table();
    const stamp = { updatedAt: serverTimestamp(), updatedBy: 'dm' };
    await assertFails(updateDoc(memberDoc('dm', partyId, 'c1'), { name: 'Bob', ...stamp }));
    await assertFails(updateDoc(memberDoc('dm', partyId, 'c1'), { level: 20, ...stamp }));
    await assertFails(updateDoc(memberDoc('dm', partyId, 'c1'), { classId: 'wizard', ...stamp }));
    await assertFails(updateDoc(memberDoc('dm', partyId, 'c1'), { ownerUid: 'dm', ...stamp }));
    await assertFails(api.updateSummary(as('dm'), 'dm', partyId, 'c1', { ...boris, level: 20 }));
  });
  it("the DM's changes are validated too", async () => {
    const { partyId } = await table();
    await assertFails(updateDoc(memberDoc('dm', partyId, 'c1'), { 'hp.current': -5, updatedAt: serverTimestamp(), updatedBy: 'dm' }));
  });
  it("a DM of another party can't touch this one", async () => {
    const { partyId } = await table();
    await api.createParty(as('dm2'), 'dm2', 'Other');
    await assertFails(api.updateNumbers(as('dm2'), 'dm2', partyId, 'c1', numbers()));
    await assertFails(api.removeMember(as('dm2'), partyId, 'c1'));
  });
});

describe('F6 the party table (#35)', () => {
  it('everyone at the table reads every card (watchMembers): the DM and each player', async () => {
    const { partyId } = await table();
    for (const who of ['dm', 'p1', 'p2']) {
      const snap = await getDocs(collection(as(who), 'parties', partyId, 'members'));
      expect(snap.docs.map((d) => d.id).sort(), who).toEqual(['c1', 'c2']);
    }
  });
  it("a player's details of another card are read-only: every kind of write is refused", async () => {
    const { partyId } = await table();
    const stamp = { updatedAt: serverTimestamp(), updatedBy: 'p2' };
    await assertFails(api.patchNumbers(as('p2'), 'p2', partyId, 'c1', [{ path: ['hp'], set: { current: 1, max: 31, temp: 0 } }]));
    await assertFails(api.patchNumbers(as('p2'), 'p2', partyId, 'c1', [{ path: ['conditions'], add: ['prone'] }]));
    await assertFails(updateDoc(memberDoc('p2', partyId, 'c1'), { exhaustion: 2, ...stamp }));
    await assertFails(updateDoc(memberDoc('p2', partyId, 'c1'), { 'deathSaves.failures': 3, ...stamp }));
    await assertFails(updateDoc(memberDoc('p2', partyId, 'c1'), { 'slotsSpent.1': 2, ...stamp }));
    await assertFails(api.removeMember(as('p2'), partyId, 'c1'));
    const d = (await getDoc(memberDoc('p1', partyId, 'c1'))).data()!;
    expect(d).toMatchObject({ hp: { current: 31 }, exhaustion: 0, conditions: [] });
  });
  it('the DM may write the same numbers (the DM tools in the details, #36)', async () => {
    const { partyId } = await table();
    await assertSucceeds(api.patchNumbers(as('dm'), 'dm', partyId, 'c1', [{ path: ['hp'], set: { current: 1, max: 31, temp: 0 } }]));
    await assertSucceeds(updateDoc(memberDoc('dm', partyId, 'c1'), { 'deathSaves.failures': 1, updatedAt: serverTimestamp(), updatedBy: 'dm' }));
  });
});

// ---- F7 (#36): the DM tools write exactly these patches --------------------------------------

describe('F7 DM tools (#36)', () => {
  it("the DM's tools: damage, a condition, Exhaustion, a slot and a use, as the tools write them", async () => {
    const { partyId } = await table();
    let now = numbers({ hp: { current: 31, max: 31, temp: 5 } });
    await api.patchNumbers(as('p1'), 'p1', partyId, 'c1', numbersPatch(numbers(), now));
    const steps = [
      (n: MemberNumbers) => ({ ...n, hp: { current: 28, max: 31, temp: 0 } }),
      (n: MemberNumbers) => dm.withCondition(n, 'poisoned', true),
      (n: MemberNumbers) => dm.withExhaustion(n, 6),
      (n: MemberNumbers) => dm.withSlotSpent(n, '1', 0, 4),
      (n: MemberNumbers) => dm.withSlotSpent(n, '2', 3, 3),
      (n: MemberNumbers) => dm.withUseSpent(n, 'feature-fighter-second-wind', 2, 2),
      (n: MemberNumbers) => dm.withUseSpent(n, 'species-x', 0, null),
    ];
    for (const step of steps) {
      const next = step(now);
      await assertSucceeds(api.patchNumbers(as('dm'), 'dm', partyId, 'c1', numbersPatch(now, next)));
      now = next;
    }
    const d = (await getDoc(memberDoc('p1', partyId, 'c1'))).data()!;
    expect(d).toMatchObject({
      hp: { current: 28, max: 31, temp: 0 },
      conditions: ['poisoned'],
      exhaustion: 6,
      slotsSpent: { '2': 3 },
      resourcesSpent: { 'feature-fighter-second-wind': 2 },
      updatedBy: 'dm',
    });
    expect(d.slotsSpent['1']).toBeUndefined();
  });
  it('a player sees none of it: the same patches on another card are refused', async () => {
    const { partyId } = await table();
    await assertFails(api.patchNumbers(as('p2'), 'p2', partyId, 'c1', numbersPatch(numbers(), dm.withCondition(numbers(), 'prone', true))));
    await assertFails(api.removeMember(as('p2'), partyId, 'c1', dm.removeDeviceFor([], 'c1')));
  });
  it("remove: the phone loses access too, unless it has another character at the table", async () => {
    const { partyId } = await table();
    await api.joinParty(as('p1'), 'p1', partyId, 'c1b', elara, numbers());
    const seats = (await getDocs(collection(as('dm'), 'parties', partyId, 'members'))).docs.map((x) => ({ id: x.id, member: x.data() as never }));
    expect(dm.removeDeviceFor(seats, 'c1')).toBeUndefined();
    await assertSucceeds(api.removeMember(as('dm'), partyId, 'c1', dm.removeDeviceFor(seats, 'c1')));
    await assertSucceeds(getDoc(memberDoc('p1', partyId, 'c1b')));
    expect(dm.removeDeviceFor(seats, 'c2')).toBe('p2');
    await assertSucceeds(api.removeMember(as('dm'), partyId, 'c2', dm.removeDeviceFor(seats, 'c2')));
    await assertFails(getDoc(partyDoc('p2', partyId)));
    expect((await getDoc(partyDoc('dm', partyId))).data()!.memberUids).toEqual(['p1']);
  });
});

// ---- F5 (#34): live sync writes only the changed fields -------------------------------------

describe('F5 live sync patches (#34)', () => {
  it('the owner patches every kind of field: HP, slot set/delete, odd resource keys, conditions', async () => {
    const { partyId } = await table();
    const ops: PatchOp[] = [
      { path: ['hp'], set: { current: 12, max: 31, temp: 3 } },
      { path: ['deathSaves'], set: { successes: 1, failures: 0 } },
      { path: ['exhaustion'], set: 2 },
      { path: ['slotsSpent', '1'], delete: true },
      { path: ['slotsSpent', 'pact'], set: 1 },
      { path: ['resourcesSpent', 'feature-x:odd.key'], set: 2 },
      { path: ['conditions'], add: ['poisoned', 'prone'] },
    ];
    await assertSucceeds(api.patchNumbers(as('p1'), 'p1', partyId, 'c1', ops));
    await assertSucceeds(api.patchNumbers(as('p1'), 'p1', partyId, 'c1', [{ path: ['conditions'], remove: ['prone'] }]));
    const d = (await getDoc(memberDoc('dm', partyId, 'c1'))).data()!;
    expect(d).toMatchObject({ hp: { current: 12, max: 31, temp: 3 }, exhaustion: 2, conditions: ['poisoned'], slotsSpent: { pact: 1 }, updatedBy: 'p1' });
    expect(d.slotsSpent['1']).toBeUndefined();
    expect(d.resourcesSpent['feature-x:odd.key']).toBe(2);
  });
  it('a player and the DM changing different fields at once both stick', async () => {
    const { partyId } = await table();
    await Promise.all([
      api.patchNumbers(as('p1'), 'p1', partyId, 'c1', [{ path: ['slotsSpent', '2'], set: 1 }]),
      api.patchNumbers(as('dm'), 'dm', partyId, 'c1', numbersPatch(numbers(), numbers({ conditions: ['poisoned'], hp: { current: 24, max: 31, temp: 0 } }))),
    ]);
    const d = (await getDoc(memberDoc('p1', partyId, 'c1'))).data()!;
    expect(d).toMatchObject({ slotsSpent: { '1': 1, '2': 1 }, conditions: ['poisoned'], hp: { current: 24 } });
  });
  it("the DM may patch; another player may not; nobody patches outside the numbers", async () => {
    const { partyId } = await table();
    await assertSucceeds(api.patchNumbers(as('dm'), 'dm', partyId, 'c1', [{ path: ['exhaustion'], set: 1 }]));
    await assertFails(api.patchNumbers(as('p2'), 'p2', partyId, 'c1', [{ path: ['exhaustion'], set: 1 }]));
    for (const path of [['pin'], ['inventory'], ['spells'], ['notes'], ['features'], ['hp', 'x']]) {
      await assertFails(api.patchNumbers(as('p1'), 'p1', partyId, 'c1', [{ path, set: 1 } as unknown as PatchOp]));
    }
    await assertFails(api.patchNumbers(as('p1'), 'p1', partyId, 'c1', [{ path: ['slotsSpent', '10'], set: 1 }]));
    await assertFails(api.patchNumbers(as('p1'), 'p1', partyId, 'c1', [{ path: ['hp'], set: { current: -1, max: 31, temp: 0 } }]));
  });
  it('a patch never brings back a removed character', async () => {
    const { partyId } = await table();
    await api.removeMember(as('dm'), partyId, 'c1');
    await assertFails(api.patchNumbers(as('p1'), 'p1', partyId, 'c1', [{ path: ['exhaustion'], set: 1 }]));
    expect((await getDoc(memberDoc('dm', partyId, 'c1'))).exists()).toBe(false);
  });
  it('the online data of a real character holds no PIN hash, inventory, notes or spell lists', async () => {
    const { partyId } = await table();
    const r = { ...fullRecord(), health: { maxHp: 31, hp: 24, tempHp: 5, deathSaves: { successes: 0, failures: 0 }, conditions: ['poisoned' as const], exhaustion: 1 } };
    const { summary, numbers: n } = memberFromRecord(r);
    await assertSucceeds(api.joinParty(as('p3'), 'p3', partyId, r.id, summary, n));
    await assertSucceeds(api.patchNumbers(as('p3'), 'p3', partyId, r.id, numbersPatch(n, { ...n, exhaustion: 2 })));
    const d = (await getDoc(memberDoc('dm', partyId, r.id))).data()!;
    expect(Object.keys(d).sort()).toEqual(
      ['ownerUid', 'name', 'speciesId', 'classId', 'subclassId', 'level', 'hp', 'deathSaves', 'conditions', 'exhaustion', 'slotsSpent', 'resourcesSpent', 'updatedAt', 'updatedBy'].sort(),
    );
    const online = JSON.stringify(d);
    for (const secret of [r.pin!.hash, r.pin!.salt, 'Rope (50 ft)', 'hemp', 'Healing potion', 'spell-cure-wounds', 'spell-druidcraft', 'Moon Blessing']) {
      expect(online).not.toContain(secret);
    }
  });
});

// ---- F9: fight and turn order --------------------------------------------------------------

describe('F9 fight and turn order', () => {
  const entries = [
    { id: 'c2', position: 1 },
    { id: DM_SPOT, position: 2 },
    { id: 'c1', position: 3 },
  ];
  async function fight() {
    const t = await table();
    await api.startFight(as('dm'), t.partyId, entries);
    const snap = await getDoc(partyDoc('dm', t.partyId));
    return { ...t, fight: snap.data()!.fight as Fight };
  }
  const fightOf = async (partyId: string) => (await getDoc(partyDoc('dm', partyId))).data()!.fight as Fight | null;

  it('only the DM starts, changes and ends a fight', async () => {
    const { partyId } = await table();
    await assertFails(api.startFight(as('p1'), partyId, entries));
    await assertSucceeds(api.startFight(as('dm'), partyId, entries));
    const f = (await fightOf(partyId))!;
    expect(f.order.map((e) => e.id)).toEqual(['c2', 'dm', 'c1']);
    await assertFails(api.reorder(as('p1'), partyId, f, [...entries, { id: 'c3', position: 4 }]));
    await assertSucceeds(api.reorder(as('dm'), partyId, f, [...entries, { id: 'c3', position: 4 }]));
    await assertFails(api.endFight(as('p1'), partyId));
    await assertSucceeds(api.endFight(as('dm'), partyId));
    expect(await fightOf(partyId)).toBeNull();
  });
  it('everyone in the party sees the order', async () => {
    const { partyId } = await fight();
    expect((await getDoc(partyDoc('p1', partyId))).data()?.fight.order).toHaveLength(3);
  });
  it('Next turn: the DM moves on; after the last it goes back to 1 and the round goes up', async () => {
    const { partyId, fight: f0 } = await fight();
    await assertSucceeds(api.nextTurn(as('dm'), partyId, f0));
    const f1 = (await fightOf(partyId))!;
    await assertSucceeds(api.nextTurn(as('dm'), partyId, f1));
    const f2 = (await fightOf(partyId))!;
    await assertSucceeds(api.nextTurn(as('dm'), partyId, f2));
    expect(await fightOf(partyId)).toMatchObject({ currentIndex: 0, round: 2, turn: 3 });
  });
  it('End my turn: only the player whose turn it is', async () => {
    const { partyId, fight: f0 } = await fight(); // c2 (p2) goes first
    await assertFails(api.nextTurn(as('p1'), partyId, f0));
    await assertFails(api.nextTurn(as('stranger'), partyId, f0));
    await assertSucceeds(api.nextTurn(as('p2'), partyId, f0));
    const f1 = (await fightOf(partyId))!; // DM spot: no player can end it
    await assertFails(api.nextTurn(as('p1'), partyId, f1));
    await assertFails(api.nextTurn(as('p2'), partyId, f1));
    await assertSucceeds(api.nextTurn(as('dm'), partyId, f1));
    const f2 = (await fightOf(partyId))!; // c1 (p1), last: wraps to round 2
    await assertSucceeds(api.nextTurn(as('p1'), partyId, f2));
    expect(await fightOf(partyId)).toMatchObject({ currentIndex: 0, round: 2 });
  });
  it('If the DM and the player end the same turn at once, it moves on only once', async () => {
    const { partyId, fight: f0 } = await fight();
    await assertSucceeds(api.nextTurn(as('p2'), partyId, f0));
    // The DM's tap was based on the same turn: it writes exactly what is already there, so
    // nothing moves (a harmless no-op), and a double tap by the player is the same.
    await api.nextTurn(as('dm'), partyId, f0);
    await api.nextTurn(as('p2'), partyId, f0);
    expect(await fightOf(partyId)).toMatchObject({ currentIndex: 1, turn: 1, round: 1 });
  });
  it('a turn change based on an old turn is refused', async () => {
    const { partyId, fight: f0 } = await fight();
    await assertSucceeds(api.nextTurn(as('dm'), partyId, f0));
    const f1 = (await fightOf(partyId))!;
    await assertSucceeds(api.nextTurn(as('dm'), partyId, f1));
    await assertFails(api.nextTurn(as('dm'), partyId, f0)); // stale: would go back to turn 1
    await assertFails(api.nextTurn(as('p2'), partyId, f0)); // p2's turn is over
    // DM reordered meanwhile: the player's stale "End my turn" can't undo it
    const { partyId: p2, fight: g0 } = await fight();
    await assertSucceeds(api.reorder(as('dm'), p2, g0, [{ id: 'c2', position: 1 }, { id: 'c1', position: 2 }, { id: DM_SPOT, position: 3 }]));
    await assertFails(api.nextTurn(as('p2'), p2, g0));
    expect((await fightOf(p2))!.order.map((e) => e.id)).toEqual(['c2', 'c1', 'dm']);
  });
  it("a player can't skip ahead, change the order or forget the round", async () => {
    const { partyId, fight: f0 } = await fight();
    const set = (fight: Fight) => updateDoc(partyDoc('p2', partyId), { fight });
    await assertFails(set({ ...f0, currentIndex: 2, turn: 1 }));
    await assertFails(set({ ...advanceFight(f0), order: [...f0.order].reverse() }));
    await assertFails(set({ ...advanceFight(f0), round: 5 }));
    await assertFails(set({ ...f0, currentIndex: 1 }));
    await assertFails(updateDoc(partyDoc('p2', partyId), { fight: advanceFight(f0), name: 'x' }));
    // last player wrapping without a new round
    const last: Fight = { ...f0, currentIndex: 2 };
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore() as unknown as Firestore, 'parties', partyId), { fight: last }));
    await assertFails(updateDoc(partyDoc('p1', partyId), { fight: { ...last, currentIndex: 0, turn: last.turn + 1 } }));
    await assertSucceeds(updateDoc(partyDoc('p1', partyId), { fight: advanceFight(last) }));
  });
  it('the fight must be well formed', async () => {
    const { partyId, fight: f0 } = await fight();
    const set = (fight: unknown) => updateDoc(partyDoc('dm', partyId), { fight });
    await assertFails(set({ ...f0, currentIndex: 3, turn: 1 }));
    await assertFails(set({ ...f0, round: 0, turn: 1 }));
    await assertFails(set({ ...f0, order: [], currentIndex: 0, turn: 1 }));
    await assertFails(set({ ...f0, order: Array.from({ length: 21 }, (_, i) => ({ id: `c${i}`, position: i + 1 })), turn: 1 }));
    await assertFails(set({ ...f0, active: true, turn: 1 }));
    await assertFails(set({ ...f0, turn: 5 }));
    await assertSucceeds(set({ ...f0, turn: 1 }));
  });
  it('DM and player tapping at the very same moment: exactly one move; a refused one is permission-denied', async () => {
    const { partyId, fight: f0 } = await fight();
    const results = await Promise.allSettled([api.nextTurn(as('dm'), partyId, f0), api.nextTurn(as('p2'), partyId, f0)]);
    expect(await fightOf(partyId)).toMatchObject({ currentIndex: 1, turn: 1, round: 1 });
    for (const r of results) if (r.status === 'rejected') expect((r.reason as { code?: string }).code).toBe('permission-denied');
    // a refused stale write from a player always reads as permission-denied (the UI ignores it quietly)
    const stale = await api.nextTurn(as('p2'), partyId, f0).then(() => null, (e: { code?: string }) => e.code);
    expect(stale === null || stale === 'permission-denied').toBe(true);
    expect(await fightOf(partyId)).toMatchObject({ currentIndex: 1, turn: 1 });
  });
  it("players can't start, reorder, add themselves to the order or end a fight", async () => {
    const { partyId, fight: f0 } = await fight();
    // (writing back exactly what is there changes nothing, so use a different order)
    await assertFails(api.startFight(as('p1'), partyId, entries.map((e) => ({ ...e, position: 4 - e.position }))));
    await assertFails(api.syncRoster(as('p1'), partyId, f0, ['c1', 'c2', 'c9']));
    await assertFails(api.reorder(as('p2'), partyId, f0, entries.map((e) => ({ ...e, position: 4 - e.position }))));
    await assertFails(api.endFight(as('p2'), partyId)); // even on their own turn
    expect(await fightOf(partyId)).toEqual(f0);
  });
  it('the DM’s phone keeps the order in step: a removed player drops out, a joiner goes last', async () => {
    const { partyId, fight: f0 } = await fight(); // c2, dm, c1
    await api.removeMember(as('dm'), partyId, 'c2', 'p2'); // it was c2's turn
    await assertSucceeds(api.syncRoster(as('dm'), partyId, f0, ['c1']));
    const f1 = (await fightOf(partyId))!;
    expect(f1.order).toEqual([{ id: 'dm', position: 1 }, { id: 'c1', position: 2 }]);
    expect(f1).toMatchObject({ currentIndex: 0, round: 1, turn: 1 });
    // a second DM phone doing the same from the same fight changes nothing more
    await api.syncRoster(as('dm'), partyId, f0, ['c1']).catch(() => undefined);
    expect(await fightOf(partyId)).toEqual(f1);
    await assertSucceeds(api.syncRoster(as('dm'), partyId, f1, ['c1', 'c3']));
    expect((await fightOf(partyId))!.order.map((e) => e.id)).toEqual(['dm', 'c1', 'c3']);
  });
  it('a removed player drops out of the order (DM reorders)', async () => {
    const { partyId, fight: f0 } = await fight();
    await api.removeMember(as('dm'), partyId, 'c1', 'p1');
    await assertSucceeds(api.reorder(as('dm'), partyId, f0, entries.filter((e) => e.id !== 'c1')));
    expect((await fightOf(partyId))!.order.map((e) => e.id)).toEqual(['c2', 'dm']);
  });
});
