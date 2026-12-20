// Starts Firebase for party play. Only ever loaded by loadParty() (index.ts) through a dynamic
// import, so none of this is in the first-load bundle and nothing signs in on app start.
import { initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  signInAnonymously,
  type Auth,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

export interface Connection {
  auth: Auth;
  db: Firestore;
}

export interface EmulatorHost {
  host: string;
  firestorePort: number;
  authPort: number;
}

/** Sets up the app, Auth and Firestore once. No sign-in yet. */
export function connect(config: FirebaseOptions, emulator: EmulatorHost | null): Connection {
  const app = initializeApp(config, 'party');
  // initializeAuth instead of getAuth: no popup/redirect code (anonymous sign-in only), and the
  // sign-in is kept in IndexedDB so the device stays the same "player" after a restart.
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  // Offline: the local cache lives in IndexedDB, so changes made with no signal survive an app
  // restart and sync later. Multi-tab, because the app can be open in a tab and as a PWA.
  let db: Firestore;
  try {
    db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch {
    db = initializeFirestore(app, { localCache: memoryLocalCache() });
  }
  if (emulator) {
    connectAuthEmulator(auth, `http://${emulator.host}:${emulator.authPort}`, { disableWarnings: true });
    connectFirestoreEmulator(db, emulator.host, emulator.firestorePort);
  }
  return { auth, db };
}

/** The anonymous uid of this device, signing in the first time it is needed. */
export async function signIn(auth: Auth): Promise<string> {
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser.uid;
  const cred = await signInAnonymously(auth);
  return cred.user.uid;
}
