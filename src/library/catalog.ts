/**
 * What the Home, Search and Library screens can ask for. Two sources:
 * the user's Spotify account, or the demo reel (works offline, no sign-in).
 */
import type { Track } from '../core/types';
import { DEMO_TRACKS, type DemoTrack } from '../data/demo';
import type { DemoPlayer } from '../player/DemoPlayer';
import { loadRaw, save } from '../platform/storage';
import { all, pickImage, sp, toTrack, type ApiAlbum, type ApiArtist, type ApiPlaylist, type ApiTrack } from '../spotify/api';
import type { SpotifyPlayer } from '../spotify/SpotifyPlayer';

export type ItemKind = 'track' | 'album' | 'playlist' | 'artist';

export interface MediaItem {
  kind: ItemKind;
  id: string;
  uri: string;
  name: string;
  subtitle: string;
  imageUrl?: string;
  /** Demo items draw their cover on demand. */
  demo?: DemoTrack;
  track?: Track;
  count?: number;
  ownedByMe?: boolean;
  playedAt?: number;
}

export interface Opened {
  header: MediaItem;
  tracks: MediaItem[] | null;
  albums?: MediaItem[];
  note?: string;
}

export interface SearchResults {
  tracks: MediaItem[];
  artists: MediaItem[];
  albums: MediaItem[];
  playlists: MediaItem[];
}

export interface PlayRequest {
  contextUri?: string;
  uris?: string[];
  offsetUri?: string;
}

export interface Catalog {
  kind: 'demo' | 'spotify';
  me(): Promise<{ name: string } | null>;
  recent(): Promise<{ tracks: MediaItem[]; contexts: MediaItem[] }>;
  liked(): Promise<MediaItem[]>;
  albums(): Promise<MediaItem[]>;
  playlists(): Promise<{ mine: MediaItem[]; saved: MediaItem[] }>;
  artists(): Promise<MediaItem[]>;
  search(q: string, signal?: AbortSignal): Promise<SearchResults>;
  open(kind: ItemKind, id: string): Promise<Opened>;
  play(req: PlayRequest): Promise<void>;
}

const trackItem = (t: Track, extra: Partial<MediaItem> = {}): MediaItem => ({
  kind: 'track',
  id: t.uri.split(':').pop()!,
  uri: t.uri,
  name: t.name,
  subtitle: t.artist,
  imageUrl: t.imageUrl,
  track: t,
  ...extra,
});

/* ───────────────────────── Demo ───────────────────────── */

const DEMO_PLAYLISTS = [
  { id: 'late-night', name: 'Late night reel', mine: true, uris: [6, 0, 4, 5] },
  { id: 'desi', name: 'Desi bars & rain', mine: true, uris: [4, 5, 2, 6] },
  { id: 'rain', name: 'Rain & radio', mine: false, uris: [5, 9, 8, 1] },
];

export class DemoCatalog implements Catalog {
  readonly kind = 'demo' as const;
  private readonly player: DemoPlayer;
  constructor(player: DemoPlayer) {
    this.player = player;
  }

  private item(t: DemoTrack, extra: Partial<MediaItem> = {}): MediaItem {
    return trackItem(t, { demo: t, ...extra });
  }

  static notePlayed(uri: string): void {
    const hist = loadRaw<Array<{ uri: string; at: number }>>('demo.history', []).filter((h) => h.uri !== uri);
    save('demo.history', [{ uri, at: Date.now() }, ...hist].slice(0, 30));
  }

  async me() {
    return null;
  }

  async recent() {
    const hist = loadRaw<Array<{ uri: string; at: number }>>('demo.history', []);
    const tracks = (hist.length ? hist : DEMO_TRACKS.map((t, i) => ({ uri: t.uri, at: Date.now() - i * 3_600_000 })))
      .map((h) => {
        const t = DEMO_TRACKS.find((d) => d.uri === h.uri);
        return t ? this.item(t, { playedAt: h.at }) : null;
      })
      .filter((x): x is MediaItem => !!x);
    const contexts = DEMO_PLAYLISTS.slice(0, 2).map((p) => this.playlistItem(p));
    return { tracks, contexts };
  }

