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
    expect(out).toContain('✓ spells.json: 410 cards valid (18 UA 2025, 339 SRD 5.2, 53 PHB 2024)');
    expect(out).toContain('✓ class-features.json: 481 cards valid (276 SRD 5.2, 12 SRD 5.1 (2014), 162 PHB 2024, 31 UA 2025)');
    expect(out).toContain('✓ feats.json: 75 cards valid (17 SRD 5.2, 58 PHB 2024)');
    expect(out).toContain('✓ 2014 vs 2024: no 2014 card has a 2024 version');
    expect(out).toContain('✓ beasts.json: 91 beasts valid (89 SRD 5.2, 2 our own summaries)');
    expect(out).toContain('✓ rules.json: 13 classes, 40 subclasses, 13 species, 16 backgrounds valid');
  });

  it('fails when a rules file points to a card that does not exist', () => {
    const rulesPath = fileURLToPath(new URL('../public/data/rules.json', import.meta.url));
    const data = JSON.parse(readFileSync(rulesPath, 'utf8'));
    data.classes[3].levels[1].features.push('feature-druid-nope');
    const dir = mkdtempSync(join(tmpdir(), 'cards-'));
    const broken = join(dir, 'rules.json');
    writeFileSync(broken, JSON.stringify(data));
    const { code, out } = run(broken);
    expect(code).toBe(1);
    expect(out).toContain('✗ rules.json: 1 problem(s)');
    expect(out).toContain('class druid level 2: unknown card "feature-druid-nope"');
  });

  it('#60: fails when a 2014 card has a 2024 version, or a replaced id is still a card', () => {
    const featsPath = fileURLToPath(new URL('../public/data/feats.json', import.meta.url));
    const data = JSON.parse(readFileSync(featsPath, 'utf8'));
    const dueling = data.cards.find((c: { id: string }) => c.id === 'feat-dueling');
    data.cards.push({ ...dueling, id: 'feat-dueling-2014', source: 'SRD 5.1 (2014)', tags: ['2014', 'fighting-style'] });
    const dir = mkdtempSync(join(tmpdir(), 'cards-'));
    const broken = join(dir, 'feats.json');
    writeFileSync(broken, JSON.stringify(data));
    const { code, out } = run(broken);
    expect(code).toBe(1);
    expect(out).toContain('feat-dueling-2014: 2014 card has a 2024 version (feat-dueling)');
    expect(out).toContain('REPLACED_CARD_IDS: feat-dueling-2014 is still a card');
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

  it('#49: checks the combat tips files and fails on a tip naming a card that does not exist', () => {
    expect(run().out).toMatch(/✓ druid\.json: \d+ druid tips valid/);
    const tipsPath = fileURLToPath(new URL('../data/tactics/druid.json', import.meta.url));
    const data = JSON.parse(readFileSync(tipsPath, 'utf8'));
    data.tips[0].text = 'Open with {spell-nope}.';
    const dir = mkdtempSync(join(tmpdir(), 'tips-'));
    const broken = join(dir, 'druid.json');
    writeFileSync(broken, JSON.stringify(data));
    const { code, out } = run(broken);
    expect(code).toBe(1);
    expect(out).toContain('✗ druid.json: 1 problem(s)');
    expect(out).toContain(`${data.tips[0].id}: unknown card "spell-nope"`);
  });
});
