// The DM's area in a card's details on the party table (#35). Only rendered for a DM of the
// party (PartyScreen passes it to the table only when isDm). #36 (F7) fills it with damage,
// healing, temp HP, conditions, Exhaustion, slots, uses and "Remove from party"; it gets
// everything it needs here: the party, the character's id, its live numbers and the client.
import type { MemberDoc } from './model';
import type { PartyClient } from './index';

export interface DmControlsProps {
  partyId: string;
  characterId: string;
  member: MemberDoc;
  client: PartyClient;
}

export function DmControls({ member }: DmControlsProps) {
  return (
    <section class="ptable-dm" aria-labelledby="ptable-dm-heading" data-dm-controls>
      <h3 id="ptable-dm-heading">DM tools</h3>
      <p class="muted">
        Only you see this. Damage, healing and conditions for {member.name} will be changed here (coming next).
      </p>
    </section>
  );
}
