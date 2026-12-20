// Friendly messages for things that go wrong on the party screens (#32). No Firebase import.
import { connectionProblem } from './PartyConnection';

/** What the person was doing: decides the wording. */
export type PartyAction = 'connect' | 'create' | 'claim' | 'rename' | 'delete' | 'open' | 'join' | 'leave' | 'remove';

const NEEDS_SIGNAL: Record<PartyAction, string> = {
  connect: 'Party play needs a connection the first time.',
  create: 'Creating a party needs a connection.',
  claim: 'Becoming the DM of a party needs a connection.',
  rename: 'Renaming needs a connection.',
  delete: 'Deleting a party needs a connection.',
  open: 'Opening this party needs a connection the first time.',
  join: 'Joining a party needs a connection.',
  leave: 'Leaving a party needs a connection.',
  remove: 'Removing a player needs a connection.',
};

/** Thrown by withTimeout() when the server doesn't answer in time. */
export class SlowConnectionError extends Error {
  readonly code = 'deadline-exceeded';
  constructor() {
    super('The server did not answer in time.');
  }
}

/** Rejects with SlowConnectionError after `ms`. The operation itself is not cancelled. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SlowConnectionError()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** "You're offline…" for an action that needs the server. */
export function offlineMessage(action: PartyAction): string {
  return `You're offline. ${NEEDS_SIGNAL[action]} Try again when you have signal.`;
}

/** A plain-English message for a failed party action (never a raw Firebase error). */
export function partyErrorMessage(e: unknown, action: PartyAction): string {
  const code = String((e as { code?: unknown })?.code ?? '');
  // #33: PartyFullError / CharacterTakenError (api.ts) already say it in plain English.
  if ((code === 'party-full' || code === 'character-taken') && e instanceof Error) return e.message;
  if (code === 'deadline-exceeded') {
    if (action === 'create') return 'The connection is too slow. If the party gets through, it shows up in your list. Otherwise try again.';
    return 'The connection is too slow. Check the signal and try again.';
  }
  if (isOffline() || code === 'unavailable' || code === 'auth/network-request-failed') return offlineMessage(action);
  if (code === 'permission-denied') {
    if (action === 'claim') return 'This phone could not be added as a DM. A party can have at most 10 DM devices.';
    if (action === 'open') return "You're not in this party. Players join from their character page with the join code; a DM types the DM code under Parties › I'm the DM.";
    if (action === 'rename' || action === 'delete' || action === 'remove') return 'Only a DM of this party can do that.';
  }
  if (e instanceof Error && !code && e.message && action === 'create') return e.message;
  return connectionProblem(e);
}
