// Which 2014 content is hidden unless the player turns on "show 2014".
// User decisions (issues #2 and #3): 2014 cards that a 2024 card replaced (`replacedBy`),
// cards tagged `hidden-by-default`, and species with `hiddenByDefault` stay out of the
// Library and pickers until the "show 2014" switch is on. Other 2014 cards (e.g. Branding
// Smite) are always shown with their 2014 tag.
import type { Card } from './cardSchema.ts';
import type { SpeciesInfo } from './rulesSchema.ts';

export const SHOW_2014_KEY = 'dnd55.show2014';

export function isHiddenByDefault(item: Card | SpeciesInfo): boolean {
  if ('hiddenByDefault' in item && item.hiddenByDefault === true) return true;
  if (item.replacedBy) return true;
  return item.tags.includes('hidden-by-default');
}

export function isVisible(item: Card | SpeciesInfo, show2014: boolean): boolean {
  return show2014 || !isHiddenByDefault(item);
}

export function getShow2014(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): boolean {
  try {
    return storage?.getItem(SHOW_2014_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setShow2014(value: boolean, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(SHOW_2014_KEY, String(value));
  } catch {
    // Storage can be unavailable (private mode); the switch then resets on reload.
  }
}
