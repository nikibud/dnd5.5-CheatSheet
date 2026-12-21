// State of the HP block on the character page (#30): applies the pure rules from hp.ts to the
// live record, saves each change (updateHealth, one write after another so the last tap wins)
// and reports it in the page's toast with Undo (shared with the use counters, useTracker).
import { useRef, useState } from 'preact/hooks';
import type { CharacterRecord } from './schema.ts';
import type { RecordChange } from './useLiveRecord.ts';
import type { Tracker } from './useTracker.ts';
import { updateHealth } from './store.ts';
import * as H from './hp.ts';
import type { ConditionId, DeathSaves, Health } from './hp.ts';

export interface HealthControls {
  health: Health;
  /** #61: HP maximum bonus from feats (Tough, Boon of Fortitude), added to what the player types. */
  featHp: { name: string; hp: number }[];
  /** Set the max HP as typed by the player, without the feat bonus (featHp is added). */
  setMaxHp: (max: number) => void;
  damage: (amount: number) => void;
  heal: (amount: number) => void;
  addTempHp: (amount: number) => void;
  clearTempHp: () => void;
  /**
   * Wild Shape (2024): Temporary HP equal to the Druid level (×3 for Circle of the Moon). Saves
   * without a toast and returns the line for the Use toast plus its undo.
   */
  wildShapeTempHp: (amount: number) => { message: string; undo: () => void };
  setDeathSaves: (kind: keyof DeathSaves, count: number) => void;
  toggleCondition: (id: ConditionId) => void;
  setExhaustion: (level: number) => void;
  /** For useTracker's Long Rest: applies the HP part and returns its undo. */
  longRest: () => { changed: boolean; undo: () => void };
  saveError: string | null;
}

type Notify = Tracker['notify'];

const hpNow = (h: Health) => `${h.hp}/${h.maxHp} HP`;

export function useHealth(record: CharacterRecord, update: (change: RecordChange) => void, notifyRef: { current: Notify | undefined }): HealthControls {
  const health = H.readHealth(record);
  const current = useRef(health);
  current.current = health;
  const saving = useRef<Promise<void>>(Promise.resolve());
  const [saveError, setSaveError] = useState<string | null>(null);
  const id = record.id;

  const commit = (next: Health) => {
    current.current = next;
    update((r) => ({ ...r, health: next }));
    saving.current = saving.current
      .then(() => updateHealth(id, next))
      .then(
        () => setSaveError(null),
        (err: unknown) => setSaveError(`Could not save HP: ${err instanceof Error ? err.message : String(err)}`),
      );
  };
  const notify: Notify = (kind, message, undo) => notifyRef.current?.(kind, message, undo);
  /** Commit `next` and say so, with Undo back to what was there before. */
  const change = (next: Health, message: string) => {
    const before = current.current;
    commit(next);
    notify('done', message, () => commit(before));
  };

  const featHp = H.featHpParts(record);
  const bonus = featHp.reduce((n, p) => n + p.hp, 0);
  return {
    health,
    featHp,
    setMaxHp(max) {
      const next = H.setBaseMaxHp(current.current, max, bonus);
      change(next, `Max HP set to ${next.maxHp}${bonus ? ` (${max} + ${bonus} from ${featHp.map((p) => p.name).join(' and ')})` : ''}. ${hpNow(next)}.`);
    },
    damage(amount) {
      const res = H.damage(current.current, amount);
      if (res.fromTemp + res.fromHp + res.failuresAdded === 0 && !res.instantDeath) {
        notify('hint', 'Type how much damage you took first.');
        return;
      }
      const h = res.health;
      const parts = [`Took ${amount} damage${res.fromTemp ? ` (${res.fromTemp} from temporary HP)` : ''}. ${hpNow(h)}.`];
      if (res.instantDeath) parts.push('Massive damage: what was left after 0 HP is at least your max HP, so your character dies.');
      else if (res.failuresAdded) parts.push(`Damage at 0 HP: ${res.failuresAdded === 1 ? '1 death save failure' : `${res.failuresAdded} death save failures`}.`);
      else if (h.hp === 0 && current.current.hp > 0) parts.push('Down to 0 HP: you are Unconscious and make Death Saving Throws.');
      change(h, parts.join(' '));
    },
    heal(amount) {
      const before = current.current;
      if (before.hp >= (before.maxHp ?? 0)) {
        notify('hint', 'Already at full HP.');
        return;
      }
      const res = H.heal(before, amount);
      if (!res.healed) {
        notify('hint', 'Type how many HP you regain first.');
        return;
      }
      change(res.health, `Healed ${res.healed}. ${hpNow(res.health)}.${before.hp === 0 ? ' Death saves cleared.' : ''}`);
    },
    addTempHp(amount) {
      const before = current.current;
      const res = H.addTempHp(before, amount);
      if (!res.changed) {
        notify('hint', amount > 0 ? `Temporary HP don’t add up: you keep the higher amount (${before.tempHp}).` : 'Type how many temporary HP you get first.');
        return;
      }
      change(res.health, `Temporary HP: ${res.health.tempHp}.${before.tempHp ? ` They replace your ${before.tempHp} (they don’t add up).` : ''}`);
    },
    wildShapeTempHp(amount) {
      const before = current.current;
      const res = H.addTempHp(before, amount);
      if (!res.changed) return { message: `You keep your ${before.tempHp} temporary HP (Wild Shape gives ${amount}; they don’t add up).`, undo: () => undefined };
      commit(res.health);
      return { message: `Wild Shape: ${amount} temporary HP.`, undo: () => commit(before) };
    },
    clearTempHp() {
      if (current.current.tempHp) change(H.setTempHp(current.current, 0), 'Temporary HP removed.');
    },
    setDeathSaves(kind, count) {
      const next = H.setDeathSaves(current.current, kind, count);
      const s = next.deathSaves;
      const what = kind === 'successes' ? `${s.successes} of 3 successes` : `${s.failures} of 3 failures`;
      const end = s.failures >= 3 ? ' Your character dies.' : s.successes >= 3 ? ' You are Stable.' : '';
      change(next, `Death saves: ${what}.${end}`);
    },
    toggleCondition(cid) {
      const on = !current.current.conditions.includes(cid);
      change(H.setCondition(current.current, cid, on), `${H.conditionInfo(cid).name} ${on ? 'added' : 'removed'}.`);
    },
    setExhaustion(level) {
      const next = H.setExhaustion(current.current, level);
      if (next.exhaustion === current.current.exhaustion) return;
      change(next, next.exhaustion ? `Exhaustion level ${next.exhaustion}.${next.exhaustion >= H.MAX_EXHAUSTION ? ' At level 6 your character dies.' : ''}` : 'Exhaustion removed.');
    },
    longRest() {
      const before = current.current;
      const next = H.longRestHealth(before);
      const changed = !H.sameHealth(before, next);
      if (changed) commit(next);
      return { changed, undo: () => changed && commit(before) };
    },
    saveError,
  };
}
