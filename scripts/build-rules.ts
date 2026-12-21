// Builds the class/subclass/species/background/feat cards and the rules catalogue:
//   public/data/class-features.json, species.json, backgrounds.json, feats.json (cards)
//   public/data/rules.json (classes with level tables, subclasses, species, backgrounds, weapons)
//   public/data/weapon-mastery.json (the eight weapon mastery property cards, #70)
//
//   npm run data:rules            # download (cached in .cache/srd/), convert, validate, write
//   npm run data:rules -- --check # same, but fail if a committed file is out of date
//   npm run data:rules -- --todo  # list cards that still need a summary, with their text
//
// Hand-written inputs: data/summaries/{class-features,species,backgrounds,feats,weapon-mastery}.json,
// data/extra/*.json (non-SRD subclasses, species and feats, our own summaries) and
// data/card-meta.json (type, uses, spends…). Configuration: scripts/lib/rules-config.ts.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRules } from './lib/rules.ts';
import type { CardMeta, OutputName } from './lib/rules.ts';
import type { RulesSources } from './lib/rules-sources.ts';
import { addExtraBackgrounds, addExtraClasses, addExtraSpecies, addExtraSubclasses, extraFeatureCards, loadExtraFiles, validateExtraFile } from './lib/extra-content.ts';
import { buildWeapons } from './lib/weapons.ts';
import type { WeaponSources } from './lib/weapons.ts';
import type { Card } from '../src/data/cardSchema.ts';
import { validateCardFile } from '../src/data/validateCards.ts';
import { validateRulesFile } from '../src/data/validateRules.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Pinned commits so the output is reproducible (same commits as build-spells.ts).
const BITS = 'https://raw.githubusercontent.com/5e-bits/5e-srd-api/d9cfb27c35eb49fb0f85e3cd030e892b4b447ea1/packages/5e-database/src';
const O5E = 'https://raw.githubusercontent.com/open5e/open5e-api/3aebcd089acbcd4811c6f5a3cbc483a8d151c8b7/data/v2/wizards-of-the-coast';

