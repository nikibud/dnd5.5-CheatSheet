// Loads Firebase and signs in (loadParty) when a party screen opens; retries when signal returns.
import { useEffect, useState } from 'preact/hooks';
import { loadParty, partyEnabled, type PartyClient } from './index';

export type ClientState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'ready'; client: PartyClient }
  | { status: 'error'; error: unknown };

export function usePartyClient(): ClientState & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ClientState>(() => (partyEnabled ? { status: 'loading' } : { status: 'off' }));

  useEffect(() => {
    if (!partyEnabled) return;
    let alive = true;
    setState((s) => (s.status === 'ready' ? s : { status: 'loading' }));
    loadParty().then(
      (client) => alive && setState({ status: 'ready', client }),
      (error: unknown) => alive && setState({ status: 'error', error }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  // First use with no signal: try again by itself once the phone is back online.
  useEffect(() => {
    if (state.status !== 'error') return;
    const again = () => setAttempt((a) => a + 1);
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [state.status]);

  return { ...state, retry: () => setAttempt((a) => a + 1) };
}
