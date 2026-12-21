// Export / import of one character as a JSON file (#13). Documented in
// docs/character-schema.md → "Export file".
//
// The file is untrusted input: it is parsed with JSON.parse only (never evaluated), size-capped,
// and every field of the record is checked and copied into a fresh object, so unknown keys
// (including "__proto__") never reach IndexedDB. Card ids that this app's bundled data doesn't
// know are kept (a newer app may have them) and reported as warnings.

import { ABILITIES, CLASS_IDS, type ClassId } from '../data/cardSchema.ts';
import { validateCard } from '../data/validateCards.ts';
import type { RulesData } from './rules.ts';
import { CONDITION_IDS, MAX_EXHAUSTION, MAX_HP_LIMIT, type Health } from './hp.ts';
import {
  CHARACTER_SCHEMA_VERSION,
  cleanName,
  MAX_NAME_LENGTH,
  migrate,
  nameProblem,
  normalizeName,
  type CharacterRecord,
  type CharacterChoices,
  type CharacterSpells,
  type LevelSnapshot,
} from './schema.ts';

export const EXPORT_FORMAT = 'dnd55-character';
export const EXPORT_FORMAT_VERSION = 1;
export const EXPORT_EXTENSION = '.dnd55.json';
/** Largest file we read. A full level 20 character with custom cards is well under 100 kB. */
export const MAX_IMPORT_BYTES = 1024 * 1024;

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  formatVersion: number;
  exportedAt: string;
  appVersion?: string;
  character: CharacterRecord;
}

/** Thrown for a file that can't be imported. `message` is shown to the player. */
export class ImportError extends Error {
  constructor(
    message: string,
    /** Technical details (which field is wrong), shown under the message. */
    readonly details: string[] = [],
  ) {
    super(message);
    this.name = 'ImportError';
  }
}

const appVersion = (): string | undefined => (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : undefined);

/** The export file for a character, as pretty-printed JSON text. */
export function exportJson(record: CharacterRecord, now = new Date()): string {
  const file: ExportFile = {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: now.toISOString(),
    appVersion: appVersion(),
    character: record,
  };
  return JSON.stringify(file, null, 2) + '\n';
}

/** "Mira Thornbloom" → "Mira Thornbloom.dnd55.json" (characters that file systems refuse removed). */
export function exportFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const safe = cleanName(name).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/^\.+/, '').trim();
  return `${safe || 'character'}${EXPORT_EXTENSION}`;
}

export type ExportResult = 'shared' | 'downloaded' | 'cancelled';

export interface ExportEnv {
  nav?: Pick<Navigator, 'share' | 'canShare'>;
  doc?: Document;
  createObjectURL?: (b: Blob) => string;
  revokeObjectURL?: (url: string) => void;
}

/**
 * Save the export file. Call straight from a click handler (the share sheet needs the tap's
 * "transient activation"). Tries the Web Share API with a File first — on iPhone this opens the
 * share sheet with "Save to Files", AirDrop, mail… Browsers that can't share this file type
 * (Chrome on Android only shares images, PDF, text…, `canShare` says no) get a normal download
 * through a Blob link instead.
 */
