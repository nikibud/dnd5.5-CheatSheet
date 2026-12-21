// Validates every data file: card files against the card schema (src/data/cardSchema.ts) and the
// rules catalogue (rules.json) against src/data/rulesSchema.ts. Ids that one file points to in
// another (replacedBy, spends, optionOf, the cards a class level or species grants) must exist.
// No 2014 card may have a 2024 version, and REPLACED_CARD_IDS must point to real cards (#60).
//
//   npm run data:validate                  # checks public/data/*.json and data/tactics/*.json
//   node scripts/validate-data.ts a.json   # checks the given files (plus public/data for links)
//
// Combat tips files (data/tactics/<classId>.json, #49) are checked with src/tactics/validateTactics.ts:
// every card a tip names must exist and be one the class can have at the tip's level.
//
// Beast stat blocks (public/data/beasts.json, #71) are checked with src/data/validateBeasts.ts.
//
// Exits with code 1 and lists every problem when anything is missing or invalid.

import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCardFile, validateEditions } from '../src/data/validateCards.ts';
import { isRulesFile, validateRulesFile } from '../src/data/validateRules.ts';
import type { Card, CardFile } from '../src/data/cardSchema.ts';
import type { RulesFile } from '../src/data/rulesSchema.ts';
import { validateTacticsFile } from '../src/tactics/validateTactics.ts';
import { isBeastFile, validateBeastFile } from '../src/data/validateBeasts.ts';
import type { BeastFile } from '../src/data/beastSchema.ts';
import type { TacticsFile } from '../src/tactics/tacticsSchema.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'public', 'data');

const bundled = (await readdir(dataDir)).filter((f) => f.endsWith('.json')).map((f) => join(dataDir, f));
const args = process.argv.slice(2).map((f) => resolve(f));
const tacticsDir = join(root, 'data', 'tactics');
const tacticsBundled = (await readdir(tacticsDir).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).map((f) => join(tacticsDir, f));
const files = args.length ? args : [...bundled, ...tacticsBundled];
const isTacticsFile = (d: unknown) => !!d && typeof d === 'object' && Array.isArray((d as TacticsFile).tips);
const tacticsIds = new Set<string>();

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

  if (isTacticsFile(data)) {
    const rulesFile = files.find((f) => basename(f) === 'rules.json') ?? join(dataDir, 'rules.json');
    const rules = (await readJson(rulesFile)).data as RulesFile;
    const cards = new Map(otherCards.map((c) => [c.id, c]));
    const errors = validateTacticsFile(data, { rules, cards }, tacticsIds);
    if (errors.length) {
      failed = true;
      console.error(`✗ ${basename(file)}: ${errors.length} problem(s)`);
      for (const e of errors) console.error(`    ${e}`);
      continue;
    }
    const t = data as TacticsFile;
    const subs = new Set(t.tips.map((x) => x.subclass).filter(Boolean));
    console.log(`✓ ${basename(file)}: ${t.tips.length} ${t.classId} tips valid (${t.tips.filter((x) => !x.subclass).length} class, ${t.tips.length - t.tips.filter((x) => !x.subclass).length} for ${[...subs].join(', ') || 'no subclass'})`);
    continue;
  }

  if (isBeastFile(data)) {
    const errors = validateBeastFile(data);
    if (errors.length) {
      failed = true;
      console.error(`✗ ${basename(file)}: ${errors.length} problem(s)`);
      for (const e of errors) console.error(`    ${e}`);
      continue;
    }
    const beasts = (data as BeastFile).beasts;
    const srd = beasts.filter((b) => b.source === 'SRD 5.2').length;
    console.log(`✓ ${basename(file)}: ${beasts.length} beasts valid (${srd} SRD 5.2, ${beasts.length - srd} our own summaries)`);
    continue;
  }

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

// #60: 2014 cards only where the 2024 rules lack them, and the old-id → new-id list matches.
const editionErrors = validateEditions([...cardsByFile.values()].flat());
if (editionErrors.length) {
  failed = true;
  console.error(`✗ 2014 vs 2024: ${editionErrors.length} problem(s)`);
  for (const e of editionErrors) console.error(`    ${e}`);
} else console.log('✓ 2014 vs 2024: no 2014 card has a 2024 version; replaced ids all point to cards');

if (failed) process.exitCode = 1;
