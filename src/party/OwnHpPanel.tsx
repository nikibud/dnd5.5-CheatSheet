// #35 (user requests on PR 45): the player changes their own HP from the party table, right on
// their own (big) card. Same PIN rule as the character page (F4: "on their character page, unlocked
// with its PIN"): the controls show only while the character is unlocked in this session (it
// is, when the player came here with the page's "Party table" button); otherwise a small link to
// unlock it on its page. Writes go through tableWrite.ts (the card online, then the phone's record).
import { useEffect, useState } from 'preact/hooks';
import { getCharacter } from '../character/store.ts';
import { isUnlocked } from '../character/lock.ts';
import { characterHref } from '../character/links';
import type { PartyClient } from './index';
import { cleanNumbers } from './model.ts';
import { memberHealth, type Seat } from './tableModel.ts';
import { numbersWithHealth } from './hpActions.ts';
import { writeTableNumbers } from './tableWrite.ts';
import { HpControls } from './HpControls';

type Access = 'loading' | 'ok' | 'locked' | 'elsewhere';

/** Whether this phone may change the character at the table: on this phone, in this party, unlocked. */
async function accessFor(characterId: string, partyId: string): Promise<Access> {
  const r = await getCharacter(characterId).catch(() => undefined);
  if (!r || r.party?.partyId !== partyId) return 'elsewhere';
  return isUnlocked(characterId) ? 'ok' : 'locked';
}

export function OwnHpPanel({ seat, partyId, client }: { seat: Seat; partyId: string; client: PartyClient }) {
  const [access, setAccess] = useState<Access>('loading');
  useEffect(() => {
    let alive = true;
    void accessFor(seat.id, partyId).then((a) => alive && setAccess(a));
    return () => {
      alive = false;
    };
  }, [seat.id, partyId]);

  if (access === 'loading') return null;
  if (access === 'elsewhere') {
    return <p class="ptable-own-note">Not on this phone: HP can&rsquo;t be changed here.</p>;
  }
  if (access === 'locked') {
    return (
      <p class="ptable-own-locked">
        <span aria-hidden="true">🔒 </span>
        <a href={characterHref(seat.id)} aria-label={`Unlock ${seat.member.name} on its page to change HP`}>
          Unlock on its page to change HP
        </a>
      </p>
    );
  }
  const health = memberHealth(seat.member);
  return (
    <HpControls
      health={health}
      idPrefix={`own-${seat.id}`}
      onChange={(next, before) => {
        const now = cleanNumbers(seat.member);
        return writeTableNumbers(client, partyId, seat.id, numbersWithHealth(now, before), numbersWithHealth(now, next), { own: true });
      }}
    />
  );
}
