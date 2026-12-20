// Join codes and DM codes (F3). 32 symbols with no look-alikes (no I, O, 0 or 1), so a code
// read aloud or off a screen is easy to type. Must match isJoinCode/isDmCode in firestore.rules.

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const JOIN_CODE_LENGTH = 6;
/** Longer than the join code: it makes a device a DM, so it must not be guessable. */
export const DM_CODE_LENGTH = 10;

type RandomBytes = (n: number) => Uint8Array;
const cryptoBytes: RandomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

/** A random code. 256 is a multiple of 32, so `byte % 32` is unbiased. */
export function randomCode(length: number, bytes: RandomBytes = cryptoBytes): string {
  return Array.from(bytes(length), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

export const newJoinCode = (bytes?: RandomBytes) => randomCode(JOIN_CODE_LENGTH, bytes);
export const newDmCode = (bytes?: RandomBytes) => randomCode(DM_CODE_LENGTH, bytes);

/** What a person typed → code form: upper case, no spaces or dashes. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[\s\-_.]/g, '');
}

const codePattern = (length: number) => new RegExp(`^[${CODE_ALPHABET}]{${length}}$`);
const JOIN_RE = codePattern(JOIN_CODE_LENGTH);
const DM_RE = codePattern(DM_CODE_LENGTH);

export const isJoinCode = (code: string) => JOIN_RE.test(code);
export const isDmCode = (code: string) => DM_RE.test(code);

/** "ABCDEFGHJK" → "ABCDE-FGHJK", easier to read out; normalizeCode() undoes it. */
export function formatCode(code: string): string {
  return code.length > 6 ? `${code.slice(0, 5)}-${code.slice(5)}` : code;
}
