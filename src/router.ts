import { useEffect, useState } from 'preact/hooks';

/**
 * Hash-based routes (#/library, #/about …). GitHub Pages has no SPA fallback for
 * deep links, and hash URLs always load index.html, online or offline.
 */
export const routes = ['home', 'library', 'new', 'about', 'cards-preview', 'character', 'settings', 'parties', 'party'] as const;
export type Route = (typeof routes)[number];

export function parseHash(hash: string): Route {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return (routes as readonly string[]).includes(name) ? (name as Route) : 'home';
}

export function href(route: Route): string {
  return route === 'home' ? '#/' : `#/${route}`;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
