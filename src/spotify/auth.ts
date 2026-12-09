/**
 * Spotify sign-in with Authorization Code + PKCE — the flow for apps that
 * cannot keep a client secret (PRD §10: "OAuth uses PKCE, no client secret").
 * Redirect URIs must be HTTPS, or a loopback IP (http://127.0.0.1:PORT) for
 * local development; "localhost" is not accepted by Spotify.
 */
import { openSpotifyLogin } from '../desktop/bridge';
import { loadRaw, save } from '../platform/storage';

const AUTHORIZE = 'https://accounts.spotify.com/authorize';
const TOKEN = 'https://accounts.spotify.com/api/token';

export const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'user-read-recently-played',
  'user-library-read',
  'user-library-modify',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-follow-read',
  // Web Playback SDK: still plays the audio itself (no Spotify app needed).
  'streaming',
  'user-read-email',
  'user-read-private',
];

interface Tokens {
  access: string;
  refresh: string;
  expiresAt: number;
  /** Space-separated scopes Spotify granted (absent on tokens saved by older builds). */
  scope?: string;
}

/**
 * still's own Spotify app, set at build time (VITE_SPOTIFY_CLIENT_ID). With it,
 * connecting is one tap. A Client ID is public (PKCE uses no secret); who may
 * sign in is the allowlist in that app's Spotify dashboard.
 */
export const BUILT_IN_CLIENT_ID: string = (import.meta.env.VITE_SPOTIFY_CLIENT_ID ?? '').trim();

/** A Client ID pasted in Settings for the person's own Spotify app; '' when unset. */
export function getOwnClientId(): string {
  return loadRaw<string>('spotify.clientId', '');
}

/** True when a pasted Client ID points at a different app than still's own. */
export function usesOwnApp(): boolean {
  const own = getOwnClientId();
  return !!own && own !== BUILT_IN_CLIENT_ID;
}

/** A pasted Client ID wins, so sign-ins made with one keep refreshing. */
export function getClientId(): string {
  return getOwnClientId() || BUILT_IN_CLIENT_ID;
}

export function setClientId(id: string): void {
  save('spotify.clientId', id.trim());
}

/**
 * still's registered redirect URI. The Windows app signs in through it too: a
 * Rust sign-in window catches the redirect before it loads and hands the code
 * back, so the desktop app needs no redirect URI of its own.
 */
export const DESKTOP_REDIRECT = 'https://still-jet.vercel.app/';

/** The exact URI to register in the Spotify dashboard. */
export function redirectUri(): string {
  if (__STILL_DESKTOP__) return DESKTOP_REDIRECT;
  const { protocol, hostname, port, pathname } = window.location;
  const host = hostname === 'localhost' ? '127.0.0.1' : hostname;
  return `${protocol}//${host}${port ? `:${port}` : ''}${pathname.replace(/index\.html$/, '')}`;
}

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

function randomString(len = 64): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return b64url(bytes).slice(0, len);
}

export async function startLogin(): Promise<void> {
  const clientId = getClientId();
  if (!clientId) throw new Error('Add your Spotify Client ID first.');
  // Spotify rejects "localhost": bounce to the loopback IP before signing in.
  if (!__STILL_DESKTOP__ && window.location.hostname === 'localhost') {
    window.location.replace(window.location.href.replace('//localhost', '//127.0.0.1'));
    return;
  }
  const verifier = randomString(64);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = randomString(16);
  try {
    sessionStorage.setItem('still.pkce', JSON.stringify({ verifier, state }));
  } catch {
    /* private mode: the exchange will fail and explain itself */
  }
  const q = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    scope: SCOPES.join(' '),
    state,
  });
  // Desktop: this window stays put; the result comes back as an event (finishSignIn).
  if (__STILL_DESKTOP__) return openSpotifyLogin(`${AUTHORIZE}?${q}`);
  window.location.assign(`${AUTHORIZE}?${q}`);
}

function storeTokens(json: { access_token: string; refresh_token?: string; expires_in: number; scope?: string }, prevRefresh = ''): Tokens {
  const t: Tokens = { access: json.access_token, refresh: json.refresh_token ?? prevRefresh, expiresAt: Date.now() + (json.expires_in - 60) * 1000, scope: json.scope };
  save('spotify.tokens', t);
  return t;
}

/** Finish sign-in if this page load is Spotify's redirect. Returns an error message, or null. */
export async function handleRedirect(): Promise<string | null> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  if (!code && !error) return null;
  window.history.replaceState(null, '', url.pathname + url.hash);
  return finishSignIn(code, url.searchParams.get('state'), error);
}

/**
 * Exchange Spotify's code for tokens. On the web the code arrives in this page's
 * URL; in the Windows app, from the Rust sign-in window. Returns an error message, or null.
 */
export async function finishSignIn(code: string | null, state: string | null, error: string | null): Promise<string | null> {
  if (error) return error === 'access_denied' ? 'Spotify sign-in was cancelled.' : `Spotify sign-in failed (${error}).`;
  let saved: { verifier: string; state: string } | null = null;
  try {
    saved = JSON.parse(sessionStorage.getItem('still.pkce') ?? 'null');
    sessionStorage.removeItem('still.pkce');
  } catch {
    saved = null;
  }
  if (!code || !saved || saved.state !== state) return 'Sign-in could not be verified. Please try again.';
  const res = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), client_id: getClientId(), code_verifier: saved.verifier }),
  });
  if (!res.ok) return `Spotify did not accept the sign-in (${res.status}). Check the redirect URI in your Spotify app settings.`;
  const tokens = storeTokens(await res.json());
  // A Development Mode app lets anyone through the sign-in page, then answers
  // 403 for accounts missing from its user list. Check once, here, so the
  // person gets a clear reason instead of an empty library.
  const me = await fetch('https://api.spotify.com/v1/me', { headers: { Authorization: `Bearer ${tokens.access}` } }).catch(() => null);
  if (me?.status === 403) {
    logout();
    return NOT_ON_LIST;
  }
  return null;
}

export const NOT_ON_LIST =
  'Spotify didn’t let this account in yet. still is invite-only for now: ask the person who shared it to add your Spotify email, then connect again.';

let refreshing: Promise<Tokens | null> | null = null;

async function refresh(t: Tokens): Promise<Tokens | null> {
  const res = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: getClientId() }),
  });
  if (!res.ok) {
    logout();
    return null;
  }
  const json = await res.json();
  return storeTokens({ ...json, scope: json.scope ?? t.scope }, t.refresh);
}

/** A valid access token, refreshing when needed; null when signed out. */
export async function accessToken(force = false): Promise<string | null> {
  const t = loadRaw<Tokens | null>('spotify.tokens', null);
  if (!t?.access) return null;
  if (!force && Date.now() < t.expiresAt) return t.access;
  refreshing ??= refresh(t).finally(() => {
    refreshing = null;
  });
  return (await refreshing)?.access ?? null;
}

/** False when the saved sign-in is known to predate in-app playback (no `streaming` scope). */
export function canStream(): boolean {
  const scope = loadRaw<Tokens | null>('spotify.tokens', null)?.scope;
  return scope === undefined || scope.split(' ').includes('streaming');
}

export function isSignedIn(): boolean {
  return !!loadRaw<Tokens | null>('spotify.tokens', null)?.refresh;
}

export function logout(): void {
  save('spotify.tokens', null);
}
