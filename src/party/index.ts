// The only party module the rest of the app imports eagerly. It holds no Firebase code:
// loadParty() fetches the SDK (a separate chunk) the first time a party feature is used.
import { emulatorHost, firebaseConfig, partyEnabled } from './config';

export { partyEnabled };

export type PartyApi = typeof import('./api');
export type { Firestore } from 'firebase/firestore';

export interface PartyClient {
  db: import('firebase/firestore').Firestore;
  /** This device's anonymous uid. */
  uid: string;
  api: PartyApi;
}

type Loaded = { session: typeof import('./session'); api: PartyApi; connection: import('./session').Connection };
let loaded: Promise<Loaded> | null = null;
let client: Promise<PartyClient> | null = null;

/**
 * Loads Firebase, signs this device in anonymously (first use only; kept afterwards) and
 * returns the Firestore instance, uid and the party API. Rejects when party play is off, and
 * when sign-in fails (no signal, Anonymous sign-in turned off); calling again retries.
 */
export function loadParty(): Promise<PartyClient> {
  if (!firebaseConfig) return Promise.reject(new Error('Party play is not set up in this version of the app.'));
  const config = firebaseConfig;
  loaded ??= Promise.all([import('./session'), import('./api')]).then(([session, api]) => ({
    session,
    api,
    connection: session.connect(config, emulatorHost(import.meta.env)),
  }));
  loaded.catch(() => {
    loaded = null; // chunk failed to download: try again next time
  });
  client ??= loaded.then(async ({ session, api, connection }) => ({
    db: connection.db,
    uid: await session.signIn(connection.auth),
    api,
  }));
  client.catch(() => {
    client = null;
  });
  return client;
}
