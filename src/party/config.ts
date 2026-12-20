// Firebase project for party play (ideas/firebase-live-sync.md, F2).
// This web config is public by design: it only names the project. What protects the data is
// firestore.rules (tested in rules.emulator-test.ts) and Anonymous sign-in. Never put a
// service-account key here. measurementId is left out on purpose: the app collects no analytics.
//
// Turning party play off: build with VITE_PARTY=off (or empty this object). With no config,
// no party feature is shown and the Firebase SDK is never loaded.
// Another project: set VITE_FIREBASE_API_KEY, _AUTH_DOMAIN, _PROJECT_ID, _APP_ID (and
// optionally _STORAGE_BUCKET, _MESSAGING_SENDER_ID) at build time.
import type { FirebaseOptions } from 'firebase/app';

export const PROJECT_FIREBASE_CONFIG: Readonly<FirebaseOptions> = Object.freeze({
  apiKey: 'AIzaSyACLCn3cqgEcsKGuk42AWDd3TKfSuAEWwc',
  authDomain: 'dnd-cheetsheet.firebaseapp.com',
  projectId: 'dnd-cheetsheet',
  storageBucket: 'dnd-cheetsheet.firebasestorage.app',
  messagingSenderId: '397541981391',
  appId: '1:397541981391:web:a7309a208cde072a1bcbba',
});

type Env = Record<string, string | boolean | undefined>;

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** True when a config has everything Auth and Firestore need. */
export function isCompleteConfig(c: FirebaseOptions | null | undefined): c is FirebaseOptions {
  return !!(c && str(c.apiKey) && str(c.projectId) && str(c.appId) && str(c.authDomain));
}

/**
 * The config to use, or null when party play is off. Build-time VITE_FIREBASE_* variables win
 * over the committed project; VITE_PARTY=off turns it all off.
 */
export function resolveFirebaseConfig(env: Env, committed: FirebaseOptions | null = PROJECT_FIREBASE_CONFIG): FirebaseOptions | null {
  if (str(env.VITE_PARTY)?.toLowerCase() === 'off') return null;
  const fromEnv: FirebaseOptions = {
    apiKey: str(env.VITE_FIREBASE_API_KEY),
    authDomain: str(env.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: str(env.VITE_FIREBASE_PROJECT_ID),
    storageBucket: str(env.VITE_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: str(env.VITE_FIREBASE_MESSAGING_SENDER_ID),
    appId: str(env.VITE_FIREBASE_APP_ID),
  };
  if (isCompleteConfig(fromEnv)) return fromEnv;
  return isCompleteConfig(committed) ? { ...committed } : null;
}

/** "host:port" of a local Firestore emulator (development only), from VITE_FIREBASE_EMULATOR. */
export function emulatorHost(env: Env): { host: string; firestorePort: number; authPort: number } | null {
  const v = str(env.VITE_FIREBASE_EMULATOR);
  if (!v) return null;
  const [host, port] = v.split(':');
  return { host: host || '127.0.0.1', firestorePort: Number(port) || 8080, authPort: 9099 };
}

export const firebaseConfig = resolveFirebaseConfig(import.meta.env);

/** Whether party features exist in this build. False → the app is exactly as without Firebase. */
export const partyEnabled = firebaseConfig !== null;
