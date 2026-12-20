// #34: a member's live numbers as one short line ("24/31 HP · Poisoned · 2 slots used"), for
// the party screen until #35's card table replaces its list. No Firebase here.
import { conditionInfo, type ConditionId } from '../character/hp.ts';
import { cleanNumbers, type MemberNumbers } from './model.ts';

export function numbersLine(member: MemberNumbers): string {
  const n = cleanNumbers(member);
  const parts = [n.hp.max === null ? 'HP not set' : `${n.hp.current}/${n.hp.max} HP`];
  if (n.hp.temp) parts.push(`+${n.hp.temp} temp`);
  if (n.hp.max !== null && n.hp.current === 0 && (n.deathSaves.successes || n.deathSaves.failures))
    parts.push(`death saves ${n.deathSaves.successes}✓ ${n.deathSaves.failures}✗`);
  for (const c of n.conditions) parts.push(conditionInfo(c as ConditionId).name);
  if (n.exhaustion) parts.push(`Exhaustion ${n.exhaustion}`);
  const slots = Object.values(n.slotsSpent).reduce((a, b) => a + (b ?? 0), 0);
  if (slots) parts.push(`${slots} ${slots === 1 ? 'slot' : 'slots'} used`);
  const uses = Object.values(n.resourcesSpent).reduce((a, b) => a + b, 0);
  if (uses) parts.push(`${uses} ${uses === 1 ? 'use' : 'uses'} spent`);
  return parts.join(' · ');
}