export async function saveExport(record: CharacterRecord, env: ExportEnv = {}): Promise<ExportResult> {
  const nav = env.nav ?? (typeof navigator === 'undefined' ? undefined : navigator);
  const doc = env.doc ?? document;
  const name = exportFileName(record.name);
  const json = exportJson(record);
  if (nav?.share && nav.canShare && typeof File === 'function') {
    const file = new File([json], name, { type: 'application/json' });
    const data: ShareData = { files: [file], title: `${record.name} (D&D 5.5 character)` };
    let canShare: boolean;
    try {
      canShare = nav.canShare(data);
    } catch {
      canShare = false;
    }
    if (canShare) {
      try {
        await nav.share(data);
        return 'shared';
      } catch (err) {
        // The player closed the share sheet: do nothing. Anything else (no tap activation,
        // blocked): fall back to a download.
        if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
      }
    }
  }
  const blob = new Blob([json], { type: 'application/json' });
  const createUrl = env.createObjectURL ?? URL.createObjectURL.bind(URL);
  const revokeUrl = env.revokeObjectURL ?? URL.revokeObjectURL.bind(URL);
  const url = createUrl(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  a.style.display = 'none';
  doc.body.append(a);
  a.click();
  a.remove();
  // Safari needs the URL a moment after the click.
  setTimeout(() => revokeUrl(url), 60_000);
  return 'downloaded';
}

// ---------- Import ----------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isStr = (v: unknown, max = 200): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const isDate = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Collects problems while copying a value; `null` result means "invalid". */
class Checker {
  problems: string[] = [];
  bad(path: string, what: string): undefined {
    this.problems.push(`${path}: ${what}`);
    return undefined;
  }
  strings(v: unknown, path: string): string[] | undefined {
    if (!Array.isArray(v)) return this.bad(path, 'must be a list');
    if (!v.every((s) => isStr(s))) return this.bad(path, 'must be a list of ids');
    return [...(v as string[])];
  }
  map<T>(v: unknown, path: string, value: (x: unknown, p: string) => T | undefined): Record<string, T> | undefined {
    if (!isObj(v)) return this.bad(path, 'must be an object');
    const out: [string, T][] = [];
    for (const [k, x] of Object.entries(v)) {
      if (FORBIDDEN_KEYS.has(k) || !isStr(k)) return this.bad(path, `bad key "${k.slice(0, 40)}"`);
      const copied = value(x, `${path}.${k}`);
      if (copied === undefined) return undefined;
      out.push([k, copied]);
    }
    return Object.fromEntries(out);
  }
  text = (x: unknown, p: string) => (isStr(x, 500) ? x : this.bad(p, 'must be text'));
}

/** A plain JSON copy (drops nothing: used for opaque values like the PIN hash). */
function jsonCopy<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function checkChoices(c: Checker, v: unknown): CharacterChoices | undefined {
  if (!isObj(v)) return c.bad('choices', 'must be an object');
  const species = c.map(v.species, 'choices.species', c.text);
  const classOrders = c.map(v.classOrders, 'choices.classOrders', c.text);
  const classOptions = c.map(v.classOptions, 'choices.classOptions', (x, p) => c.strings(x, p));
  const speciesFeats = c.map(v.speciesFeats, 'choices.speciesFeats', c.text);
  let abilityBoosts: CharacterChoices['abilityBoosts'];
  if (v.abilityBoosts !== undefined) {
    const b = v.abilityBoosts;
    if (!isObj(b) || (b.mode !== 'two-one' && b.mode !== 'one-one-one')) return c.bad('choices.abilityBoosts', 'bad mode');
    const bonuses = c.map(b.bonuses, 'choices.abilityBoosts.bonuses', (x, p) =>
      isInt(x) && x >= 1 && x <= 2 ? x : c.bad(p, 'must be 1 or 2'),
    );
    if (!bonuses) return undefined;
    if (Object.keys(bonuses).some((k) => !(ABILITIES as readonly string[]).includes(k)))
      return c.bad('choices.abilityBoosts.bonuses', 'unknown ability');
    abilityBoosts = { mode: b.mode, bonuses };
  }
  // #70: optional; absent in files from before Weapon Mastery.
  let weaponMasteries: string[] | undefined;
  if (v.weaponMasteries !== undefined) {
    weaponMasteries = c.strings(v.weaponMasteries, 'choices.weaponMasteries');
    if (!weaponMasteries) return undefined;
  }
  // #61: optional; feat key → choice id → picked values.
  let featChoices: CharacterChoices['featChoices'];
  if (v.featChoices !== undefined) {
    featChoices = c.map(v.featChoices, 'choices.featChoices', (x, p) => c.map(x, p, (y, q) => c.strings(y, q)));
    if (!featChoices) return undefined;
  }
  if (!species || !classOrders || !classOptions || !speciesFeats) return undefined;
  return {
    species,
    ...(abilityBoosts ? { abilityBoosts } : {}),
    classOrders,
    classOptions,
    speciesFeats,
    ...(weaponMasteries ? { weaponMasteries } : {}),
    ...(featChoices ? { featChoices } : {}),
  };
}

function checkSpells(c: Checker, v: unknown): CharacterSpells | undefined {
  if (!isObj(v)) return c.bad('spells', 'must be an object');
  const cantrips = c.strings(v.cantrips, 'spells.cantrips');
  const prepared = c.strings(v.prepared, 'spells.prepared');
  if (!Array.isArray(v.extra)) return c.bad('spells.extra', 'must be a list');
  const extra: CharacterSpells['extra'] = [];
  for (const [i, e] of v.extra.entries()) {
    const p = `spells.extra[${i}]`;
    if (!isObj(e) || !isStr(e.source) || !(CLASS_IDS as readonly string[]).includes(e.list as string))
      return c.bad(p, 'needs a source and a class spell list');
    const ec = c.strings(e.cantrips, `${p}.cantrips`);
    const es = c.strings(e.spells, `${p}.spells`);
    if (!ec || !es) return undefined;
    extra.push({ source: e.source, list: e.list as ClassId, cantrips: ec, spells: es });
  }
  if (!cantrips || !prepared) return undefined;
  return { cantrips, prepared, extra };
}

/** #10: the fields saved before a Level Up (levelHistory[].undo). */
function checkSnapshot(c: Checker, v: unknown, path: string): LevelSnapshot | undefined {
  if (!isObj(v)) return c.bad(path, 'must be an object');
  if (!isInt(v.level) || v.level < 1 || v.level > 20) return c.bad(`${path}.level`, 'must be 1–20');
  if (v.subclassId !== null && !isStr(v.subclassId)) return c.bad(`${path}.subclassId`, 'must be an id or null');
  if (!isInt(v.rulesVersion) || v.rulesVersion < 1) return c.bad(`${path}.rulesVersion`, 'must be a number');
  const choices = checkChoices(c, v.choices);
  const spells = checkSpells(c, v.spells);
  const features = c.strings(v.features, `${path}.features`);
  if (!choices || !spells || !features) return undefined;
  return { level: v.level, subclassId: v.subclassId, rulesVersion: v.rulesVersion, choices, spells, features };
}

/** #30: optional `health`. Numbers must be in range; conditions this app doesn't know are dropped. */
function checkHealth(c: Checker, v: unknown): Health | undefined {
  if (!isObj(v)) return c.bad('health', 'must be an object');
  const inRange = (x: unknown, lo: number, hi: number): x is number => isInt(x) && x >= lo && x <= hi;
  if (v.maxHp !== null && !inRange(v.maxHp, 1, MAX_HP_LIMIT)) return c.bad('health.maxHp', `must be null or 1–${MAX_HP_LIMIT}`);
  const max = v.maxHp ?? 0;
  if (!inRange(v.hp, 0, max)) return c.bad('health.hp', `must be 0–${max}`);
  if (!inRange(v.tempHp, 0, MAX_HP_LIMIT)) return c.bad('health.tempHp', `must be 0–${MAX_HP_LIMIT}`);
  const ds = v.deathSaves;
  if (!isObj(ds) || !inRange(ds.successes, 0, 3) || !inRange(ds.failures, 0, 3)) return c.bad('health.deathSaves', 'needs successes and failures 0–3');
  if (!Array.isArray(v.conditions) || !v.conditions.every((x) => isStr(x, 40))) return c.bad('health.conditions', 'must be a list of names');
  if (!inRange(v.exhaustion, 0, MAX_EXHAUSTION)) return c.bad('health.exhaustion', `must be 0–${MAX_EXHAUSTION}`);
  // #61: optional feat bonus already counted in maxHp.
  if (v.featHp !== undefined && !inRange(v.featHp, 0, max)) return c.bad('health.featHp', `must be 0–${max}`);
  const list = v.conditions as string[];
  return {
    maxHp: v.maxHp as number | null,
    hp: v.hp,
    tempHp: v.tempHp,
    deathSaves: { successes: ds.successes, failures: ds.failures },
    conditions: CONDITION_IDS.filter((id) => list.includes(id)),
    exhaustion: v.exhaustion,
    ...(isInt(v.featHp) && v.featHp > 0 ? { featHp: v.featHp } : {}),
  };
}

function checkRecord(c: Checker, r: Obj): CharacterRecord | undefined {
  const name = typeof r.name === 'string' ? r.name : '';
  const nameErr = nameProblem(name);
  if (nameErr) c.bad('name', `must be 1–${MAX_NAME_LENGTH} letters`);
  if (!isStr(r.id, 100)) c.bad('id', 'missing');
  if (!isDate(r.createdAt)) c.bad('createdAt', 'must be a date');
  if (!isDate(r.updatedAt)) c.bad('updatedAt', 'must be a date');
  if (!isInt(r.rulesVersion) || r.rulesVersion < 1) c.bad('rulesVersion', 'must be a number');
  if (!(CLASS_IDS as readonly string[]).includes(r.classId as string)) c.bad('classId', 'unknown class');
  if (r.subclassId !== null && !isStr(r.subclassId)) c.bad('subclassId', 'must be an id or null');
  if (!isStr(r.speciesId)) c.bad('speciesId', 'missing');
  if (!isStr(r.backgroundId)) c.bad('backgroundId', 'missing');
  if (!isInt(r.level) || r.level < 1 || r.level > 20) c.bad('level', 'must be 1–20');
  const choices = checkChoices(c, r.choices);
  const spells = checkSpells(c, r.spells);
  const features = c.strings(r.features, 'features');

  // PIN (#7): stored as-is so the lock moves with the character. Only "null or an object".
  if (r.pin !== null && !isObj(r.pin)) c.bad('pin', 'must be null or an object');

  const resources = c.map(r.resources, 'resources', (x, p) =>
    isObj(x) && isInt(x.spent) && x.spent >= 0 ? (jsonCopy(x) as { spent: number }) : c.bad(p, 'needs a spent count'),
  );

  const levelHistory: CharacterRecord['levelHistory'] = [];
  if (!Array.isArray(r.levelHistory)) c.bad('levelHistory', 'must be a list');
  else
    for (const [i, e] of r.levelHistory.entries()) {
      const p = `levelHistory[${i}]`;
      if (!isObj(e) || !isInt(e.level) || !isDate(e.at)) {
        c.bad(p, 'needs a level and a date');
        break;
      }
      const gained = c.strings(e.gained, `${p}.gained`);
      if (!gained) break;
      const entry: CharacterRecord['levelHistory'][number] = { level: e.level, at: e.at, gained };
      // #10: Level Up entries also carry the level before and the fields to put back on undo.
      if (e.from !== undefined) {
        if (!isInt(e.from) || e.from < 1 || e.from > 20) {
          c.bad(`${p}.from`, 'must be 1–20');
          break;
        }
        entry.from = e.from;
      }
      if (e.undo !== undefined) {
        const undo = checkSnapshot(c, e.undo, `${p}.undo`);
        if (!undo) break;
        entry.undo = undo;
      }
      levelHistory.push(entry);
    }

  const inventory: CharacterRecord['inventory'] = [];
  if (!Array.isArray(r.inventory)) c.bad('inventory', 'must be a list');
  else
    for (const [i, it] of r.inventory.entries()) {
      if (
        !isObj(it) ||
        !isStr(it.id, 100) ||
        !isStr(it.name) ||
        typeof it.quantity !== 'number' ||
        !Number.isFinite(it.quantity) ||
        it.quantity < 0 ||
        typeof it.notes !== 'string' ||
        it.notes.length > 5000 ||
        typeof it.equipped !== 'boolean'
      ) {
        c.bad(`inventory[${i}]`, 'needs id, name, quantity, notes and equipped');
        break;
      }
      inventory.push({ id: it.id, name: it.name, quantity: it.quantity, notes: it.notes, equipped: it.equipped });
    }

  const customCards: CharacterRecord['customCards'] = [];
  if (!Array.isArray(r.customCards)) c.bad('customCards', 'must be a list');
  else
    for (const [i, card] of r.customCards.entries()) {
      const problems = validateCard(card);
      if (problems.length) {
        c.bad(`customCards[${i}]`, problems[0]);
        break;
      }
      customCards.push(jsonCopy(card) as CharacterRecord['customCards'][number]);
    }

  // #30: absent on characters from before HP tracking; kept absent.
  const health = r.health === undefined ? undefined : checkHealth(c, r.health);

  if (c.problems.length || !choices || !spells || !features || !resources) return undefined;
  return {
    schemaVersion: CHARACTER_SCHEMA_VERSION,
    id: r.id as string,
    name: cleanName(name),
    nameKey: normalizeName(name),
    createdAt: r.createdAt as string,
    updatedAt: r.updatedAt as string,
    rulesVersion: r.rulesVersion as number,
    classId: r.classId as ClassId,
    subclassId: r.subclassId as string | null,
    speciesId: r.speciesId as string,
    backgroundId: r.backgroundId as string,
    level: r.level as number,
    choices,
    spells,
    features,
    pin: r.pin === null ? null : jsonCopy(r.pin as CharacterRecord['pin']),
    resources,
    levelHistory,
    inventory,
    customCards,
    ...(health && { health }),
  };
}

const BROKEN = 'This isn’t a character file from this app, or it is damaged. Nothing was changed.';

/**
 * Read and check an export file's text. Returns a clean record ready to save, or throws
 * ImportError. Pure: touches no storage.
 */
export function parseExport(text: string): CharacterRecord {
  if (text.length > MAX_IMPORT_BYTES) throw new ImportError('This file is too big to be a character file. Nothing was changed.');
  let file: unknown;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new ImportError(BROKEN, ['not valid JSON']);
  }
  if (!isObj(file) || file.format !== EXPORT_FORMAT) throw new ImportError(BROKEN, ['not a dnd55-character file']);
  if (!isInt(file.formatVersion) || file.formatVersion < 1) throw new ImportError(BROKEN, ['formatVersion missing']);
  if (file.formatVersion > EXPORT_FORMAT_VERSION)
    throw new ImportError('This file was made by a newer version of the app. Update the app (reload it while online), then import again. Nothing was changed.');
  const raw = file.character;
  if (!isObj(raw)) throw new ImportError(BROKEN, ['character missing']);
  if (!isInt(raw.schemaVersion) || raw.schemaVersion < 1) throw new ImportError(BROKEN, ['schemaVersion missing']);
  if (raw.schemaVersion > CHARACTER_SCHEMA_VERSION)
    throw new ImportError('This character was saved by a newer version of the app. Update the app (reload it while online), then import again. Nothing was changed.');
  let record: Obj;
  try {
    record = migrate(raw) as unknown as Obj;
  } catch (err) {
    throw new ImportError(BROKEN, [err instanceof Error ? err.message : String(err)]);
  }
  const c = new Checker();
  const clean = checkRecord(c, record);
  if (!clean) throw new ImportError(BROKEN, c.problems.slice(0, 5));
  return clean;
}