  private playlistItem(p: (typeof DEMO_PLAYLISTS)[number]): MediaItem {
    const first = DEMO_TRACKS[p.uris[0]!]!;
    return { kind: 'playlist', id: p.id, uri: `demo:playlist:${p.id}`, name: p.name, subtitle: p.mine ? 'Made by you' : 'still editors', demo: first, count: p.uris.length, ownedByMe: p.mine };
  }

  async liked() {
    return DEMO_TRACKS.filter((t) => !t.isEpisode).map((t) => this.item(t));
  }

  async albums() {
    return DEMO_TRACKS.filter((t) => !t.isEpisode).map((t) => ({ kind: 'album' as const, id: t.uri, uri: `demo:album:${t.uri}`, name: t.album, subtitle: t.artist, demo: t, count: 1 }));
  }

  async playlists() {
    const items = DEMO_PLAYLISTS.map((p) => this.playlistItem(p));
    return { mine: items.filter((i) => i.ownedByMe), saved: items.filter((i) => !i.ownedByMe) };
  }

  async artists() {
    const seen = new Map<string, DemoTrack>();
    for (const t of DEMO_TRACKS) if (!seen.has(t.artist)) seen.set(t.artist, t);
    return [...seen.values()].map((t) => ({ kind: 'artist' as const, id: t.artist, uri: `demo:artist:${t.artist}`, name: t.artist, subtitle: 'Artist', demo: t }));
  }

  async search(q: string) {
    const s = q.trim().toLowerCase();
    const hits = DEMO_TRACKS.filter((t) => [t.name, t.artist, t.album].some((v) => v.toLowerCase().includes(s)));
    const artists = await this.artists();
    const albums = await this.albums();
    const { mine, saved } = await this.playlists();
    return {
      tracks: hits.map((t) => this.item(t)),
      artists: artists.filter((a) => a.name.toLowerCase().includes(s)),
      albums: albums.filter((a) => a.name.toLowerCase().includes(s) || a.subtitle.toLowerCase().includes(s)),
      playlists: [...mine, ...saved].filter((p) => p.name.toLowerCase().includes(s)),
    };
  }

  async open(kind: ItemKind, id: string): Promise<Opened> {
    if (kind === 'playlist') {
      const p = DEMO_PLAYLISTS.find((x) => x.id === id)!;
      return { header: this.playlistItem(p), tracks: p.uris.map((i) => this.item(DEMO_TRACKS[i]!)) };
    }
    if (kind === 'artist') {
      const tracks = DEMO_TRACKS.filter((t) => t.artist === id);
      return { header: { kind: 'artist', id, uri: `demo:artist:${id}`, name: id, subtitle: 'Artist', demo: tracks[0] }, tracks: tracks.map((t) => this.item(t)) };
    }
    const t = DEMO_TRACKS.find((x) => x.uri === id)!;
    return { header: { kind: 'album', id, uri: `demo:album:${id}`, name: t.album, subtitle: t.artist, demo: t, count: 1 }, tracks: [this.item(t)] };
  }

  async play(req: PlayRequest) {
    const target = req.offsetUri ?? req.uris?.[0] ?? (await this.firstOf(req.contextUri));
    const i = DEMO_TRACKS.findIndex((t) => t.uri === target);
    if (i >= 0) this.player.playIndex(i);
  }

  private async firstOf(contextUri?: string): Promise<string | undefined> {
    if (!contextUri) return undefined;
    const [, kind, id] = contextUri.split(':');
    const o = await this.open(kind as ItemKind, id!);
    return o.tracks?.[0]?.uri;
  }
}

/* ───────────────────────── Spotify ───────────────────────── */

const albumItem = (a: ApiAlbum): MediaItem => ({ kind: 'album', id: a.id, uri: a.uri, name: a.name, subtitle: a.artists.map((x) => x.name).join(', '), imageUrl: pickImage(a.images), count: a.total_tracks });
const artistItem = (a: ApiArtist): MediaItem => ({ kind: 'artist', id: a.id, uri: a.uri, name: a.name, subtitle: 'Artist', imageUrl: pickImage(a.images) });

