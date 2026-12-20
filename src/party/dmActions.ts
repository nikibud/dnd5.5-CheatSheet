// #36 (F7) The DM's changes to a character at the party table, as pure functions (no Preact, no
// Firebase). Each one takes the card's numbers and returns the new numbers; DmControls.tsx writes
// the difference with tableWrite.ts (only the changed units, so a player's change to another
// field at the same moment is never undone). HP changes reuse hpActions.ts (#30's rules).
//
// Spell slots: the maximum comes from the class table (same as the details' "N of M left").
// Uses: online there is only the spent count (record.resources keeps the maximum on the phone,
// firestore.rules allow no other member field). The DM side works the maximum out the same way
// the character page does, for what the rules data can tell from class, subclass and level
// alone: the class and subclass features with `uses` (Wild Shape, Rage, Focus Points, Channel
// Divinity, Action Surge…). Other spent pools (a species trait, a feat, Bardic Inspiration whose
// size is a Charisma modifier the app doesn't know) show "N used" and go from 0 up, with no cap.
import { setCondition, setExhaustion, type ConditionId } from '../character/hp.ts';
import type { RulesData } from '../character/rules.ts';
import { featuresUpTo, usesMax } from '../data/rules.ts';
import type { ClassId } from '../data/cardSchema.ts';
import { CLASS_LABELS } from '../components/classLabels.ts';
import { MAX_RESOURCE_SPENT, MAX_SLOTS_SPENT, cleanNumbers, type MemberDoc, type MemberNumbers } from './model.ts';
import { memberHealth, prettyId, slotRows, type Seat, type SlotRow } from './tableModel.ts';
import { numbersWithHealth } from './hpActions.ts';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.trunc(n)));

/** Add or remove a condition (the list stays in the rules' order). */
export function withCondition(numbers: MemberNumbers, id: ConditionId, on: boolean): MemberNumbers {
  return numbersWithHealth(numbers, setCondition(memberHealth(numbers), id, on));
}

/** Exhaustion level 0–6. */
export function withExhaustion(numbers: MemberNumbers, level: number): MemberNumbers {
  return numbersWithHealth(numbers, setExhaustion(memberHealth(numbers), level));
}

/** Spent slots of one level (key "1".."9" or "pact"): 0 up to the class table's count (or the rules' cap). */
export function withSlotSpent(numbers: MemberNumbers, key: string, spent: number, total: number | null): MemberNumbers {
  const n = clamp(spent, 0, Math.min(total ?? MAX_SLOTS_SPENT, MAX_SLOTS_SPENT));
  const slotsSpent: Record<string, number> = { ...numbers.slotsSpent };
  if (n > 0) slotsSpent[key] = n;
  else delete slotsSpent[key];
  return cleanNumbers({ ...numbers, slotsSpent });
}

/** Spent uses of one pool (a card id): 0 up to its maximum, or with no cap when the maximum isn't known. */
export function withUseSpent(numbers: MemberNumbers, id: string, spent: number, max: number | null): MemberNumbers {
  const n = clamp(spent, 0, Math.min(max ?? MAX_RESOURCE_SPENT, MAX_RESOURCE_SPENT));
  const resourcesSpent = { ...numbers.resourcesSpent };
  if (n > 0) resourcesSpent[id] = n;
  else delete resourcesSpent[id];
  return cleanNumbers({ ...numbers, resourcesSpent });
}

/** The slot rows the DM can change: only the ones with a known count, plus spent ones of an unknown level. */
export const dmSlotRows = (m: MemberDoc, data: RulesData | null): SlotRow[] => slotRows(m, data).filter((s) => s.total === null || s.total > 0);

export interface DmUseRow {
  id: string;
  name: string;
  used: number;
  /** From the class table at this level; null when the rules data can't tell (see top of file). */
  max: number | null;
  /** What one use is called, plural ("Focus Points", "uses"). */
  unit: string;
}

/**
 * Every pool the DM can change: the class's and subclass's features with uses at this level
 * (in the order gained), then any other pool with spent uses (by name).
 */
export function dmUseRows(m: MemberDoc, data: RulesData | null): DmUseRow[] {
  const rows: DmUseRow[] = [];
  const spent = m.resourcesSpent;
  if (data && m.classId in CLASS_LABELS) {
    let ids: string[];
    try {
      ids = featuresUpTo(data.rules, m.classId as ClassId, m.level, m.subclassId ?? undefined);
    } catch {
      // Unknown subclass (e.g. newer data on the player's phone): the class's own features only.
      try {
        ids = featuresUpTo(data.rules, m.classId as ClassId, m.level);
      } catch {
        ids = [];
      }
    }
    for (const id of ids) {
      const card = data.cards.get(id);
      if (!card?.uses || card.category === 'spell') continue;
      const max = usesMax(card.uses, { level: m.level }) ?? null;
      if (max !== null && max < 1) continue;
      rows.push({ id, name: card.name, used: spent[id] ?? 0, max, unit: card.uses.label ?? 'uses' });
    }
  }
  const extra = Object.entries(spent)
    .filter(([id, used]) => used > 0 && !rows.some((r) => r.id === id))
    .map(([id, used]) => ({ id, name: data?.cards.get(id)?.name ?? prettyId(id), used, max: null, unit: data?.cards.get(id)?.uses?.label ?? 'uses' }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [...rows, ...extra];
}

/**
 * Removing a character: also take its owner's device off the party (memberUids) when that
 * device has no other character at the table, so the removed phone loses read access too.
 * A DM's own device stays a DM either way (dmUids is separate).
 */
export function removeDeviceFor(seats: Seat[], characterId: string): string | undefined {
  const owner = seats.find((s) => s.id === characterId)?.member.ownerUid;
  if (!owner) return undefined;
  return seats.some((s) => s.id !== characterId && s.member.ownerUid === owner) ? undefined : owner;
}
