// Validates the rules catalogue (rules.json) and its links to the card files. Pure, like
// validateCards.ts, so it runs in scripts, Vitest and (later) the browser.

import type { Card } from './cardSchema.ts';
import { ABILITIES, CLASS_IDS, RECHARGES, SCHEMA_VERSION, SOURCES } from './cardSchema.ts';
import { CASTER_KINDS, MASTERY_PROPERTIES, masteryCardId } from './rulesSchema.ts';
import { usesMax } from './rules.ts';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const oneOf = (list: readonly string[], v: unknown) => typeof v === 'string' && list.includes(v);

/** Returns true when `data` looks like a rules catalogue rather than a card file. */
export const isRulesFile = (data: unknown): boolean => isObj(data) && Array.isArray(data.classes);

/**
 * Checks rules.json. `cards` are all cards from the card files: every card id the catalogue
 * mentions must exist, and every pool card linked to a table column must give the same numbers.
 */
export function validateRulesFile(data: unknown, cards: readonly Card[] = []): string[] {
  if (!isObj(data)) return ['rules file must be a JSON object'];
  const errors: string[] = [];
  const err = (m: string) => errors.push(m);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const checkCards = cards.length > 0;
  const needCard = (where: string, id: unknown) => {
    if (!isStr(id)) err(`${where}: card id must be a string`);
    else if (checkCards && !byId.has(id)) err(`${where}: unknown card "${id}"`);
  };

  if (data.schemaVersion !== SCHEMA_VERSION) err(`"schemaVersion" must be ${SCHEMA_VERSION}`);
  if (!isStrList(data.attribution) || data.attribution.length === 0)
    err('"attribution" must be a non-empty list of strings');
  for (const key of ['classes', 'subclasses', 'species', 'backgrounds'])
    if (!Array.isArray(data[key])) err(`"${key}" must be an array`);
  if (errors.length) return errors;

  const subclassIds = new Set<string>();
  for (const s of data.subclasses as unknown[]) {
    if (!isObj(s) || !isStr(s.id)) {
      err('subclass entries need an id');
      continue;
    }
    const at = `subclass ${s.id}`;
    if (subclassIds.has(s.id)) err(`${at}: duplicate id`);
    subclassIds.add(s.id);
    if (!oneOf(CLASS_IDS, s.classId)) err(`${at}: unknown classId`);
    for (const k of ['name', 'tagline', 'description']) if (!isStr(s[k])) err(`${at}: missing "${k}"`);
    if (!oneOf(SOURCES, s.source)) err(`${at}: invalid source`);
    if (!isObj(s.features) || Object.keys(s.features).length === 0) err(`${at}: "features" must be a non-empty object`);
    else
      for (const [lvl, ids] of Object.entries(s.features)) {
        if (!/^\d+$/.test(lvl) || +lvl < 1 || +lvl > 20) err(`${at}: bad level "${lvl}"`);
        if (!isStrList(ids) || ids.length === 0) err(`${at}: level ${lvl} needs card ids`);
        else ids.forEach((id) => needCard(`${at} level ${lvl}`, id));
      }
    if (s.alwaysPrepared !== undefined) {
      if (!isObj(s.alwaysPrepared)) err(`${at}: "alwaysPrepared" must be an object`);
      else
        for (const [lvl, ids] of Object.entries(s.alwaysPrepared)) {
          if (!/^\d+$/.test(lvl) || +lvl < 1 || +lvl > 20) err(`${at}: alwaysPrepared has bad level "${lvl}"`);
          if (!isStrList(ids) || ids.length === 0 || !ids.every((id) => id.startsWith('spell-')))
            err(`${at}: alwaysPrepared level ${lvl} needs spell ids`);
        }
    }
    // #66: a subclass's own spellcasting table (Eldritch Knight).
    const sc = s.spellcasting;
    if (sc !== undefined) {
      if (!isObj(sc) || !oneOf(ABILITIES, sc.ability) || !oneOf(CLASS_IDS, sc.list) || sc.kind !== 'third')
        err(`${at}: "spellcasting" needs ability, list and kind "third"`);
      else
        for (const key of ['cantrips', 'prepared', 'spellSlots'] as const) {
          const map = sc[key];
          const ok =
            isObj(map) &&
            Object.keys(map).length > 0 &&
            Object.entries(map).every(
              ([lvl, v]) => /^\d+$/.test(lvl) && +lvl >= 1 && +lvl <= 20 && (key === 'spellSlots' ? Array.isArray(v) && v.length <= 9 && v.every(isInt) : isInt(v)),
            );
          if (!ok) err(`${at}: spellcasting.${key} must map class levels to ${key === 'spellSlots' ? 'slot counts' : 'numbers'}`);
        }
    }
  }

  const classIds = new Set<string>();
  for (const c of data.classes as unknown[]) {
    if (!isObj(c) || !oneOf(CLASS_IDS, c.id)) {
      err('class entries need a known id');
      continue;
    }
    const at = `class ${String(c.id)}`;
    if (classIds.has(c.id as string)) err(`${at}: duplicate id`);
    classIds.add(c.id as string);
    for (const k of ['name', 'primaryAbility', 'armorTraining', 'weaponProficiencies', 'startingEquipment'])
      if (!isStr(c[k])) err(`${at}: missing "${k}"`);
    if (!oneOf(SOURCES, c.source)) err(`${at}: invalid source`);
    if (!isInt(c.hitDie) || ![6, 8, 10, 12].includes(c.hitDie)) err(`${at}: hitDie must be 6, 8, 10 or 12`);
    if (!Array.isArray(c.savingThrows) || c.savingThrows.length !== 2 ||
      !c.savingThrows.every((a) => oneOf(ABILITIES, a)))
      err(`${at}: "savingThrows" must list two abilities`);
    const sk = c.skillChoices;
    if (!isObj(sk) || !isInt(sk.choose) || !isStrList(sk.from) || sk.from.length < sk.choose)
      err(`${at}: "skillChoices" needs choose and from`);
    const sc = c.spellcasting;
    if (sc !== undefined && (!isObj(sc) || !oneOf(ABILITIES, sc.ability) || !oneOf(CASTER_KINDS, sc.kind)))
      err(`${at}: "spellcasting" needs ability and kind (${CASTER_KINDS.join(', ')})`);
    if (!isInt(c.subclassLevel) || c.subclassLevel < 1 || c.subclassLevel > 20) err(`${at}: bad subclassLevel`);
    if (!isStrList(c.subclasses)) err(`${at}: "subclasses" must list subclass ids`);
    else
      for (const id of c.subclasses) {
        if (!subclassIds.has(id)) err(`${at}: unknown subclass "${id}"`);
        const sub = (data.subclasses as Obj[]).find((s) => s.id === id);
        if (sub && sub.classId !== c.id) err(`${at}: subclass "${id}" belongs to ${String(sub.classId)}`);
      }

    // #69: spells the class always has prepared (Psion: Mage Hand).
    if (c.alwaysPrepared !== undefined) {
      if (!isObj(c.alwaysPrepared)) err(`${at}: "alwaysPrepared" must map class levels to spell ids`);
      else
        for (const [lvl, ids] of Object.entries(c.alwaysPrepared)) {
          if (!/^\d+$/.test(lvl) || +lvl < 1 || +lvl > 20 || !isStrList(ids) || ids.length === 0 || !ids.every((id) => id.startsWith('spell-')))
            err(`${at}: "alwaysPrepared" must map class levels to spell ids`);
        }
      if (!isStr(c.alwaysPreparedFrom)) err(`${at}: "alwaysPrepared" needs "alwaysPreparedFrom"`);
      else needCard(`${at} alwaysPreparedFrom`, c.alwaysPreparedFrom);
    }

    const columns = Array.isArray(c.resources) ? (c.resources as unknown[]) : [];
    if (!Array.isArray(c.resources)) err(`${at}: "resources" must be an array`);
    const columnIds = new Set<string>();
    for (const r of columns) {
      if (!isObj(r) || !isStr(r.id) || !isStr(r.label)) err(`${at}: resource columns need id and label`);
      else {
        columnIds.add(r.id);
        if (r.card !== undefined) needCard(`${at} resource ${r.id}`, r.card);
      }
    }

    const levels = c.levels;
    if (!Array.isArray(levels) || levels.length !== 20) {
      err(`${at}: "levels" must have 20 rows`);
      continue;
    }
    const subFeatureLevels: number[] = [];
    levels.forEach((row: unknown, i) => {
      const lat = `${at} level ${i + 1}`;
      if (!isObj(row) || row.level !== i + 1) return err(`${lat}: row must have level ${i + 1}`);
      if (!isInt(row.proficiencyBonus) || row.proficiencyBonus !== 2 + Math.floor(i / 4))
        err(`${lat}: proficiencyBonus should be ${2 + Math.floor(i / 4)}`);
      if (!isStrList(row.features)) err(`${lat}: "features" must list card ids`);
      else row.features.forEach((id) => needCard(lat, id));
      if (row.subclassFeature === true) subFeatureLevels.push(i + 1);
      for (const k of ['cantripsKnown', 'preparedSpells'])
        if (row[k] !== undefined && (!isInt(row[k]) || (row[k] as number) < 0)) err(`${lat}: bad "${k}"`);
      if (row.spellSlots !== undefined &&
        (!Array.isArray(row.spellSlots) || row.spellSlots.length !== 9 || !row.spellSlots.every((n) => isInt(n) && n >= 0)))
        err(`${lat}: "spellSlots" must be 9 integers`);
      const ps = row.pactSlots;
      if (ps !== undefined && (!isObj(ps) || !isInt(ps.count) || !isInt(ps.level) || ps.level < 1 || ps.level > 5))
        err(`${lat}: "pactSlots" needs count and level 1–5`);
      if (row.resources !== undefined) {
        if (!isObj(row.resources)) err(`${lat}: "resources" must be an object`);
        else
          for (const [k, v] of Object.entries(row.resources)) {
            if (!columnIds.has(k)) err(`${lat}: resource "${k}" is not a declared column`);
            if (!(isInt(v) || isStr(v))) err(`${lat}: resource "${k}" must be a number or text`);
          }
      }
    });

    // Subclass feature levels in the class table match the subclass's own feature list.
    if (isStrList(c.subclasses))
      for (const id of c.subclasses) {
        const sub = (data.subclasses as Obj[]).find((s) => s.id === id);
        if (!sub || !isObj(sub.features)) continue;
        const subLevels = Object.keys(sub.features).map(Number).sort((a, b) => a - b);
        if (subLevels.join() !== subFeatureLevels.join())
          err(`${at}: subclass "${id}" has features at ${subLevels.join(', ')} but the class table marks ${subFeatureLevels.join(', ')}`);
      }

    // A pool card linked to a column must give the column's value at every level.
    for (const r of columns) {
      if (!isObj(r) || !isStr(r.card) || !isStr(r.id)) continue;
      const card = byId.get(r.card);
      if (!card) continue;
      if (!card.uses) {
        err(`${at}: resource ${r.id} links to ${r.card}, which has no "uses"`);
        continue;
      }
      for (const row of levels as Obj[]) {
        const want = isObj(row.resources) ? row.resources[r.id] : undefined;
        const lvl = row.level as number;
        const got = lvl >= card.level ? usesMax(card.uses, { level: lvl }) : undefined;
        const wantN = typeof want === 'number' && want > 0 ? want : undefined;
        if (got !== wantN)
          err(`${at} level ${lvl}: ${r.card} gives ${String(got)} uses but the ${r.label} column says ${String(want)}`);
      }
    }
  }
  for (const id of CLASS_IDS) if (!classIds.has(id)) err(`class "${id}" is missing`);
  for (const s of data.subclasses as Obj[])
    if (!(data.classes as Obj[]).some((c) => Array.isArray(c.subclasses) && c.subclasses.includes(s.id)))
      err(`subclass ${String(s.id)}: no class lists it`);

  const speciesIds = new Set<string>();
  for (const s of data.species as unknown[]) {
    if (!isObj(s) || !isStr(s.id)) {
      err('species entries need an id');
      continue;
    }
    const at = `species ${s.id}`;
    if (speciesIds.has(s.id)) err(`${at}: duplicate id`);
    speciesIds.add(s.id);
    for (const k of ['name', 'creatureType', 'size']) if (!isStr(s[k])) err(`${at}: missing "${k}"`);
    if (!oneOf(SOURCES, s.source)) err(`${at}: invalid source`);
    if (!isStrList(s.tags)) err(`${at}: "tags" must be a list`);
    else if ((s.source === 'SRD 5.1 (2014)') !== s.tags.includes('2014'))
      err(`${at}: the "2014" tag must be present exactly on SRD 5.1 (2014) entries`);
    if (!isInt(s.speed) || s.speed <= 0) err(`${at}: bad speed`);
    if (!isStrList(s.traits) || s.traits.length === 0) err(`${at}: "traits" must list card ids`);
    else s.traits.forEach((id) => needCard(at, id));
    if (!Array.isArray(s.choices)) err(`${at}: "choices" must be an array`);
    else
      for (const ch of s.choices as unknown[]) {
        if (!isObj(ch) || !isStr(ch.name) || !isStrList(ch.options) || ch.options.length < 2)
          err(`${at}: choices need a name and at least two options`);
        else {
          needCard(`${at} choice ${ch.name}`, ch.card);
          if (isStrList(s.traits) && !s.traits.includes(ch.card as string))
            err(`${at}: choice card "${String(ch.card)}" is not one of its traits`);
          if (ch.detail !== undefined && typeof ch.detail !== 'boolean') err(`${at}: choice "detail" must be true or false`);
        }
      }
    // #64: spells a trait gives (Githzerai Psionics).
    if (s.spells !== undefined) {
      if (!Array.isArray(s.spells) || s.spells.length === 0) err(`${at}: "spells" must be a non-empty array`);
      else
        for (const sp of s.spells as unknown[]) {
          if (!isObj(sp) || !isStr(sp.spell) || !sp.spell.startsWith('spell-')) err(`${at}: spells need a spell id`);
          else if (!isInt(sp.level) || sp.level < 1 || sp.level > 20) err(`${at}: spell ${sp.spell} needs a level 1–20`);
          else if (sp.freeCast !== undefined && !oneOf(RECHARGES, sp.freeCast)) err(`${at}: spell ${sp.spell} has a bad "freeCast"`);
        }
      if (!isStrList(s.traits) || !s.traits.includes(s.spellsFrom as string)) err(`${at}: "spellsFrom" must be one of its traits`);
    }
  }
  for (const s of data.species as Obj[]) {
    if (isStr(s.replacedBy) && !speciesIds.has(s.replacedBy))
      err(`species ${String(s.id)}: "replacedBy" points to unknown species "${s.replacedBy}"`);
    if (s.hiddenByDefault !== undefined && typeof s.hiddenByDefault !== 'boolean')
      err(`species ${String(s.id)}: "hiddenByDefault" must be true or false`);
  }

  const bgIds = new Set<string>();
  for (const b of data.backgrounds as unknown[]) {
    if (!isObj(b) || !isStr(b.id)) {
      err('background entries need an id');
      continue;
    }
    const at = `background ${b.id}`;
    if (bgIds.has(b.id)) err(`${at}: duplicate id`);
    bgIds.add(b.id);
    for (const k of ['name', 'tool', 'equipment']) if (!isStr(b[k])) err(`${at}: missing "${k}"`);
    if (!oneOf(SOURCES, b.source)) err(`${at}: invalid source`);
    needCard(at, b.card);
    if (!Array.isArray(b.abilityScores) || b.abilityScores.length !== 3 ||
      !b.abilityScores.every((a) => oneOf(ABILITIES, a)))
      err(`${at}: "abilityScores" must list three abilities`);
    if (!isObj(b.feat)) err(`${at}: missing "feat"`);
    else needCard(`${at} feat`, b.feat.card);
    if (!isStrList(b.skills) || b.skills.length !== 2) err(`${at}: "skills" must list two skills`);
  }

  // #70: optional weapons table; each weapon's mastery property must have its card.
  if (data.weapons !== undefined) {
    if (!Array.isArray(data.weapons)) err('"weapons" must be an array');
    else {
      const weaponIds = new Set<string>();
      for (const w of data.weapons as unknown[]) {
        if (!isObj(w) || !isStr(w.id)) {
          err('weapon entries need an id');
          continue;
        }
        const at = `weapon ${w.id}`;
        if (weaponIds.has(w.id)) err(`${at}: duplicate id`);
        weaponIds.add(w.id);
        for (const k of ['name', 'damage', 'damageType']) if (!isStr(w[k])) err(`${at}: missing "${k}"`);
        if (!oneOf(['simple', 'martial'], w.category)) err(`${at}: "category" must be simple or martial`);
        if (!oneOf(['melee', 'ranged'], w.kind)) err(`${at}: "kind" must be melee or ranged`);
        if (!Array.isArray(w.properties) || !w.properties.every(isStr)) err(`${at}: "properties" must be a list of strings`);
        if (!oneOf(MASTERY_PROPERTIES, w.mastery)) err(`${at}: unknown mastery "${String(w.mastery)}"`);
        else needCard(at, masteryCardId(w.mastery as string));
      }
    }
  }
  return errors;
}