export class SpotifyCatalog implements Catalog {
  readonly kind = 'spotify' as const;
  private readonly player: SpotifyPlayer;
  private meP: Promise<{ id: string; name: string } | null> | null = null;
  constructor(player: SpotifyPlayer) {
    this.player = player;
  }

  private playlistItem(p: ApiPlaylist, myId: string): MediaItem {
    const mine = p.owner.id === myId || !!p.collaborative;
    return { kind: 'playlist', id: p.id, uri: p.uri, name: p.name, subtitle: mine ? 'Made by you' : p.owner.display_name ?? 'Playlist', imageUrl: pickImage(p.images), count: p.items?.total ?? p.tracks?.total, ownedByMe: mine };
  }

  me() {
    this.meP ??= sp<{ id: string; display_name?: string }>('/me')
      .then((m) => (m ? { id: m.id, name: m.display_name ?? m.id } : null))
      .catch(() => null);
    return this.meP;
  }

  async recent() {
    const r = await sp<{ items: Array<{ track: ApiTrack; played_at: string; context: { uri: string; type: string } | null }> }>('/me/player/recently-played?limit=50');
    const seen = new Set<string>();
    const tracks: MediaItem[] = [];
    const ctx = new Map<string, { uri: string; type: string; track: ApiTrack }>();
    for (const it of r?.items ?? []) {
      if (!seen.has(it.track.uri)) {
        seen.add(it.track.uri);
        tracks.push(trackItem(toTrack(it.track), { playedAt: Date.parse(it.played_at) }));
      }
      if (it.context && !ctx.has(it.context.uri)) ctx.set(it.context.uri, { ...it.context, track: it.track });
    }
    const me = await this.me();
    const contexts: MediaItem[] = [];
    for (const c of [...ctx.values()].slice(0, 8)) {
      const id = c.uri.split(':').pop()!;
      if (c.type === 'album') contexts.push(albumItem(c.track.album));
      else if (c.type === 'playlist') {
        const p = await sp<ApiPlaylist>(`/playlists/${id}?fields=id,name,uri,images,owner(id,display_name),collaborative`).catch(() => null);
        if (p) contexts.push(this.playlistItem(p, me?.id ?? ''));
      } else if (c.type === 'artist') {
        const a = c.track.artists.find((x) => x.uri === c.uri);
        if (a) contexts.push({ kind: 'artist', id, uri: c.uri, name: a.name, subtitle: 'Artist', imageUrl: pickImage(c.track.album.images) });
      }
    }
    return { tracks: tracks.slice(0, 24), contexts };
  }

  async liked() {
    const items = await all<{ added_at: string; track: ApiTrack }>('/me/tracks?limit=50', 500);
    return items.filter((i) => i.track).map((i) => trackItem(toTrack(i.track)));
  }

  async albums() {
    const items = await all<{ album: ApiAlbum }>('/me/albums?limit=50', 300);
    return items.map((i) => albumItem(i.album));
  }

  async playlists() {
    const [me, items] = await Promise.all([this.me(), all<ApiPlaylist>('/me/playlists?limit=50', 300)]);
    const list = items.filter(Boolean).map((p) => this.playlistItem(p, me?.id ?? ''));
    return { mine: list.filter((p) => p.ownedByMe), saved: list.filter((p) => !p.ownedByMe) };
  }

  async artists() {
    const out: MediaItem[] = [];
    let url: string | null = '/me/following?type=artist&limit=50';
    while (url && out.length < 200) {
      const r: { artists: { items: ApiArtist[]; next: string | null } } | null = await sp(url);
      if (!r) break;
      out.push(...r.artists.items.map(artistItem));
      url = r.artists.next;
    }
    return out;
  }

  async search(q: string, signal?: AbortSignal) {
    // Development Mode apps get at most 10 results per type (Feb 2026).
    const r = await sp<{ tracks?: { items: ApiTrack[] }; artists?: { items: ApiArtist[] }; albums?: { items: ApiAlbum[] }; playlists?: { items: Array<ApiPlaylist | null> } }>(
      `/search?${new URLSearchParams({ q, type: 'track,artist,album,playlist', limit: '10' })}`,
      { signal },
    );
    const me = await this.me();
    return {
      tracks: (r?.tracks?.items ?? []).filter(Boolean).map((t) => trackItem(toTrack(t))),
      artists: (r?.artists?.items ?? []).filter(Boolean).map(artistItem),
      albums: (r?.albums?.items ?? []).filter(Boolean).map(albumItem),
      playlists: (r?.playlists?.items ?? []).filter((p): p is ApiPlaylist => !!p).map((p) => this.playlistItem(p, me?.id ?? '')),
    };
  }

