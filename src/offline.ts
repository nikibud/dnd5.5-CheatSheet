import { useEffect, useState } from 'preact/hooks';

export type OfflineStatus = 'checking' | 'ready' | 'unsupported';

/** Whether the service worker has precached the app (so it will open with no network). */
export function useOfflineReady(): OfflineStatus {
  const [status, setStatus] = useState<OfflineStatus>(() =>
    'serviceWorker' in navigator ? 'checking' : 'unsupported',
  );
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let alive = true;
    navigator.serviceWorker.ready.then(() => alive && setStatus('ready'));
    return () => {
      alive = false;
    };
  }, []);
  return status;
}

/** Tracks navigator.onLine (airplane mode, no signal). */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}
