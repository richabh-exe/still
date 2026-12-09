import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('sessionStorage', memoryStorage());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('Client ID', () => {
  it('uses still’s built-in app unless the person pasted their own', async () => {
    vi.stubEnv('VITE_SPOTIFY_CLIENT_ID', 'built-in-id');
    const auth = await import('./auth');
    expect(auth.getClientId()).toBe('built-in-id');
    expect(auth.usesOwnApp()).toBe(false);
    auth.setClientId('  mine  ');
    expect(auth.getClientId()).toBe('mine');
    expect(auth.usesOwnApp()).toBe(true);
    auth.setClientId('built-in-id');
    expect(auth.usesOwnApp()).toBe(false);
  });
});

describe('Spotify redirect', () => {
  beforeEach(() => {
    const url = new URL('https://still.example/?code=abc&state=s1');
    vi.stubGlobal('window', {
      location: { href: url.href, protocol: url.protocol, hostname: url.hostname, port: '', pathname: '/', hash: '' },
      history: { replaceState: vi.fn() },
    });
    sessionStorage.setItem('still.pkce', JSON.stringify({ verifier: 'v', state: 's1' }));
  });

  const tokens = () => new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 3600, scope: 'streaming' }));

  it('signs in when Spotify lets the account through', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(tokens()).mockResolvedValueOnce(new Response('{}')));
    const auth = await import('./auth');
    expect(await auth.handleRedirect()).toBeNull();
    expect(auth.isSignedIn()).toBe(true);
  });

  it('explains and signs out when the account is not on the app’s user list', async () => {
    const refused = { error: { status: 403, message: 'Check settings on developer.spotify.com/dashboard, the user may not be registered.' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(tokens()).mockResolvedValueOnce(new Response(JSON.stringify(refused), { status: 403 })));
    const auth = await import('./auth');
    expect(await auth.handleRedirect()).toBe(auth.NOT_ON_LIST);
    expect(auth.isSignedIn()).toBe(false);
  });

  it('still signs in when the account check cannot reach Spotify', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(tokens()).mockRejectedValueOnce(new TypeError('offline')));
    const auth = await import('./auth');
    expect(await auth.handleRedirect()).toBeNull();
    expect(auth.isSignedIn()).toBe(true);
  });
});
