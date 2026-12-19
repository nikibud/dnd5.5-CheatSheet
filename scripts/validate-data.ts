// Validates every data file: card files against the card schema (src/data/cardSchema.ts) and the
// rules catalogue (rules.json) against src/data/rulesSchema.ts. Ids that one file points to in
// another (replacedBy, spends, optionOf, the cards a class level or species grants) must exist.
//
//   npm run data:validate                  # checks public/data/*.json
//   node scripts/validate-data.ts a.json   # checks the given files (plus public/data for links)
//
// Exits with code 1 and lists every problem when anything is missing or invalid.

import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCardFile } from '../src/data/validateCards.ts';
import { isRulesFile, validateRulesFile } from '../src/data/validateRules.ts';
import type { Card, CardFile } from '../src/data/cardSchema.ts';
import type { RulesFile } from '../src/data/rulesSchema.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'public', 'data');

const bundled = (await readdir(dataDir)).filter((f) => f.endsWith('.json')).map((f) => join(dataDir, f));
const args = process.argv.slice(2).map((f) => resolve(f));
const files = args.length ? args : bundled;

async function readJson(file: string): Promise<{ data?: unknown; error?: string }> {
  try {
    return { data: JSON.parse(await readFile(file, 'utf8')) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

// Cross-file links may point to cards in any bundled file; a checked file stands in for the
// bundled file of the same name.
const cardsByFile = new Map<string, Card[]>();
for (const file of [...bundled.filter((b) => !files.some((f) => basename(f) === basename(b))), ...files]) {
  const { data } = await readJson(file);
  const cards = data && !isRulesFile(data) ? (data as CardFile).cards : undefined;
  if (Array.isArray(cards)) cardsByFile.set(file, cards.filter((c) => c && typeof c === 'object'));
}

let failed = false;
for (const file of files) {
  const { data, error } = await readJson(file);
  if (error) {
    console.error(`✗ ${basename(file)}: cannot read JSON (${error})`);
    failed = true;
    continue;
  }
  const otherCards = [...cardsByFile].filter(([f]) => f !== file).flatMap(([, cards]) => cards);

  if (isRulesFile(data)) {
    const errors = validateRulesFile(data, otherCards);
    if (errors.length) {
      failed = true;
      console.error(`✗ ${basename(file)}: ${errors.length} problem(s)`);
      for (const e of errors) console.error(`    ${e}`);
      continue;
    }
    const r = data as RulesFile;
    console.log(
      `✓ ${basename(file)}: ${r.classes.length} classes, ${r.subclasses.length} subclasses, ` +
        `${r.species.length} species, ${r.backgrounds.length} backgrounds valid`,
    );
    continue;
  }

  const knownIds = new Set(otherCards.map((c) => c.id));
  const errors = validateCardFile(data, knownIds);
  if (errors.length) {
    failed = true;
    console.error(`✗ ${basename(file)}: ${errors.length} problem(s)`);
    for (const e of errors) console.error(`    ${e}`);
    continue;
  }
  const cards = (data as CardFile).cards;
  const bySource = new Map<string, number>();
  for (const c of cards) bySource.set(c.source, (bySource.get(c.source) ?? 0) + 1);
  const breakdown = [...bySource].map(([s, n]) => `${n} ${s}`).join(', ');
  console.log(`✓ ${basename(file)}: ${cards.length} cards valid (${breakdown})`);
}

if (failed) process.exitCode = 1;
