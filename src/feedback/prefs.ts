// Device settings for the feedback effects (#50, F2). The two switches on the Settings screen
// come with #51 (F3): Vibration and Animations, both on by default and kept on this phone. Every
// effect reads them through here, so #51 only has to call setFeedbackPref() from its switches.
// Same storage style as data/visibility.ts (one localStorage key per setting, safe when storage
// is unavailable, e.g. private mode).

export type FeedbackPref = 'vibration' | 'animations';

export const FEEDBACK_PREF_KEYS: Record<FeedbackPref, string> = {
  vibration: 'dnd55.feedback.vibration',
  animations: 'dnd55.feedback.animations',
};

type Store = Pick<Storage, 'getItem'> | undefined;

const local = (): Storage | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

/** On unless this phone has stored "false" for it. */
export function getFeedbackPref(pref: FeedbackPref, storage: Store = local()): boolean {
  try {
    return storage?.getItem(FEEDBACK_PREF_KEYS[pref]) !== 'false';
  } catch {
    return true;
  }
}

export function setFeedbackPref(pref: FeedbackPref, on: boolean, storage: Pick<Storage, 'setItem'> | undefined = local()): void {
  try {
    storage?.setItem(FEEDBACK_PREF_KEYS[pref], String(on));
  } catch {
    // Storage unavailable: the switch resets on reload.
  }
}
