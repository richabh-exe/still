import { useEffect, useState } from 'react';

/**
 * Hash routes so the Android back gesture and browser history just work:
 *   #/home  #/search  #/library  #/library/<folder>  #/item/<kind>/<id>  #/now
 */
export type Route =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'library' }
  | { name: 'folder'; folder: FolderId }
  | { name: 'item'; kind: 'album' | 'playlist' | 'artist'; id: string }
  | { name: 'now' };

export type FolderId = 'liked' | 'albums' | 'mine' | 'saved' | 'artists';

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  switch (parts[0]) {
    case 'search':
      return { name: 'search' };
    case 'library':
      return parts[1] ? { name: 'folder', folder: parts[1] as FolderId } : { name: 'library' };
    case 'item':
      return { name: 'item', kind: parts[1] as 'album' | 'playlist' | 'artist', id: parts.slice(2).join('/') };
    case 'now':
      return { name: 'now' };
    default:
      return { name: 'home' };
  }
}

export function href(r: Route): string {
  switch (r.name) {
    case 'folder':
      return `#/library/${r.folder}`;
    case 'item':
      return `#/item/${r.kind}/${encodeURIComponent(r.id)}`;
    default:
      return `#/${r.name}`;
  }
}

export function go(r: Route): void {
  window.location.hash = href(r);
}

let depth = 0;
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => depth++);

/** Leave a screen the way it was entered: back if we came from inside the app. */
export function back(fallback: Route = { name: 'home' }): void {
  if (depth > 0) {
    depth -= 2;
    window.history.back();
  } else go(fallback);
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parse(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

/** Top-level section for the navigation highlight. */
export function sectionOf(r: Route): 'home' | 'search' | 'library' {
  if (r.name === 'search') return 'search';
  if (r.name === 'library' || r.name === 'folder' || r.name === 'item') return 'library';
  return 'home';
}
