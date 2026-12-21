// Builds public/data/beasts.json (#71): every Beast stat block in SRD 5.2 plus the hand-written
// beasts in data/extra/beasts.json (Boris's Wild Shape list has two that the SRD lacks).
//
//   npm run data:beasts            # download (cached in .cache/srd/), convert, validate, write
//   npm run data:beasts -- --check # same, but fail if the committed file is out of date
//
// Needs network access to raw.githubusercontent.com the first time (afterwards the cache is used).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBeastFile, type BitsMonster } from './lib/beasts.ts';
import { loadExtraFiles } from './lib/extra-content.ts';
import { validateBeastFile } from '../src/data/validateBeasts.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Same pinned commit as build-spells.ts / build-rules.ts.
const SOURCE = {
  url: 'https://raw.githubusercontent.com/5e-bits/5e-srd-api/d9cfb27c35eb49fb0f85e3cd030e892b4b447ea1/packages/5e-database/src/2024/en/5e-SRD-Monsters.json',
  file: '5e-bits-2024-monsters.json',
};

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
const outPath = join(root, 'public', 'data', 'beasts.json');

const monsters = await load<BitsMonster[]>(SOURCE);
const extras = loadExtraFiles(root).flatMap((f) => f.beasts ?? []);
const result = buildBeastFile(monsters, extras);
const problems = [...result.errors, ...validateBeastFile(result.file)];

const srd = result.file.beasts.filter((b) => b.source === 'SRD 5.2').length;
console.log(`Beasts: ${srd} from SRD 5.2, ${result.file.beasts.length - srd} hand-written extras.`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

const json = `${JSON.stringify(result.file, null, 1)}\n`;
if (check) {
  const current = existsSync(outPath) ? await readFile(outPath, 'utf8') : '';
  if (current !== json) {
    console.error('public/data/beasts.json is out of date: run npm run data:beasts');
    process.exit(1);
  }
  console.log('public/data/beasts.json is up to date.');
} else {
  await writeFile(outPath, json);
  console.log(`Wrote ${outPath} (${(json.length / 1024).toFixed(0)} KiB).`);
}
