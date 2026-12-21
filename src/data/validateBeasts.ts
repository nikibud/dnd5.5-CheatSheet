// Validates public/data/beasts.json against src/data/beastSchema.ts (#71). Pure and
// dependency-free, like validateCards.ts, so it runs in Vitest, build-beasts.ts and validate-data.ts.
import { ABILITIES, SCHEMA_VERSION } from './cardSchema.ts';
import { BEAST_SOURCES, FRACTION_CRS, SENSE_KINDS, SIZES, SPEED_MODES } from './beastSchema.ts';

const ID_PATTERN = /^beast-[a-z0-9]+(?:-[a-z0-9]+)*$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isStringList = (v: unknown) => Array.isArray(v) && v.every(isNonEmptyString);

/** True for a beasts file (so validate-data.ts can tell it from a card file). */
export function isBeastFile(data: unknown): boolean {
  return isObj(data) && Array.isArray(data.beasts);
}

function validateEntries(list: unknown, field: string, err: (m: string) => void, required: boolean) {
  if (list === undefined && !required) return;
  if (!Array.isArray(list)) return err(`"${field}" must be an array`);
  list.forEach((e, i) => {
    if (!isObj(e) || !isNonEmptyString(e.name) || !isNonEmptyString(e.text))
      err(`"${field}[${i}]" must have a non-empty name and text`);
  });
}

export function validateBeast(beast: unknown): string[] {
  const errors: string[] = [];
  if (!isObj(beast)) return ['beast must be an object'];
  const label = isNonEmptyString(beast.id) ? beast.id : '(no id)';
  const err = (m: string) => errors.push(`${label}: ${m}`);

  if (!isNonEmptyString(beast.id) || !ID_PATTERN.test(beast.id)) err('"id" must be kebab-case and start with "beast-"');
  if (!isNonEmptyString(beast.name)) err('"name" must be a non-empty string');
  if (!isNonEmptyString(beast.creatureType) || !/beast/i.test(beast.creatureType))
    err('"creatureType" must name a Beast (Wild Shape only allows Beasts)');
  if (!(SIZES as readonly unknown[]).includes(beast.size)) err(`"size" must be one of ${SIZES.join(', ')}`);
  const cr = beast.cr;
  if (typeof cr !== 'number' || !((FRACTION_CRS as readonly number[]).includes(cr) || (isInt(cr) && cr >= 1 && cr <= 30)))
    err('"cr" must be 0, 0.125, 0.25, 0.5 or a whole number 1–30');
  if (!isInt(beast.ac) || beast.ac < 1) err('"ac" must be a positive integer');
  if (!isInt(beast.hp) || beast.hp < 1) err('"hp" must be a positive integer');
  if (!isNonEmptyString(beast.hitDice) || !/^\d+d\d+( [+-] \d+)?$/.test(beast.hitDice))
    err('"hitDice" must look like "3d10 + 6"');

  if (!isObj(beast.speed) || !isInt(beast.speed.walk)) err('"speed.walk" must be an integer (feet)');
  else
    for (const [mode, ft] of Object.entries(beast.speed))
      if (!(SPEED_MODES as readonly string[]).includes(mode) || !isInt(ft) || ft < 0)
        err(`"speed.${mode}" is not a known movement mode with a distance in feet`);

  if (!isObj(beast.abilities)) err('"abilities" must be an object');
  else
    for (const a of ABILITIES) {
      const v = beast.abilities[a];
      if (!isInt(v) || v < 1 || v > 30) err(`"abilities.${a}" must be a score 1–30`);
    }

  if (!isObj(beast.senses) || !isInt(beast.senses.passivePerception))
    err('"senses.passivePerception" must be an integer');
  else
    for (const [kind, ft] of Object.entries(beast.senses))
      if (kind !== 'passivePerception' && (!(SENSE_KINDS as readonly string[]).includes(kind) || !isInt(ft) || ft <= 0))
        err(`"senses.${kind}" is not a known sense with a range in feet`);

  for (const f of ['skills', 'savingThrows', 'resistances', 'immunities', 'conditionImmunities'] as const)
    if (beast[f] !== undefined && !isStringList(beast[f])) err(`"${f}" must be a list of strings`);

  validateEntries(beast.traits, 'traits', err, true);
  validateEntries(beast.actions, 'actions', err, true);
  if (Array.isArray(beast.actions) && beast.actions.length === 0) err('"actions" must not be empty');
  validateEntries(beast.bonusActions, 'bonusActions', err, false);
  validateEntries(beast.reactions, 'reactions', err, false);

  if (!(BEAST_SOURCES as readonly unknown[]).includes(beast.source)) err(`"source" must be one of ${BEAST_SOURCES.join(', ')}`);
  if (!isStringList(beast.tags)) err('"tags" must be a list of strings');
  if (beast.source !== 'SRD 5.2' && Array.isArray(beast.tags) && !beast.tags.includes('extra'))
    err('beasts that are not from the SRD must be tagged "extra" (our own summary)');
  return errors;
}

export function validateBeastFile(data: unknown): string[] {
  if (!isObj(data)) return ['file must be a JSON object'];
  const errors: string[] = [];
  if (data.schemaVersion !== SCHEMA_VERSION) errors.push(`"schemaVersion" must be ${SCHEMA_VERSION}`);
  if (!isStringList(data.attribution) || (data.attribution as string[]).length === 0)
    errors.push('"attribution" must be a non-empty list of strings');
  if (!Array.isArray(data.beasts)) return [...errors, '"beasts" must be an array'];
  const seen = new Set<string>();
  for (const b of data.beasts) {
    errors.push(...validateBeast(b));
    const id = isObj(b) ? b.id : undefined;
    if (typeof id === 'string') {
      if (seen.has(id)) errors.push(`${id}: duplicate id`);
      seen.add(id);
    }
  }
  return errors;
}
