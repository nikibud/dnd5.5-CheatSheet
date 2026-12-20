// #34: saving live-sync results in the player's IndexedDB record. Each function is one
// read-modify-write transaction that touches only its own fields, like updateHealth() in
// store.ts, and only while the character is still in that party (a late snapshot never brings
// a link back after Leave or a removal). No Firebase here.
import { migrate, type CharacterRecord } from '../character/schema.ts';
import { openCharacterDb } from '../character/store.ts';
import type { MemberNumbers } from './model.ts';
import type { Units } from './sync.ts';
import { applyUnitsToRecord } from './fromRecord.ts';

const STORE = 'characters';

async function change(id: string, partyId: string, edit: (r: CharacterRecord) => CharacterRecord): Promise<boolean> {
  const db = await openCharacterDb();
  const tx = db.transaction(STORE, 'readwrite');
  const saved = await tx.store.get(id);
  if (!saved || saved.party?.partyId !== partyId) {
    await tx.done;
    return false;
  }
  await tx.store.put(edit(migrate(saved)));
  await tx.done;
  return true;
}

const withSynced = (r: CharacterRecord, synced: MemberNumbers | null): CharacterRecord =>
  synced && r.party ? { ...r, party: { ...r.party, synced } } : r;

/** A DM's change (units from sync.ts) into health/resources, plus the confirmed numbers. */
export function saveRemoteNumbers(id: string, partyId: string, units: Units, keys: string[], synced: MemberNumbers | null): Promise<boolean> {
  return change(id, partyId, (r) => ({ ...withSynced(applyUnitsToRecord(r, units, keys), synced), updatedAt: new Date().toISOString() }));
}

/** Only the numbers the server confirmed (record.party.synced). */
export function saveSynced(id: string, partyId: string, synced: MemberNumbers): Promise<boolean> {
  return change(id, partyId, (r) => withSynced(r, synced));
}