async function load<T>(url: string): Promise<T> {
  const cacheDir = join(root, '.cache', 'srd');
  const file = url.replace(/^.*\/(5e-database\/src|wizards-of-the-coast)\//, '').replace(/\//g, '_');
  const path = join(cacheDir, `rules_${file}`);
  if (!existsSync(path)) {
    console.log(`Downloading ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    await mkdir(cacheDir, { recursive: true });
    await writeFile(path, await res.text());
  }
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

const bits = (ed: string, name: string) => load<never>(`${BITS}/${ed}/en/5e-SRD-${name}.json`);
const o5e = (doc: string, name: string) => load<never>(`${O5E}/${doc}/${name}.json`);

const sources: RulesSources = {
  bits: {
    classes: await bits('2024', 'Classes'),
    features: await bits('2024', 'Features'),
    levels: await bits('2024', 'Levels'),
    subclasses: await bits('2024', 'Subclasses'),
    species: await bits('2024', 'Species'),
    traits: await bits('2024', 'Traits'),
    backgrounds: await bits('2024', 'Backgrounds'),
    feats: await bits('2024', 'Feats'),
  },
  bits2014: {
    races: await bits('2014', 'Races'),
    traits: await bits('2014', 'Traits'),
    features: await bits('2014', 'Features'),
  },
  o5e: {
    classes: await o5e('srd-2024', 'CharacterClass'),
    features: await o5e('srd-2024', 'ClassFeature'),
    featureItems: await o5e('srd-2024', 'ClassFeatureItem'),
    species: await o5e('srd-2024', 'Species'),
    speciesTraits: await o5e('srd-2024', 'SpeciesTrait'),
    backgrounds: await o5e('srd-2024', 'Background'),
    backgroundBenefits: await o5e('srd-2024', 'BackgroundBenefit'),
    feats: await o5e('srd-2024', 'Feat'),
    featBenefits: await o5e('srd-2024', 'FeatBenefit'),
  },
  o5e2014: {
    speciesTraits: await o5e('srd-2014', 'SpeciesTrait'),
  },
};

// #70: weapons table and weapon mastery cards.
const weaponSources: WeaponSources = {
  bitsEquipment: await bits('2024', 'Equipment'),
  bitsMastery: await bits('2024', 'Weapon-Mastery-Properties'),
  o5eWeapons: await o5e('srd-2024', 'Weapon'),
  o5eAssignments: await o5e('srd-2024', 'WeaponPropertyAssignment'),
  o5eProperties: await o5e('srd-2024', 'WeaponProperty'),
};

const OUTPUTS: OutputName[] = ['class-features', 'species', 'backgrounds', 'feats'];
const readJson = async <T>(path: string, fallback: T): Promise<T> =>
  existsSync(path) ? (JSON.parse(await readFile(path, 'utf8')) as T) : fallback;
const summaries = Object.fromEntries(
  await Promise.all(OUTPUTS.map(async (o) => [o, await readJson(join(root, 'data', 'summaries', `${o}.json`), {})])),
) as Record<OutputName, Record<string, string>>;
const meta = await readJson<Record<string, CardMeta>>(join(root, 'data', 'card-meta.json'), {});

const result = buildRules({ sources, summaries, meta });
// Non-SRD subclasses we summarised ourselves (data/extra/, e.g. Circle of the Moon).
// PHB 2024 feats we summarised ourselves (e.g. the 2024 Dueling and Protection, #60) are pushed
// before the classes, so a new class's Epic Boon feature reaches the extra boons too.
const extra = loadExtraFiles(root);
// #69: whole non-SRD classes (the Psion playtest) first, so their subclasses can join them.
for (const f of extra) result.files.feats.cards.push(...(f.feats ?? []));
result.errors.push(...addExtraClasses(result.rules, extra, result.files.feats.cards));
result.errors.push(...addExtraSubclasses(result.rules, extra));
// MotM 2022 species we summarised ourselves (Tabaxi, Githzerai, #64).
result.errors.push(...addExtraSpecies(result.rules, extra));
for (const f of extra) {
  result.errors.push(...validateExtraFile(f));
  result.files['class-features'].cards.push(...extraFeatureCards(f));
  result.files.species.cards.push(...(f.speciesTraits ?? []));
}
// PHB 2024 backgrounds we summarised ourselves (#62), after the feats so Farmer → Tough links up.
const extraBackgrounds = addExtraBackgrounds(result.rules, extra, result.files.feats.cards);
result.errors.push(...extraBackgrounds.errors);
result.files.backgrounds.cards.push(...extraBackgrounds.cards);
result.files.backgrounds.cards.sort((x, y) => x.name.localeCompare(y.name));
const weapons = buildWeapons(weaponSources, await readJson(join(root, 'data', 'summaries', 'weapon-mastery.json'), {}));
result.errors.push(...weapons.errors);
result.rules.weapons = weapons.weapons;
const allCards: Card[] = [...OUTPUTS.flatMap((o) => result.files[o].cards), ...weapons.file.cards];

if (process.argv.includes('--todo')) {
  for (const c of allCards.filter((x) => !x.summary))
    console.log(`\n### ${c.id} (${c.category}, L${c.level}, ${c.type})\n${c.fullText.slice(0, 900)}`);
  process.exit(0);
}

const spellIds = new Set<string>(
  (JSON.parse(await readFile(join(root, 'public', 'data', 'spells.json'), 'utf8')) as { cards: Card[] }).cards.map((c) => c.id),
);
const known = new Set([...allCards.map((c) => c.id), ...spellIds]);
const problems = [...result.errors];
for (const o of OUTPUTS) problems.push(...validateCardFile(result.files[o], known).map((e) => `${o}.json: ${e}`));
problems.push(...validateCardFile(weapons.file, known).map((e) => `weapon-mastery.json: ${e}`));
problems.push(...validateRulesFile(result.rules, allCards).map((e) => `rules.json: ${e}`));
problems.push(...result.unused.map((u) => `${u} has no matching card`));

const count = (o: OutputName, source: string) => result.files[o].cards.filter((c) => c.source === source).length;
for (const o of OUTPUTS)
  console.log(`${o}: ${result.files[o].cards.length} cards (${count(o, 'SRD 5.2')} SRD 5.2, ${count(o, 'SRD 5.1 (2014)')} SRD 5.1 (2014))`);
console.log(
  `rules: ${result.rules.classes.length} classes, ${result.rules.subclasses.length} subclasses, ` +
    `${result.rules.species.length} species, ${result.rules.backgrounds.length} backgrounds, ` +
    `${weapons.weapons.length} weapons, ${weapons.file.cards.length} mastery cards`,
);
if (problems.length) {
  // Set exitCode instead of calling process.exit() so a long list is not cut off in a pipe.
  console.error(`\n${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exitCode = 1;
} else await writeOutputs();

async function writeOutputs() {
  const outputs: [string, unknown][] = [
    ...OUTPUTS.map((o): [string, unknown] => [`${o}.json`, result.files[o]]),
    ['rules.json', result.rules],
    ['weapon-mastery.json', weapons.file],
  ];
  let stale = false;
  for (const [name, data] of outputs) {
    const path = join(root, 'public', 'data', name);
    const json = `${JSON.stringify(data, null, 1)}\n`;
    if (process.argv.includes('--check')) {
      const current = existsSync(path) ? await readFile(path, 'utf8') : '';
      if (current !== json) {
        console.error(`public/data/${name} is out of date: run npm run data:rules`);
        stale = true;
      }
    } else {
      await writeFile(path, json);
      console.log(`Wrote public/data/${name} (${(json.length / 1024).toFixed(0)} KiB).`);
    }
  }
  if (stale) process.exitCode = 1;
  else if (process.argv.includes('--check')) console.log('Rules data files are up to date.');
}
