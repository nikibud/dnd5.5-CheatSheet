import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, formatCode, isDmCode, isJoinCode, newDmCode, newJoinCode, normalizeCode, randomCode } from './codes';

describe('codes', () => {
  it('the alphabet has 32 symbols and no look-alikes', () => {
    expect(CODE_ALPHABET).toHaveLength(32);
    expect(new Set(CODE_ALPHABET).size).toBe(32);
    for (const c of 'IO01') expect(CODE_ALPHABET).not.toContain(c);
  });
  it('makes valid join (6) and DM (10) codes', () => {
    for (let i = 0; i < 200; i++) {
      expect(isJoinCode(newJoinCode())).toBe(true);
      expect(isDmCode(newDmCode())).toBe(true);
    }
  });
  it('maps every byte value into the alphabet evenly', () => {
    const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => i);
    expect(randomCode(64, bytes)).toBe(CODE_ALPHABET + CODE_ALPHABET);
  });
  it('normalizes what people type', () => {
    expect(normalizeCode(' abc-def ')).toBe('ABCDEF');
    expect(normalizeCode('abcde fghjk')).toBe('ABCDEFGHJK');
    expect(isJoinCode(normalizeCode('ab cd ef'))).toBe(true);
  });
  it('rejects wrong codes', () => {
    expect(isJoinCode('ABCDE')).toBe(false);
    expect(isJoinCode('ABCDE0')).toBe(false);
    expect(isJoinCode('ABCDEI')).toBe(false);
    expect(isDmCode('ABCDEF')).toBe(false);
  });
  it('formats DM codes in two halves', () => {
    expect(formatCode('ABCDEFGHJK')).toBe('ABCDE-FGHJK');
    expect(formatCode('ABCDEF')).toBe('ABCDEF');
    expect(normalizeCode(formatCode('ABCDEFGHJK'))).toBe('ABCDEFGHJK');
  });
});
