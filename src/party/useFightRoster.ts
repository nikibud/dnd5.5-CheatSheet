// #38 (F9) The DM's phone keeps the fight's order in step with the table: a character who was
// removed (#36's Remove player), left or was deleted drops out of the order, and one who joined
// mid-fight is added at the end until the DM changes the order (model.rosterFight). It acts only
// on the server's member list (an offline cache may miss a recent joiner), and only on a DM's
// phone (players can't write the order). Two DM phones writing the same change is harmless: the
// second write is identical (a no-op) or refused because the turn moved (api.nextTurn).
import { useEffect } from 'preact/hooks';
import type { PartyClient } from './index';
import { rosterFight, type Fight } from './model';
import type { Seat } from './tableModel';

export function useFightRoster(client: PartyClient, partyId: string, fight: Fight | null, confirmedMembers: Seat[] | null) {
  const ids = confirmedMembers?.map((s) => s.id).join('\n') ?? null;
  const key = fight && ids !== null && rosterFight(fight, ids ? ids.split('\n') : []) ? `${fight.turn}|${ids}` : null;
  useEffect(() => {
    if (!key || !fight || ids === null) return;
    client.api.syncRoster(client.db, partyId, fight, ids ? ids.split('\n') : []).catch(() => undefined);
  }, [key]);
}
