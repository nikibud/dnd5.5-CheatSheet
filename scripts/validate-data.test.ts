// @vitest-environment node
// Runs the real validation CLI (scripts/validate-data.ts) the way `npm run data:validate` does.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./validate-data.ts', import.meta.url));
const spellsPath = fileURLToPath(new URL('../public/data/spells.json', import.meta.url));

function run(...files: string[]) {
  try {
    const stdout = execFileSync(process.execPath, [script, ...files], { encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, out: stdout };
  } catch (e) {
    const err = e as { status: number; stdout: string; stderr: string };
    return { code: err.status, out: err.stdout + err.stderr };
  }
}

describe('npm run data:validate', () => {
  it('passes on the committed data', () => {
    const { code, out } = run();
    expect(code).toBe(0);
    expect(out).toContain('✓ spells.json: 341 cards valid (339 SRD 5.2, 2 SRD 5.1 (2014))');
  });

  it('fails with a clear message when a required field is missing', () => {
    const data = JSON.parse(readFileSync(spellsPath, 'utf8'));
    delete data.cards[0].summary;
    delete data.cards[1].type;
    const dir = mkdtempSync(join(tmpdir(), 'cards-'));
    const broken = join(dir, 'broken.json');
    writeFileSync(broken, JSON.stringify(data));
    const { code, out } = run(broken);
    expect(code).toBe(1);
    expect(out).toContain('✗ broken.json: 2 problem(s)');
    expect(out).toContain(`${data.cards[0].id}: missing required field "summary"`);
    expect(out).toContain(`${data.cards[1].id}: missing or invalid "type"`);
  });

  it('fails on unreadable JSON', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cards-'));
    const bad = join(dir, 'bad.json');
    writeFileSync(bad, '{ nope');
    const { code, out } = run(bad);
    expect(code).toBe(1);
    expect(out).toContain('bad.json: cannot read JSON');
  });
});
