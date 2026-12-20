import { describe, expect, it } from 'vitest';
import { PROJECT_FIREBASE_CONFIG, emulatorHost, isCompleteConfig, resolveFirebaseConfig } from './config';

describe('resolveFirebaseConfig', () => {
  it('uses the committed project, without analytics', () => {
    const c = resolveFirebaseConfig({});
    expect(c?.projectId).toBe('dnd-cheetsheet');
    expect(c).not.toHaveProperty('measurementId');
  });
  it('build-time VITE_FIREBASE_* variables win over the committed project', () => {
    const c = resolveFirebaseConfig({
      VITE_FIREBASE_API_KEY: 'k',
      VITE_FIREBASE_AUTH_DOMAIN: 'x.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'x',
      VITE_FIREBASE_APP_ID: '1:2:web:3',
    });
    expect(c?.projectId).toBe('x');
  });
  it('incomplete variables are ignored', () => {
    expect(resolveFirebaseConfig({ VITE_FIREBASE_PROJECT_ID: 'x' })?.projectId).toBe('dnd-cheetsheet');
  });
  it('no config → party play off', () => {
    expect(resolveFirebaseConfig({}, null)).toBeNull();
    expect(resolveFirebaseConfig({}, { ...PROJECT_FIREBASE_CONFIG, apiKey: '' })).toBeNull();
  });
  it('VITE_PARTY=off turns it off', () => {
    expect(resolveFirebaseConfig({ VITE_PARTY: 'off' })).toBeNull();
    expect(resolveFirebaseConfig({ VITE_PARTY: 'OFF' })).toBeNull();
  });
  it('isCompleteConfig', () => {
    expect(isCompleteConfig(PROJECT_FIREBASE_CONFIG)).toBe(true);
    expect(isCompleteConfig({ projectId: 'x' })).toBe(false);
    expect(isCompleteConfig(null)).toBe(false);
  });
  it('emulatorHost', () => {
    expect(emulatorHost({})).toBeNull();
    expect(emulatorHost({ VITE_FIREBASE_EMULATOR: '127.0.0.1:8081' })).toEqual({ host: '127.0.0.1', firestorePort: 8081, authPort: 9099 });
  });
});
