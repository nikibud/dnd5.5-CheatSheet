// Inventory (#11): pure helpers for the character's item list. The list is saved on the
// character record (`inventory`, docs/character-schema.md) by updateInventory() in store.ts.
// Every helper returns a new array, so the page can keep the list in state and save it as is.
import type { InventoryItem } from './schema.ts';

export const MAX_ITEM_NAME = 80;
export const MAX_ITEM_NOTES = 2000;
/** Plenty for arrows, coins or rations; keeps a stuck finger from making silly numbers. */
export const MAX_QUANTITY = 9999;

/** What the add/edit form holds. Quantity is the text typed in the box. */
export interface ItemDraft {
  name: string;
  quantity: string;
  notes: string;
  equipped: boolean;
}

export const EMPTY_DRAFT: ItemDraft = { name: '', quantity: '1', notes: '', equipped: false };

export function draftOf(item: InventoryItem): ItemDraft {
  return { name: item.name, quantity: String(item.quantity), notes: item.notes, equipped: item.equipped };
}

/** Trimmed, single spaces. */
export function cleanItemName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ');
}

/** A whole number from 0 to MAX_QUANTITY, or undefined when the text isn't one. */
export function parseQuantity(text: string): number | undefined {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return undefined;
  const n = Number(t);
  return n <= MAX_QUANTITY ? n : undefined;
}

export interface DraftProblems {
  name?: string;
  quantity?: string;
  notes?: string;
}

/** Problems with the form, by field; an empty object when it can be saved. */
export function draftProblems(d: ItemDraft): DraftProblems {
  const p: DraftProblems = {};
  const name = cleanItemName(d.name);
  if (!name) p.name = 'Type a name for the item.';
  else if (name.length > MAX_ITEM_NAME) p.name = `Keep the name to ${MAX_ITEM_NAME} letters or fewer.`;
  if (parseQuantity(d.quantity) === undefined) p.quantity = `Use a whole number from 0 to ${MAX_QUANTITY}.`;
  if (d.notes.length > MAX_ITEM_NOTES) p.notes = `Keep the notes to ${MAX_ITEM_NOTES} letters or fewer.`;
  return p;
}

/** The item a valid draft describes (call draftProblems first). */
export function itemFromDraft(d: ItemDraft, id: string): InventoryItem {
  return {
    id,
    name: cleanItemName(d.name),
    quantity: parseQuantity(d.quantity) ?? 0,
    notes: d.notes.replace(/\s+$/, ''),
    equipped: d.equipped,
  };
}

/** New items go at the end, in the order the player adds them. */
export function addItem(items: InventoryItem[], item: InventoryItem): InventoryItem[] {
  return [...items, item];
}

export function replaceItem(items: InventoryItem[], item: InventoryItem): InventoryItem[] {
  return items.map((it) => (it.id === item.id ? item : it));
}

export function removeItem(items: InventoryItem[], id: string): InventoryItem[] {
  return items.filter((it) => it.id !== id);
}

/** +1 / −1, kept between 0 and MAX_QUANTITY. An item at 0 stays on the list (shown greyed). */
export function changeQuantity(items: InventoryItem[], id: string, delta: number): InventoryItem[] {
  return items.map((it) =>
    it.id === id ? { ...it, quantity: Math.min(MAX_QUANTITY, Math.max(0, Math.floor(it.quantity) + delta)) } : it,
  );
}

export function toggleEquipped(items: InventoryItem[], id: string): InventoryItem[] {
  return items.map((it) => (it.id === id ? { ...it, equipped: !it.equipped } : it));
}

/** "3 items · 1 equipped". */
export function inventorySummary(items: InventoryItem[]): string {
  const n = items.length;
  const eq = items.filter((it) => it.equipped).length;
  return `${n} ${n === 1 ? 'item' : 'items'}${eq ? ` · ${eq} equipped` : ''}`;
}
