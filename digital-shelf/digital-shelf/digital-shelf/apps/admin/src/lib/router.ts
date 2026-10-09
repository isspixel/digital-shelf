import { useEffect, useState } from 'react';

export type Route =
  | 'overview' | 'companies' | 'products' | 'shelves' | 'displays' | 'pricing'
  | 'promotions' | 'monitoring' | 'activity' | 'team' | 'settings';

export const ROUTES: { id: Route; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'companies', label: 'Companies & Stores' },
  { id: 'products', label: 'Product Catalog' },
  { id: 'shelves', label: 'Shelf Management' },
  { id: 'displays', label: 'Display Management' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'promotions', label: 'Promotions' },
  { id: 'monitoring', label: 'Live Monitoring' },
  { id: 'activity', label: 'Activity Logs' },
  { id: 'team', label: 'Team & Permissions' },
  { id: 'settings', label: 'Settings' },
];

/** Parses "#/route?k=v" into the route and query params. Hash routing works on any static host. */
export function parseHash(hash: string): { route: Route; params: URLSearchParams } {
  const raw = hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const found = ROUTES.find((r) => r.id === path);
  return { route: found ? found.id : 'overview', params: new URLSearchParams(query) };
}

export function useRoute(): { route: Route; params: URLSearchParams } {
  const [state, setState] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setState(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return state;
}

export function navigate(path: string): void {
  window.location.hash = `#/${path}`;
}
