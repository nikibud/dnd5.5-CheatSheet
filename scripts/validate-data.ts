// Validates every card data file against the card schema (src/data/cardSchema.ts).
//
//   npm run data:validate                  # checks public/data/*.json
//   node scripts/validate-data.ts a.json   # checks the given files
//
// Exits with code 1 and lists every problem when anything is missing or invalid.

import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCardFile } from '../src/data/validateCards.ts';
import type { CardFile } from '../src/data/cardSchema.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'public', 'data');

const args = process.argv.slice(2);
const files = args.length
  ? args
  : (await readdir(dataDir)).filter((f) => f.endsWith('.json')).map((f) => join(dataDir, f));

let failed = false;
for (const file of files) {
  let data: unknown;
  try {
    data = JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    console.error(`✗ ${basename(file)}: cannot read JSON (${(e as Error).message})`);
    failed = true;
    continue;
  }
  const errors = validateCardFile(data);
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

if (failed) process.exit(1);
