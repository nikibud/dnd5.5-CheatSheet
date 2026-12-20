// Live sync on the character page (F5, #34): every change to the live record's HP, conditions,
// slots or uses (from any control: HP block, use counters, rests, Undo) is written to the
// party, and changes from the DM are put into the live record and saved in IndexedDB.
//
// No second listener: PartyJoinPanel's watchMember() (which already notices a removal) hands
// each snapshot to `remote`, and calls `attach` once Firebase is loaded. The merge rules (no
// echo loops, last write wins per field, offline + app closed) are in sync.ts.
// No Firebase import here (types only): the SDK stays lazy.
import { useEffect, useMemo, useRef } from 'preact/hooks';
import type { CharacterRecord } from '../character/schema.ts';
import type { RecordChange } from '../character/useLiveRecord.ts';
import type { PartyClient } from './index';
import type { MemberDoc, MemberNumbers } from './model.ts';
import type { Synced } from './api';
import { applyUnitsToRecord, numbersFromRecord } from './fromRecord.ts';
import { NumbersSync, toUnits } from './sync.ts';
import { saveRemoteNumbers, saveSynced } from './syncStore.ts';

export interface NumbersSyncControls {
  /** Firebase is ready: write what changed on the phone since the server last confirmed it. */
  attach: (client: PartyClient) => void;
  /** The listener stopped (left, removed, page closed). */
  detach: () => void;
  /** A snapshot of this character's card (from PartyJoinPanel's watchMember). */
  remote: (snap: Synced<MemberDoc | null>) => void;
}

export function useNumbersSync(record: CharacterRecord, onChange: (change: RecordChange) => void): NumbersSyncControls {
  const partyId = record.party?.partyId ?? null;
  const id = record.id;
  const live = useRef(record);
  live.current = record;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const client = useRef<PartyClient | null>(null);
  // IndexedDB saves one after another, so the last confirmed numbers are what stays.
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  // One engine per party link, seeded with what the server last confirmed (saved on the phone).
  const engine = useMemo(() => (partyId ? new NumbersSync(record.party?.synced) : null), [partyId, id]);

  const save = (job: () => Promise<unknown>) => {
    saving.current = saving.current.then(job).catch((e: unknown) => console.warn('Party sync: could not save on this phone', e));
  };
  /** Keep record.party.synced on screen in step too (so saving the link later never rolls it back). */
  const setSynced = (r: CharacterRecord, synced: MemberNumbers) =>
    r.party && r.party.partyId === partyId ? { ...r, party: { ...r.party, synced } } : r;

  const push = () => {
    const c = client.current;
    if (!c || !engine || !partyId) return;
    const ops = engine.local(numbersFromRecord(live.current));
    // Not awaited: offline it resolves only when the signal is back (the write waits in IndexedDB).
    if (ops) c.api.patchNumbers(c.db, c.uid, partyId, id, ops).catch((e: unknown) => console.warn('Party sync: write refused', e));
  };

  // Every change to the numbers on the phone.
  const unitsKey = JSON.stringify(toUnits(numbersFromRecord(record)));
  useEffect(push, [unitsKey, engine]);

  const controls = useRef<NumbersSyncControls>(null as unknown as NumbersSyncControls);
  controls.current = {
    attach(c) {
      client.current = c;
      push();
    },
    detach() {
      client.current = null;
    },
    remote(snap) {
      if (!engine || !partyId) return;
      const res = engine.remote(snap, numbersFromRecord(live.current));
      const pid = partyId;
      if (res.apply) {
        const { apply, applyKeys, confirmed } = res;
        onChangeRef.current((r) => {
          const next = applyUnitsToRecord(r, apply, applyKeys);
          return confirmed ? setSynced(next, confirmed) : next;
        });
        save(() => saveRemoteNumbers(id, pid, apply, applyKeys, confirmed));
      } else if (res.confirmed) {
        const confirmed = res.confirmed;
        onChangeRef.current((r) => setSynced(r, confirmed));
        save(() => saveSynced(id, pid, confirmed));
      }
      const c = client.current;
      if (res.write && c) c.api.patchNumbers(c.db, c.uid, pid, id, res.write).catch(() => undefined);
    },
  };
  // Stable functions for the listener effect in PartyJoinPanel.
  return useMemo(
    () => ({
      attach: (c) => controls.current.attach(c),
      detach: () => controls.current.detach(),
      remote: (s) => controls.current.remote(s),
    }),
    [],
  );
}
