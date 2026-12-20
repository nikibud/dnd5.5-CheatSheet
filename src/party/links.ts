// Hash links for party screens (#32). No Firebase here: cheap to import from anywhere.
//   #/parties          the DM's Parties list, Create party, "I'm the DM"
//   #/party/<partyId>  one party (its table: #35 builds the real table on this route)

/** Link to one party's screen (the table). Players (#33) and DMs use the same link. */
export const partyHref = (partyId: string) => `#/party/${encodeURIComponent(partyId)}`;

export const PARTIES_HREF = '#/parties';

/** The partyId in "#/party/<id>", or null. */
export function partyIdFromHash(hash: string): string | null {
  const m = /^#\/?party\/([^/?#]+)/.exec(hash);
  if (!m) return null;
  try {
    const id = decodeURIComponent(m[1]);
    // Firestore document ids can't contain "/" and must not be "." or "..".
    return id && id !== '.' && id !== '..' && !id.includes('/') ? id : null;
  } catch {
    return null;
  }
}

/**
 * A one-time note for the next screen (kept in memory only, so a reload doesn't repeat it):
 * the new party's codes right after Create party, or "Deleted …" after a delete.
 */
export type Flash =
  | { kind: 'created'; partyId: string; dmCode: string }
  | { kind: 'claimed'; partyId: string }
  | { kind: 'deleted'; name: string };

let flash: Flash | null = null;

export function setFlash(f: Flash): void {
  flash = f;
}

/** Returns the note once and forgets it. */
export function takeFlash(): Flash | null {
  const f = flash;
  flash = null;
  return f;
}
