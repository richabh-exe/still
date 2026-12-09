/**
 * LRCLIB client (FR-LY-01). Open API, no key. Personal use only — lyrics are
 * copyrighted; still never bundles or redistributes them.
 * Match rule: duration within ±2 s, prefer synced over plain. Fallbacks: search
 * without the album, then with a cleaned title.
 */
import type { Track } from './types';

export interface LrclibRecord {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration: number; // seconds
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

const BASE = 'https://lrclib.net/api';

/** Strip suffixes that break matching: "– Remastered 2011", "(feat. X)", "sped up"… */
export function cleanTitle(title: string): string {
  return title
    .replace(/\s*[([](feat\.?|ft\.?|with)\s[^)\]]*[)\]]/gi, '')
    .replace(/\s*[-–—]\s*(\d{4}\s*)?(remaster(ed)?|live|mono|stereo|radio edit|single version|edit|mix|version)\b.*$/i, '')
    .replace(/\s*[([](\d{4}\s*)?(remaster(ed)?|live|mono|stereo|radio edit|deluxe|bonus track)[^)\]]*[)\]]/gi, '')
    .replace(/\s*[([]?(sped up|slowed( \+ reverb)?|nightcore)[)\]]?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Pick the best record: duration within ±2 s, synced first, then plain/instrumental. */
export function pickMatch(records: readonly LrclibRecord[], durationMs: number): LrclibRecord | null {
  const target = durationMs / 1000;
  const close = records.filter((r) => Math.abs(r.duration - target) <= 2);
  return (
    close.find((r) => !!r.syncedLyrics) ??
    close.find((r) => r.instrumental) ??
    close.find((r) => !!r.plainLyrics) ??
    null
  );
}

export interface FetchOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

async function getJson<T>(url: string, o: FetchOptions): Promise<T | null> {
  const f = o.fetchImpl ?? fetch;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? 2000);
  const onAbort = () => ctl.abort();
  o.signal?.addEventListener('abort', onAbort);
  try {
    const res = await f(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener('abort', onAbort);
  }
}

/** Only track name, artist, album and duration leave the device (PRD privacy rule). */
export async function findLyrics(track: Pick<Track, 'name' | 'artist' | 'album' | 'durationMs'>, o: FetchOptions = {}): Promise<LrclibRecord | null> {
  const q = (params: Record<string, string>) => new URLSearchParams(params).toString();
  const exact = await getJson<LrclibRecord>(
    `${BASE}/get?${q({ track_name: track.name, artist_name: track.artist, album_name: track.album, duration: String(Math.round(track.durationMs / 1000)) })}`,
    o,
  );
  if (exact) {
    const m = pickMatch([exact], track.durationMs);
    if (m) return m;
  }
  for (const name of [track.name, cleanTitle(track.name)]) {
    const results = await getJson<LrclibRecord[]>(`${BASE}/search?${q({ track_name: name, artist_name: track.artist })}`, o);
    const m = results ? pickMatch(results, track.durationMs) : null;
    if (m) return m;
  }
  return null;
}