/** Card / rules ids in the record that this app's bundled data doesn't have (kept, but reported). */
export function unknownIds(record: CharacterRecord, data: RulesData): string[] {
  const custom = new Set(record.customCards.map((c) => c.id));
  const cardIds = [
    ...record.features,
    ...record.spells.cantrips,
    ...record.spells.prepared,
    ...record.spells.extra.flatMap((e) => [e.source, ...e.cantrips, ...e.spells]),
    ...Object.values(record.choices.classOptions).flat(),
    ...Object.values(record.choices.speciesFeats),
  ];
  const missing = new Set(cardIds.filter((id) => !data.cards.has(id) && !custom.has(id)));
  const has = (list: { id: string }[], id: string) => list.some((x) => x.id === id);
  if (!has(data.rules.species, record.speciesId)) missing.add(record.speciesId);
  if (!has(data.rules.backgrounds, record.backgroundId)) missing.add(record.backgroundId);
  if (record.subclassId && !has(data.rules.subclasses, record.subclassId)) missing.add(record.subclassId);
  for (const w of record.choices.weaponMasteries ?? []) if (!has(data.rules.weapons ?? [], w)) missing.add(w);
  return [...missing];
}

/** "Mira" → "Mira (2)", "Mira (2)" → "Mira (3)"; skips names in `taken` (normalized). */
export function suggestRename(name: string, isTaken: (n: string) => boolean = () => false): string {
  const m = /^(.*?) \((\d+)\)$/.exec(name);
  const base = m ? m[1] : name;
  for (let n = m ? Number(m[2]) + 1 : 2; n < 1000; n++) {
    const suffix = ` (${n})`;
    const candidate = base.slice(0, MAX_NAME_LENGTH - suffix.length).trimEnd() + suffix;
    if (!isTaken(candidate)) return candidate;
  }
  return base;
}

/** Read a picked File as text, refusing very large files before reading them. */
export async function readImportFile(file: Blob): Promise<string> {
  if (file.size > MAX_IMPORT_BYTES) throw new ImportError('This file is too big to be a character file. Nothing was changed.');
  try {
    return await file.text();
  } catch {
    throw new ImportError('Could not read this file. Nothing was changed.');
  }
}
