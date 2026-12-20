// #35 (user request on PR 45): HP changes made at the party table, as pure functions. The same
// 2024 rules as the character page's HP block (#30, hp.ts): damage takes Temporary HP first and
// at 0 HP adds death save failures (massive damage kills), healing stops at the maximum and
// clears the death saves at 0 HP, Temporary HP don't stack. The messages match useHealth.ts.
// No Preact, no Firebase: the player's own card uses it now, the DM's tools (#36) can too.
import * as H from '../character/hp.ts';
import type { DeathSaves, Health } from '../character/hp.ts';
import type { MemberNumbers } from './model.ts';

export type HpAction = 'damage' | 'heal' | 'temp';

/** A change to make (`next`, with the message for the status line), or a hint when nothing changes. */
export type HpOutcome = { next: Health; message: string } | { hint: string };

const hpNow = (h: Health) => `${h.hp}/${h.maxHp} HP`;

/** Damage, Heal or Temp HP of `amount` (a whole number ≥ 1) on `h`. */
export function hpChange(h: Health, action: HpAction, amount: number): HpOutcome {
  if (h.maxHp === null) return { hint: 'Set the max HP on the character page first.' };
  if (action === 'damage') {
    const res = H.damage(h, amount);
    if (res.fromTemp + res.fromHp + res.failuresAdded === 0 && !res.instantDeath) {
      return { hint: h.deathSaves.failures >= 3 ? 'Already dead.' : 'Type how much damage first.' };
    }
    const next = res.health;
    const parts = [`Took ${amount} damage${res.fromTemp ? ` (${res.fromTemp} from temporary HP)` : ''}. ${hpNow(next)}.`];
    if (res.instantDeath) parts.push('Massive damage: what was left after 0 HP is at least the max HP, so the character dies.');
    else if (res.failuresAdded) parts.push(`Damage at 0 HP: ${res.failuresAdded === 1 ? '1 death save failure' : `${res.failuresAdded} death save failures`}.`);
    else if (next.hp === 0 && h.hp > 0) parts.push('Down to 0 HP: Unconscious, make Death Saving Throws.');
    return { next, message: parts.join(' ') };
  }
  if (action === 'heal') {
    if (h.hp >= h.maxHp) return { hint: 'Already at full HP.' };
    const res = H.heal(h, amount);
    if (!res.healed) return { hint: 'Type how many HP to regain first.' };
    return { next: res.health, message: `Healed ${res.healed}. ${hpNow(res.health)}.${h.hp === 0 ? ' Death saves cleared.' : ''}` };
  }
  const res = H.addTempHp(h, amount);
  if (!res.changed) {
    return { hint: amount > 0 ? `Temporary HP don’t add up: the higher amount (${h.tempHp}) stays.` : 'Type how many temporary HP first.' };
  }
  return { next: res.health, message: `Temporary HP: ${res.health.tempHp}.${h.tempHp ? ` They replace the ${h.tempHp} before (they don’t add up).` : ''}` };
}

/** Temporary HP back to 0. */
export function clearTemp(h: Health): HpOutcome {
  return h.tempHp ? { next: H.setTempHp(h, 0), message: 'Temporary HP removed.' } : { hint: 'No temporary HP.' };
}

/** A death save pip: the count of successes or failures. */
export function deathSaveChange(h: Health, kind: keyof DeathSaves, count: number): HpOutcome {
  const next = H.setDeathSaves(h, kind, count);
  const s = next.deathSaves;
  const what = kind === 'successes' ? `${s.successes} of 3 successes` : `${s.failures} of 3 failures`;
  const end = s.failures >= 3 ? ' The character dies.' : s.successes >= 3 ? ' Stable.' : '';
  return { next, message: `Death saves: ${what}.${end}` };
}

/** The numbers with `h` put back in (HP, temp HP, death saves, conditions, Exhaustion); slots and uses unchanged. */
export function numbersWithHealth(numbers: MemberNumbers, h: Health): MemberNumbers {
  return {
    ...numbers,
    hp: { current: h.hp, max: h.maxHp, temp: h.tempHp },
    deathSaves: { ...h.deathSaves },
    conditions: [...h.conditions],
    exhaustion: h.exhaustion,
  };
}
