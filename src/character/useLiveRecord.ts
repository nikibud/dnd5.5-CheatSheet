// The one live copy of the open character on the character page. Use counters (#9), custom
// cards (#12) and the inventory (#11) all change it through `update`, so the page, the tab
// counts and Export always show every change at once. Each feature saves only its own field
// (updateResources / updateCustomCards / updateInventory in store.ts, each a read-modify-write
// in one transaction), so saves never undo each other.
import { useCallback, useState } from 'preact/hooks';
import type { CharacterRecord } from './schema.ts';

export type RecordChange = (record: CharacterRecord) => CharacterRecord;

export interface LiveRecord {
  record: CharacterRecord;
  /** Change the record on screen; functional, so quick changes from different places all stay. */
  update: (change: RecordChange) => void;
}

export function useLiveRecord(initial: CharacterRecord): LiveRecord {
  const [record, setRecord] = useState(initial);
  const update = useCallback((change: RecordChange) => setRecord((r) => change(r)), []);
  return { record, update };
}
