// Builds public/data/spells.json from the pinned SRD datasets and data/summaries/spells.json.
//
//   npm run data:spells            # download (cached in .cache/srd/), convert, validate, write
//   npm run data:spells -- --check # same, but fail if the committed file is out of date
//
// Needs network access to raw.githubusercontent.com the first time (afterwards the cache is used).
// The output file is committed, so normal builds and CI never download anything.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSpellCards, staleSpellConfig } from './lib/spells.ts';
import type { Bits2014Spell, Bits2024Spell, Open5eSpell } from './lib/spells.ts';
import { addExtraSpellLists, addExtraSpells, loadExtraFiles, validateExtraFile } from './lib/extra-content.ts';
import { validateCardFile } from '../src/data/validateCards.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Pinned commits so the output is reproducible. Bump deliberately and review the diff.
export const SOURCES = {
  bits2024: {
    url: 'https://raw.githubusercontent.com/5e-bits/5e-srd-api/d9cfb27c35eb49fb0f85e3cd030e892b4b447ea1/packages/5e-database/src/2024/en/5e-SRD-Spells.json',
    file: '5e-bits-2024-spells.json',
  },
  bits2014: {
    url: 'https://raw.githubusercontent.com/5e-bits/5e-srd-api/d9cfb27c35eb49fb0f85e3cd030e892b4b447ea1/packages/5e-database/src/2014/en/5e-SRD-Spells.json',
    file: '5e-bits-2014-spells.json',
  },
  open5e2024: {
    url: 'https://raw.githubusercontent.com/open5e/open5e-api/3aebcd089acbcd4811c6f5a3cbc483a8d151c8b7/data/v2/wizards-of-the-coast/srd-2024/Spell.json',
    file: 'open5e-srd-2024-spells.json',
  },
} as const;

async function load<T>(source: { url: string; file: string }): Promise<T> {
  const cacheDir = join(root, '.cache', 'srd');
  const path = join(cacheDir, source.file);
  if (!existsSync(path)) {
    console.log(`Downloading ${source.url}`);
    const res = await fetch(source.url);
    if (!res.ok) throw new Error(`${source.url}: HTTP ${res.status}`);
    await mkdir(cacheDir, { recursive: true });
    await writeFile(path, await res.text());
  }
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

const check = process.argv.includes('--check');
const outPath = join(root, 'public', 'data', 'spells.json');

const [bits2024, bits2014, open5e2024] = await Promise.all([
  load<Bits2024Spell[]>(SOURCES.bits2024),
  load<Bits2014Spell[]>(SOURCES.bits2014),
  load<Open5eSpell[]>(SOURCES.open5e2024),
]);
const summaries = JSON.parse(
  await readFile(join(root, 'data', 'summaries', 'spells.json'), 'utf8'),
) as Record<string, string>;

const extra = loadExtraFiles(root);
const extraNames = extra.flatMap((f) => f.spells ?? []).map((c) => c.name);
const result = buildSpellCards({ bits2024, open5e2024, bits2014, summaries, extraNames });
// Non-SRD spells we summarised ourselves (data/extra/, e.g. Fount of Moonlight, the PHB 2024
// Branding Smite that replaces the 2014 card).
addExtraSpells(result.file.cards, extra);
// #69: the Psion (playtest) spell list adds "psion" to the classes of the spells on it.
const listErrors = addExtraSpellLists(result.file.cards, extra);
const problems = [
  ...result.errors,
  ...listErrors,
  ...staleSpellConfig(result.file.cards),
  ...extra.flatMap((f) => validateExtraFile(f)),
  ...validateCardFile(result.file),
];
for (const id of result.unusedSummaries) problems.push(`summary "${id}" has no matching card`);

console.log(
  `Spells: ${result.count2024} from SRD 5.2, ${result.count2014} from SRD 5.1 (2014), ` +
    `${result.file.cards.length} cards.`,
);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

const json = `${JSON.stringify(result.file, null, 1)}\n`;
if (check) {
  const current = existsSync(outPath) ? await readFile(outPath, 'utf8') : '';
  if (current !== json) {
    console.error('public/data/spells.json is out of date: run npm run data:spells');
    process.exit(1);
  }
  console.log('public/data/spells.json is up to date.');
} else {
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, json);
  console.log(`Wrote ${outPath} (${(json.length / 1024).toFixed(0)} KiB).`);
}
