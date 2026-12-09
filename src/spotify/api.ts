/**
 * Thin Spotify Web API client for a Development Mode app (Feb 2026 rules):
 * search returns at most 10 per type; playlist items only for playlists the
 * user owns or collaborates on; saving uses the generic /me/library endpoints.
 */
import type { Track } from '../core/types';
import { accessToken } from './auth';

const BASE = 'https://api.spotify.com/v1';

export class SpotifyError extends Error {
  readonly status: number;
  readonly reason: string;
  constructor(status: number, reason: string, message: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sp<T>(path: string, init: RequestInit = {}, attempt = 0): Promise<T | null> {
  const token = await accessToken(attempt > 0);
  if (!token) throw new SpotifyError(401, 'SIGNED_OUT', 'Not signed in to Spotify.');
  const res = await fetch(path.startsWith('http') ? path : BASE + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  });
  if (res.status === 401 && attempt === 0) return sp<T>(path, init, 1);
  if (res.status === 429 && attempt < 2) {
    const wait = Number(res.headers.get('Retry-After') ?? '1');
    await sleep(Math.min(10, Math.max(1, wait)) * 1000);
    return sp<T>(path, init, attempt + 1);
  }
  if (res.status === 204 || res.status === 202) return null;
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = json?.error ?? {};
    throw new SpotifyError(res.status, err.reason ?? '', err.message ?? `Spotify error ${res.status}`);
  }
  return json as T;
}

/* ───────────── API shapes (only the fields still uses) ───────────── */

export interface ApiImage { url: string; width?: number | null; height?: number | null }
export interface ApiArtist { id: string; name: string; uri: string; images?: ApiImage[]; genres?: string[] }
export interface ApiAlbum { id: string; name: string; uri: string; images: ApiImage[]; artists: ApiArtist[]; release_date?: string; total_tracks?: number; album_type?: string }
export interface ApiTrack { id: string; name: string; uri: string; duration_ms: number; artists: ApiArtist[]; album: ApiAlbum; type: 'track'; is_local?: boolean }
export interface ApiEpisode { id: string; name: string; uri: string; duration_ms: number; images: ApiImage[]; show: { name: string; images: ApiImage[] }; type: 'episode' }
export interface ApiPlaylist { id: string; name: string; uri: string; images: ApiImage[] | null; owner: { id: string; display_name?: string }; collaborative?: boolean; items?: { total: number }; tracks?: { total: number }; description?: string }
export interface Paging<T> { items: T[]; next: string | null; total: number }
export interface ApiPlayer {
  device?: { id: string; name: string; type: string; is_active: boolean };
  shuffle_state: boolean;
  repeat_state: 'off' | 'context' | 'track';
  progress_ms: number | null;
  is_playing: boolean;
  item: ApiTrack | ApiEpisode | null;
  context?: { uri: string } | null;
}
export interface ApiDevice { id: string; name: string; type: string; is_active: boolean; is_restricted: boolean }

/** Pick a reasonably small image (≥ minPx) from Spotify's list. */
export function pickImage(images: ApiImage[] | null | undefined, minPx = 300): string | undefined {
  if (!images?.length) return undefined;
  const sorted = [...images].sort((a, b) => (a.width ?? 640) - (b.width ?? 640));
  return (sorted.find((i) => (i.width ?? 640) >= minPx) ?? sorted[sorted.length - 1])!.url;
}

export function toTrack(t: ApiTrack | ApiEpisode): Track {
  if (t.type === 'episode') {
    return { uri: t.uri, name: t.name, artist: t.show.name, album: t.show.name, durationMs: t.duration_ms, imageUrl: pickImage(t.images ?? t.show.images, 600), isEpisode: true };
  }
  return {
    uri: t.uri,
    name: t.name,
    artist: t.artists.map((a) => a.name).join(', '),
    artists: t.artists.map((a) => ({ id: a.id, name: a.name })),
    album: t.album.name,
    albumUri: t.album.uri,
    durationMs: t.duration_ms,
    imageUrl: pickImage(t.album.images, 600),
    releaseYear: t.album.release_date ? Number(t.album.release_date.slice(0, 4)) : undefined,
  };
}

/** Follow `next` links up to a cap (personal libraries can be large). */
export async function all<T>(first: string, cap = 200): Promise<T[]> {
  const out: T[] = [];
  let url: string | null = first;
  while (url && out.length < cap) {
    const page: Paging<T> | null = await sp<Paging<T>>(url);
    if (!page) break;
    out.push(...page.items);
    url = page.next;
  }
  return out.slice(0, cap);
}
