// #35 (user request on PR 45): a change made at the party table to a character's numbers.
//
// The data flow, so the phone's record and the card online never drift apart:
// 1. The change is computed from the card's numbers online (what everyone sees on the table,
//    including a DM's latest change that the phone may not have yet), and only the units that
//    changed are written with api.patchNumbers(), exactly like a DM's change. The rules let the
//    owner and the party's DMs write, nobody else.
// 2. Firestore shows the write on the table at once (also offline: it waits in Firestore's own
//    persistent queue and is sent when the signal is back, even after the app was closed).
// 3. For the player's own character: once the server has the write, the same units go into the
//    character's IndexedDB record (health) and into record.party.synced, the base of #34's
//    sync engine. So when the character page opens, the engine sees local = base = what we
//    wrote: it neither writes it again (which could undo a DM's later change) nor applies it
//    twice. A DM change that came after it still differs from that base, so it is applied.
//    If the app closes before the server answers, nothing is lost either: the character page's
//    listener gets the write from the server and applies it as an incoming change (base ≠ server).
import type { CharacterRecord } from '../character/schema.ts';
import { migrate } from '../character/schema.ts';
import { openCharacterDb } from '../character/store.ts';
import type { PartyClient } from './index';
import type { MemberNumbers } from './model.ts';
import { changedUnits, fromUnits, patchFor, toUnits, withUnits, type Units } from './sync.ts';
import { applyUnitsToRecord } from './fromRecord.ts';

/**
 * Put units confirmed by the server into the local record: health/resources and
 * record.party.synced. Only while the character is still in that party; false otherwise
 * (not on this phone, or left in the meantime).
 */
export async function saveTableNumbers(id: string, partyId: string, units: Units, keys: string[]): Promise<boolean> {
  if (!keys.length) return false;
  const db = await openCharacterDb();
  const tx = db.transaction('characters', 'readwrite');
  const saved = await tx.store.get(id);
  if (!saved || saved.party?.partyId !== partyId) {
    await tx.done;
    return false;
  }
  const r: CharacterRecord = migrate(saved);
  const next = applyUnitsToRecord(r, units, keys);
  const party = next.party && next.party.synced ? { ...next.party, synced: fromUnits(withUnits(toUnits(next.party.synced), units, keys)) } : next.party;
  await tx.store.put({ ...next, party, updatedAt: new Date().toISOString() });
  await tx.done;
  return true;
}

// Saves one after another, in the order the server confirmed the writes (the last tap wins).
let saving: Promise<unknown> = Promise.resolve();

export interface WriteOptions {
  /** The player's own character on this phone: also update its local record once confirmed. */
  own: boolean;
}

/**
 * Write the change from `before` to `after` (the card's numbers) to the table. Resolves when the
 * server has it (offline: when the signal is back); rejects when the rules refuse it.
 */
export function writeTableNumbers(client: PartyClient, partyId: string, characterId: string, before: MemberNumbers, after: MemberNumbers, opts: WriteOptions): Promise<void> {
  const units = toUnits(after);
  const keys = changedUnits(toUnits(before), units);
  if (!keys.length) return Promise.resolve();
  const written = client.api.patchNumbers(client.db, client.uid, partyId, characterId, patchFor(keys, units));
  if (!opts.own) return written;
  return written.then(() => {
    const job = saving.then(() => saveTableNumbers(characterId, partyId, units, keys));
    saving = job.catch((e: unknown) => console.warn('Party table: could not save on this phone', e));
    return saving.then(() => undefined);
  });
}