  async open(kind: ItemKind, id: string): Promise<Opened> {
    if (kind === 'album') {
      const a = await sp<ApiAlbum & { tracks: { items: Array<Omit<ApiTrack, 'album'>> } }>(`/albums/${id}`);
      if (!a) throw new Error('Album not found');
      const tracks = a.tracks.items.map((t) => trackItem(toTrack({ ...t, album: a, type: 'track' } as ApiTrack)));
      return { header: albumItem(a), tracks };
    }
    if (kind === 'playlist') {
      const me = await this.me();
      const p = await sp<ApiPlaylist>(`/playlists/${id}?fields=id,name,uri,images,owner(id,display_name),collaborative,description,items(total),tracks(total)`);
      if (!p) throw new Error('Playlist not found');
      const header = this.playlistItem(p, me?.id ?? '');
      if (!header.ownedByMe) {
        return { header, tracks: null, note: 'Spotify only shares the track list of playlists you own or collaborate on. Play it here, or open it in Spotify to browse.' };
      }
      const items = await all<{ item?: ApiTrack | null; track?: ApiTrack | null }>(`/playlists/${id}/items?limit=50&additional_types=track`, 500);
      const tracks = items.map((i) => i.item ?? i.track).filter((t): t is ApiTrack => !!t && t.type === 'track').map((t) => trackItem(toTrack(t)));
      return { header, tracks };
    }
    if (kind === 'artist') {
      // Development Mode (Feb 2026): artist albums allow at most limit=10 per page
      // ("Invalid limit" above that), and /artists/{id}/top-tracks is gone.
      const [a, albums] = await Promise.all([
        sp<ApiArtist>(`/artists/${id}`),
        all<ApiAlbum>(`/artists/${id}/albums?include_groups=album,single&limit=10`, 30).catch(() => [] as ApiAlbum[]),
      ]);
      if (!a) throw new Error('Artist not found');
      const tracks = await this.artistTracks(a).catch(() => [] as MediaItem[]);
      return { header: artistItem(a), tracks: tracks.length ? tracks : null, albums: albums.map(albumItem) };
    }
    throw new Error('Unknown item');
  }

  /**
   * Songs for an artist page. Top tracks are no longer available to
   * Development Mode apps, so search by artist (10 per page, two pages) and
   * keep only songs this artist is credited on.
   */
  private async artistTracks(a: ApiArtist): Promise<MediaItem[]> {
    const q = `artist:"${a.name.replace(/"/g, '')}"`;
    const pages = await Promise.all(
      [0, 10].map((offset) =>
        sp<{ tracks?: { items: Array<ApiTrack | null> } }>(`/search?${new URLSearchParams({ q, type: 'track', limit: '10', offset: String(offset) })}`).catch(() => null),
      ),
    );
    const seen = new Set<string>();
    const out: MediaItem[] = [];
    for (const t of pages.flatMap((p) => p?.tracks?.items ?? [])) {
      if (!t || !t.artists.some((x) => x.id === a.id)) continue;
      // The same song often appears on a single and its album: keep the first.
      const key = `${t.name.toLowerCase()}|${t.duration_ms >> 12}`;
      if (seen.has(t.uri) || seen.has(key)) continue;
      seen.add(t.uri);
      seen.add(key);
      out.push(trackItem(toTrack(t)));
    }
    return out;
  }

  play(req: PlayRequest) {
    return this.player.playItems(req);
  }
}

/** A Spotify link back for attribution (Developer Policy II.5). */
export function spotifyUrl(uri: string): string | null {
  const [s, kind, id] = uri.split(':');
  return s === 'spotify' && kind && id ? `https://open.spotify.com/${kind}/${id}` : null;
}
