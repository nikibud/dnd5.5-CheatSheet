// The Firebase SDK must stay out of the first-load bundle: only api.ts and session.ts (loaded
// by loadParty() through import()) may import it as a value.
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>(['./*.ts', './*.tsx', '!./*test*'], { query: '?raw', import: 'default', eager: true });
const lazy = new Set(['./api.ts', './session.ts']);

describe('lazy Firebase', () => {
  it('no eagerly imported party file imports firebase as a value', () => {
    expect(Object.keys(sources)).toContain('./index.ts');
    for (const [file, src] of Object.entries(sources)) {
      if (lazy.has(file)) continue;
      const valueImports = src.match(/^import\s+(?!type\b)[^;]*from\s+'firebase\/[^']+'/gm) ?? [];
      expect(valueImports, file).toEqual([]);
    }
  });
  it('index.ts loads the SDK with import()', () => {
    const src = sources['./index.ts'];
    expect(src).toMatch(/import\('\.\/session'\)/);
    expect(src).not.toMatch(/^import .* from '\.\/(api|session)'/m);
  });
});
