// #38 (F9) On the player's own character page, during a fight: the round and whether it is this
// character's turn, with **End my turn** on their turn. Fed by PartyJoinPanel's existing party
// listener (no extra listener). The page has no other members' names, so other turns are
// described by their number in the order.
import { DM_SPOT, currentTurnId, type Fight } from './model';
import './fight.css';

export interface TurnNoticeProps {
  fight: Fight | null;
  characterId: string;
  /** Moves the turn on (api.nextTurn with this fight); refused quietly if the turn already moved. */
  onEndTurn: (seen: Fight) => void;
}

export function TurnNotice({ fight, characterId, onEndTurn }: TurnNoticeProps) {
  if (!fight) return null;
  const current = currentTurnId(fight);
  const mine = fight.order.find((e) => e.id === characterId);
  const now = fight.order[fight.currentIndex];
  const myTurn = current === characterId;
  let words: string;
  if (myTurn) words = 'Your turn!';
  else if (current === DM_SPOT) words = `DM’s turn (number ${now.position}).`;
  else words = `Number ${now?.position ?? '?'} is playing.`;
  return (
    <div class={`fight-notice${myTurn ? ' fight-notice--mine' : ''}`}>
      <p class="fight-notice-head">
        <span aria-hidden="true">⚔️ </span>
        <strong>Fight</strong> · Round {fight.round}
        {mine && <> · you&rsquo;re number {mine.position}</>}
        {!mine && <> · you join the order soon</>}
      </p>
      <p class="fight-notice-now" role="status">
        {words}
      </p>
      {myTurn && (
        <button type="button" class="btn btn-primary fight-end-turn" onClick={() => onEndTurn(fight)}>
          End my turn
        </button>
      )}
    </div>
  );
}
