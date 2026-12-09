/**
 * Everything still learns about a real Spotify track, fetched in parallel and
 * cached for 30 days (PRD §06/§07):
 *  - artist genres (Spotify Web API) → tags such as "desi hip hop", "filmi"
 *  - tempo / energy / valence / acousticness (ReccoBeats, by Spotify ID)
 *  - synced or plain lyrics (LRCLIB)
 * Only track name, artist, album, duration and IDs leave the device.
 */
import { parseLrc, parsePlain } from '../core/lrc';
import { findLyrics } from '../core/lrclib';
import type { LyricsState, MoodSignals, Track } from '../core/types';
import { loadRaw, save } from '../platform/storage';
import { sp, type ApiArtist } from '../spotify/api';

const TTL = 30 * 24 * 3600 * 1000;

function cache<T>(name: string, max = 400) {
  const read = () => loadRaw<Record<string, { v: T; t: number }>>(`cache.${name}`, {});
  return {
    get(key: string): T | undefined {
      const e = read()[key];
      return e && Date.now() - e.t < TTL ? e.v : undefined;
    },
    set(key: string, v: T) {
      const all = read();
      all[key] = { v, t: Date.now() };
      const keys = Object.keys(all);
      if (keys.length > max) keys.sort((a, b) => all[a]!.t - all[b]!.t).slice(0, keys.length - max).forEach((k) => delete all[k]);
      save(`cache.${name}`, all);
    },
  };
}

const genreCache = cache<string[]>('genres', 600);
const featureCache = cache<Partial<MoodSignals> | null>('features', 600);
const lyricCache = cache<{ synced?: string; plain?: string; instrumental?: boolean } | null>('lyrics', 150);

const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T) =>
  Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

const idOf = (uri: string) => uri.split(':').pop() ?? '';

async function genres(track: Track): Promise<string[]> {
  const id = track.artists?.[0]?.id;
  if (!id) return [];
  const hit = genreCache.get(id);
  if (hit) return hit;
  const a = await sp<ApiArtist>(`/artists/${id}`);
  const g = a?.genres ?? [];
  genreCache.set(id, g);
  return g;
}

interface RbFeature { tempo: number; energy: number; valence: number; acousticness: number; instrumentalness: number }

async function features(track: Track): Promise<Partial<MoodSignals> | null> {
  const id = idOf(track.uri);
  const hit = featureCache.get(id);
  if (hit !== undefined) return hit;
  const res = await fetch(`https://api.reccobeats.com/v1/audio-features?ids=${encodeURIComponent(id)}`, { headers: { Accept: 'application/json' } });
  if (res.status === 429) return null; // respect the limit; try again on a later play
  const json = res.ok ? ((await res.json()) as { content?: RbFeature[] }) : null;
  const f = json?.content?.[0];
  const out = f ? { tempo: f.tempo, energy: f.energy, valence: f.valence, acousticness: f.acousticness, instrumentalness: f.instrumentalness } : null;
  featureCache.set(id, out);
  return out;
}

/** Network signals within the PRD's 2 s budget; anything late improves the next play. */
export async function networkSignals(track: Track, budgetMs = 1500): Promise<Partial<MoodSignals>> {
  if (track.isEpisode) return { isEpisode: true };
  const [g, f] = await Promise.all([withTimeout(genres(track), budgetMs, []), withTimeout(features(track), budgetMs, null)]);
  return { ...(f ?? {}), tags: g.length ? g : undefined, releaseYear: track.releaseYear };
}

export function cachedSignals(track: Track): Partial<MoodSignals> {
  const id = track.artists?.[0]?.id;
  const g = id ? genreCache.get(id) : undefined;
  const f = featureCache.get(idOf(track.uri));
  return { ...(f ?? {}), tags: g?.length ? g : undefined, releaseYear: track.releaseYear };
}

export async function lyricsFor(track: Track): Promise<LyricsState> {
  if (track.isEpisode) return { kind: 'podcast' };
  let rec = lyricCache.get(track.uri);
  if (rec === undefined) {
    const found = await withTimeout(findLyrics({ name: track.name, artist: track.artists?.[0]?.name ?? track.artist, album: track.album, durationMs: track.durationMs }, { timeoutMs: 4000 }), 8000, null);
    rec = found ? { synced: found.syncedLyrics ?? undefined, plain: found.plainLyrics ?? undefined, instrumental: found.instrumental } : null;
    if (found || navigator.onLine) lyricCache.set(track.uri, rec);
  }
  if (!rec) return { kind: 'not-found' };
  if (rec.instrumental) return { kind: 'instrumental' };
  if (rec.synced) {
    const p = parseLrc(rec.synced);
    if (p.synced) return { kind: 'synced', lines: p.lines };
  }
  if (rec.plain) return { kind: 'plain', text: parsePlain(rec.plain) };
  return { kind: 'not-found' };
}
