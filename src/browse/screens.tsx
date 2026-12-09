/**
 * Home, Search and Library — calm, organised, no promotions. Everything the
 * user plays opens into still's stage.
 */
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStill } from '../app/StillProvider';
import { SCENES } from '../core/scenes';
import { spotifyUrl, type MediaItem, type SearchResults } from '../library/catalog';
import { loadRaw, save } from '../platform/storage';
import { PlayPause } from '../ui/icons';
import { ago, Card, Cover, Folder, SectionHead, TrackRow, useLoad, useNarrow } from './parts';
import { back, go, type FolderId } from './router';

const EASE = [0.32, 0.72, 0, 1] as const;

/** One orchestrated entrance per screen: children rise in sequence, once. */
export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  const { motion: m } = useStill();
  return (
    <motion.main
      className={`screen ${className}`}
      initial="hidden"
      animate="shown"
      variants={{ hidden: {}, shown: { transition: { staggerChildren: m === 'full' ? 0.06 : 0 } } }}
    >
      {children}
    </motion.main>
  );
}

export function Rise({ children, className = '', as = 'section' }: { children: ReactNode; className?: string; as?: 'section' | 'header' | 'div' }) {
  const C = motion[as];
  return (
    <C className={className} variants={{ hidden: { opacity: 0, y: 18, filter: 'blur(6px)' }, shown: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.7, ease: EASE } } }}>
      {children}
    </C>
  );
}

function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeleton" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <span key={i} />)}
    </div>
  );
}

function Problem({ message }: { message: string }) {
  return <p className="problem">Couldn’t load this: {message}</p>;
}

/* ───────────────────────── Home ───────────────────────── */

function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h < 5) return 'Late night.';
  if (h < 12) return 'Morning.';
  if (h < 17) return 'Afternoon.';
  if (h < 21) return 'Evening.';
  return 'Night.';
}

function NowCard() {
  const { state, frame, player } = useStill();
  if (!state.track) return null;
  return (
    <Rise className="now-card">
      <button type="button" className="now-card-main" onClick={() => go({ name: 'now' })} aria-label={`Open the stage for ${state.track.name}`}>
        <Cover item={{ name: state.track.name, imageUrl: frame?.artwork.url }} />
        <span className="now-card-text">
          <span className="now-card-kicker">{state.isPaused ? 'Paused' : 'Now playing'}{frame ? ` · in ${SCENES[frame.sceneId].name}` : ''}</span>
          <span className="now-card-title">{state.track.name}</span>
          <span className="now-card-sub">{state.track.artist}</span>
        </span>
      </button>
      <button type="button" className="island-btn" onClick={() => player.togglePlay()} aria-label={state.isPaused ? 'Play' : 'Pause'}>
        <PlayPause playing={!state.isPaused} size={22} />
      </button>
    </Rise>
  );
}

function FolderRow() {
  const { catalog } = useStill();
  const narrow = useNarrow();
  const lib = useLibrary(catalog.kind);
  return (
    <Rise>
      <SectionHead title="Your library" action={<button type="button" className="btn-text" onClick={() => go({ name: 'library' })}>All folders</button>} />
      <div className={narrow ? 'folder-grid' : 'folder-row'}>
        {FOLDERS.map((f) => (
          <Folder key={f.id} folder={f.id} title={f.title} size="sm" count={lib[f.id]?.length ?? null} items={lib[f.id] ?? []} />
        ))}
      </div>
    </Rise>
  );
}

/** On phones: a short vertical list that can grow, never a sideways shelf. */
function MoreButton({ expanded, limit, total, onToggle }: { expanded: boolean; limit: number; total: number; onToggle: () => void }) {
  if (total <= limit) return null;
  return (
    <button type="button" className="more-btn" onClick={onToggle} aria-expanded={expanded}>
      {expanded ? 'Show less' : `Show all ${total}`}
    </button>
  );
}

export function Home() {
  const { catalog, source } = useStill();
  const narrow = useNarrow();
  const [allRecent, setAllRecent] = useState(false);
  const [allContexts, setAllContexts] = useState(false);
  const recent = useLoad(() => catalog.recent(), [catalog]);
  const play = (it: MediaItem, list: MediaItem[]) => {
    void catalog.play(it.track && list.length ? { uris: list.map((x) => x.uri).slice(list.indexOf(it), list.indexOf(it) + 50) } : { contextUri: it.uri });
    go({ name: 'now' });
  };
  return (
    <Screen className="home">
      <Rise as="header" className="home-head">
        <h1>{greeting()}</h1>
        <p>{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}{source === 'demo' ? ' · demo reel' : ''}</p>
      </Rise>
      <NowCard />
      <Rise>
        <SectionHead title="Recently played" />
        {recent.loading && <Loading />}
        {recent.error && <Problem message={recent.error} />}
        {recent.data && narrow && (
          <>
            <div className="rows" role="list">
              {recent.data.tracks.slice(0, allRecent ? 24 : 6).map((it, i) => (
                <div role="listitem" key={it.uri}>
                  <TrackRow item={{ ...it, subtitle: `${it.subtitle} · ${ago(it.playedAt)}` }} index={i} onPlay={() => play(it, recent.data!.tracks)} />
                </div>
              ))}
            </div>
            <MoreButton expanded={allRecent} limit={6} total={recent.data.tracks.length} onToggle={() => setAllRecent((v) => !v)} />
          </>
        )}
        {recent.data && !narrow && (
          <div className="shelf" role="list">
            {recent.data.tracks.map((it) => (
              <div role="listitem" key={it.uri}>
                <Card item={it} onPlay={() => play(it, recent.data!.tracks)} meta={`${it.subtitle} · ${ago(it.playedAt)}`} />
              </div>
            ))}
          </div>
        )}
      </Rise>
      {!!recent.data?.contexts.length && (
        <Rise>
          <SectionHead title={narrow ? 'Back again' : 'Albums and playlists you came back to'} />
          <div className={narrow ? 'grid' : 'shelf shelf--wide'} role="list">
            {recent.data.contexts.slice(0, narrow && !allContexts ? 4 : 8).map((it) => (
              <div role="listitem" key={it.uri}>
                <Card item={it} />
              </div>
            ))}
          </div>
          {narrow && <MoreButton expanded={allContexts} limit={4} total={Math.min(8, recent.data.contexts.length)} onToggle={() => setAllContexts((v) => !v)} />}
        </Rise>
      )}
      <FolderRow />
    </Screen>
  );
}

/* ───────────────────────── Library ───────────────────────── */

export const FOLDERS: Array<{ id: FolderId; title: string; empty: string }> = [
  { id: 'liked', title: 'Liked songs', empty: 'Songs you save with the heart appear here.' },
  { id: 'albums', title: 'Albums', empty: 'Albums you save in Spotify appear here.' },
  { id: 'mine', title: 'Made by you', empty: 'Playlists you create in Spotify appear here.' },
  { id: 'saved', title: 'Saved playlists', empty: 'Playlists you follow appear here.' },
  { id: 'artists', title: 'Artists', empty: 'Artists you follow appear here.' },
];

type Lib = Partial<Record<FolderId, MediaItem[]>>;
const libCache = new Map<string, Lib>();

/** Library contents, loaded once per source and shared by Home and Library. */
function useLibrary(kind: string): Lib {
  const { catalog } = useStill();
  const [lib, setLib] = useState<Lib>(() => libCache.get(kind) ?? {});
  useEffect(() => {
    let alive = true;
    const set = (k: FolderId, v: MediaItem[]) => {
      const next = { ...(libCache.get(kind) ?? {}), [k]: v };
      libCache.set(kind, next);
      if (alive) setLib(next);
    };
    if (!libCache.get(kind)?.liked) {
      void catalog.liked().then((v) => set('liked', v)).catch(() => set('liked', []));
      void catalog.albums().then((v) => set('albums', v)).catch(() => set('albums', []));
      void catalog.playlists().then((v) => { set('mine', v.mine); set('saved', v.saved); }).catch(() => { set('mine', []); set('saved', []); });
      void catalog.artists().then((v) => set('artists', v)).catch(() => set('artists', []));
    }
    return () => {
      alive = false;
    };
  }, [catalog, kind]);
  return lib;
}

export function Library() {
  const { catalog } = useStill();
  const lib = useLibrary(catalog.kind);
  const total = FOLDERS.reduce((s, f) => s + (lib[f.id]?.length ?? 0), 0);
  return (
    <Screen className="library">
      <Rise as="header" className="screen-head">
        <h1>Library</h1>
        <p>{total ? `${total} things you’ve kept, in five folders` : 'Your saved music, in five folders'}</p>
      </Rise>
      <Rise className="bento">
        {FOLDERS.map((f, i) => (
          <Folder key={f.id} folder={f.id} title={f.title} size={i === 0 ? 'lg' : 'md'} count={lib[f.id]?.length ?? null} items={lib[f.id] ?? []} />
        ))}
      </Rise>
      <Rise as="div" className="attribution">Music, artwork and metadata from Spotify.</Rise>
    </Screen>
  );
}

export function FolderView({ folder }: { folder: FolderId }) {
  const { catalog } = useStill();
  const lib = useLibrary(catalog.kind);
  const meta = FOLDERS.find((f) => f.id === folder)!;
  const items = lib[folder];
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'recent' | 'az'>('recent');
  const shown = useMemo(() => {
    const list = (items ?? []).filter((i) => !q || `${i.name} ${i.subtitle}`.toLowerCase().includes(q.toLowerCase()));
    return sort === 'az' ? [...list].sort((a, b) => a.name.localeCompare(b.name)) : list;
  }, [items, q, sort]);
  const isTracks = folder === 'liked';
  const playAll = (shuffle = false) => {
    if (!shown.length) return;
    const list = shuffle ? [...shown].sort(() => Math.random() - 0.5) : shown;
    void catalog.play(isTracks ? { uris: list.slice(0, 50).map((i) => i.uri) } : { contextUri: list[0]!.uri });
    go({ name: 'now' });
  };
  return (
    <Screen className="folder-view">
      <Rise as="header" className="detail-head">
        <button type="button" className="crumb" onClick={() => back({ name: 'library' })}>‹ Library</button>
        <div className="detail-title">
          <Folder folder={folder} title={meta.title} size="sm" count={items?.length ?? null} items={items ?? []} onOpen={() => undefined} />
          <div>
            <h1>{meta.title}</h1>
            <p>{items ? `${items.length} ${items.length === 1 ? 'item' : 'items'}` : 'Loading…'}</p>
            <div className="detail-actions">
              <PillButton label={isTracks ? 'Play' : 'Play first'} onClick={() => playAll()} />
              {isTracks && <PillButton label="Shuffle" ghost onClick={() => playAll(true)} />}
            </div>
          </div>
        </div>
      </Rise>
      <Rise as="div" className="filter-bar">
        <input className="filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${meta.title.toLowerCase()}`} aria-label={`Filter ${meta.title}`} />
        <div className="segmented segmented--small" role="radiogroup" aria-label="Sort">
          {(['recent', 'az'] as const).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={sort === s} className={sort === s ? 'is-on' : ''} onClick={() => setSort(s)}>
              {s === 'recent' ? 'Recent' : 'A–Z'}
            </button>
          ))}
        </div>
      </Rise>
      <Rise>
        {!items && <Loading rows={5} />}
        {items && !items.length && <p className="empty">{meta.empty}</p>}
        {isTracks ? (
          <div className="rows" role="list">
            {shown.map((it, i) => (
              <div role="listitem" key={it.uri}>
                <TrackRow item={it} index={i} onPlay={() => { void catalog.play({ uris: shown.slice(i, i + 50).map((x) => x.uri) }); go({ name: 'now' }); }} />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid" role="list">
            {shown.map((it) => (
              <div role="listitem" key={it.uri}>
                <Card item={it} />
              </div>
            ))}
          </div>
        )}
      </Rise>
    </Screen>
  );
}

function PillButton({ label, onClick, ghost }: { label: string; onClick: () => void; ghost?: boolean }) {
  return (
    <button type="button" className={`pill ${ghost ? 'pill--ghost' : ''}`} onClick={onClick}>
      <span>{label}</span>
      {!ghost && (
        <span className="pill-icon" aria-hidden="true">
          <PlayPause playing={false} size={14} />
        </span>
      )}
    </button>
  );
}

export function ItemView({ kind, id }: { kind: 'album' | 'playlist' | 'artist'; id: string }) {
  const { catalog } = useStill();
  const { data, error, loading } = useLoad(() => catalog.open(kind, id), [catalog, kind, id]);
  const link = data ? spotifyUrl(data.header.uri) : null;
  const playAt = (it?: MediaItem) => {
    if (!data) return;
    // An artist context cannot start at a chosen song, so a tapped song plays the list shown.
    const req = kind === 'artist' && it && data.tracks?.length ? { uris: data.tracks.map((t) => t.uri), offsetUri: it.uri } : { contextUri: data.header.uri, offsetUri: kind === 'artist' ? undefined : it?.uri };
    void catalog.play(req);
    go({ name: 'now' });
  };
  return (
    <Screen className="item-view">
      <Rise as="header" className="detail-head">
        <button type="button" className="crumb" onClick={() => back({ name: 'library' })}>‹ Back</button>
        {loading && <Loading rows={2} />}
        {error && <Problem message={error} />}
        {data && (
          <div className="detail-title">
            <Cover item={data.header} round={kind === 'artist'} className="detail-cover" />
            <div>
              <p className="detail-kind">{kind === 'album' ? 'Album' : kind === 'playlist' ? 'Playlist' : 'Artist'}</p>
              <h1>{data.header.name}</h1>
              <p>{data.header.subtitle}{data.header.count ? ` · ${data.header.count} songs` : ''}</p>
              <div className="detail-actions">
                <PillButton label="Play" onClick={() => playAt()} />
                {link && (
                  <a className="pill pill--ghost" href={link} target="_blank" rel="noreferrer">
                    <span>Open in Spotify</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        )}
      </Rise>
      {data?.note && <Rise as="div" className="note">{data.note}</Rise>}
      {data?.tracks && (
        <Rise>
          {kind === 'artist' && <SectionHead title="Songs" />}
          <div className="rows" role="list">
            {data.tracks.map((it, i) => (
              <div role="listitem" key={it.uri + i}>
                <TrackRow item={it} index={i} showCover={kind !== 'album'} onPlay={() => playAt(it)} />
              </div>
            ))}
          </div>
        </Rise>
      )}
      {data?.albums && (
        <Rise>
          <SectionHead title="Releases" />
          <div className="grid" role="list">
            {data.albums.map((it) => (
              <div role="listitem" key={it.uri}>
                <Card item={it} />
              </div>
            ))}
          </div>
        </Rise>
      )}
    </Screen>
  );
}

/* ───────────────────────── Search ───────────────────────── */

type Filter = 'all' | 'tracks' | 'artists' | 'albums' | 'playlists';

export function Search() {
  const { catalog } = useStill();
  const narrow = useNarrow();
  const [q, setQ] = useState('');
  const [res, setRes] = useState<SearchResults | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [recents, setRecents] = useState<string[]>(() => loadRaw<string[]>('recentSearches', []));
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setRes(null);
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      setBusy(true);
      catalog
        .search(term, ctl.signal)
        .then((r) => !ctl.signal.aborted && setRes(r))
        .catch(() => undefined)
        .finally(() => !ctl.signal.aborted && setBusy(false));
    }, 280);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, catalog]);

  const remember = (term: string) => {
    const next = [term, ...recents.filter((r) => r !== term)].slice(0, 8);
    setRecents(next);
    save('recentSearches', next);
  };
  const playTrack = (it: MediaItem) => {
    remember(q.trim());
    void catalog.play(it.track?.albumUri ? { contextUri: it.track.albumUri, offsetUri: it.uri } : { uris: [it.uri] });
    go({ name: 'now' });
  };
  const top = res?.tracks[0] ?? res?.artists[0];
  const show = (f: Filter) => filter === 'all' || filter === f;

  return (
    <Screen className="search">
      <Rise as="header" className="search-head">
        <h1 className="sr-only">Search</h1>
        <label className="search-field">
          <span className="search-shell">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="m16 16 4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            <input
              ref={input}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && q.trim() && remember(q.trim())}
              placeholder="Songs, artists, albums, playlists"
              aria-label="Search"
              enterKeyHint="search"
            />
            {q && (
              <button type="button" className="search-clear" aria-label="Clear search" onClick={() => { setQ(''); input.current?.focus(); }}>
                ×
              </button>
            )}
          </span>
        </label>
        {res && (
          <div className="segmented segmented--small" role="radiogroup" aria-label="Show">
            {(['all', 'tracks', 'artists', 'albums', 'playlists'] as const).map((f) => (
              <button key={f} type="button" role="radio" aria-checked={filter === f} className={filter === f ? 'is-on' : ''} onClick={() => setFilter(f)}>
                {f === 'all' ? 'All' : f === 'tracks' ? 'Songs' : f[0]!.toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        )}
      </Rise>

      <AnimatePresence mode="wait" initial={false}>
        {!res ? (
          <motion.section key="recent" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            {busy ? (
              <Loading />
            ) : recents.length ? (
              <>
                <SectionHead title="Recent searches" action={<button type="button" className="btn-text" onClick={() => { setRecents([]); save('recentSearches', []); }}>Clear</button>} />
                <div className="chips">
                  {recents.map((r) => (
                    <button key={r} type="button" className="chip" onClick={() => setQ(r)}>{r}</button>
                  ))}
                </div>
              </>
            ) : (
              <p className="empty">Search your music by song, artist, album or playlist.</p>
            )}
          </motion.section>
        ) : (
          <motion.section key="results" className="results" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>
            {filter === 'all' && top && (
              <div className="top-result">
                <SectionHead title="Top result" />
                <button type="button" className="top-card" onClick={() => (top.kind === 'track' ? playTrack(top) : go({ name: 'item', kind: 'artist', id: top.id }))}>
                  <Cover item={top} round={top.kind === 'artist'} />
                  <span className="top-name">{top.name}</span>
                  <span className="top-sub">{top.kind === 'track' ? `Song · ${top.subtitle}` : 'Artist'}</span>
                </button>
              </div>
            )}
            {show('tracks') && !!res.tracks.length && (
              <div>
                <SectionHead title="Songs" />
                <div className="rows" role="list">
                  {res.tracks.slice(0, filter === 'all' ? 5 : 10).map((it) => (
                    <div role="listitem" key={it.uri}>
                      <TrackRow item={it} onPlay={() => playTrack(it)} />
                    </div>
                  ))}
                </div>
              </div>
            )}
            {(['artists', 'albums', 'playlists'] as const).map((k) =>
              show(k) && res[k].length ? (
                <div key={k} className="results-group">
                  <SectionHead title={k === 'artists' ? 'Artists' : k === 'albums' ? 'Albums' : 'Playlists'} />
                  <div className={filter === 'all' && !narrow ? 'shelf' : 'grid'} role="list">
                    {res[k].slice(0, filter === 'all' && narrow ? 4 : 10).map((it) => (
                      <div role="listitem" key={it.uri}>
                        <Card item={it} />
                      </div>
                    ))}
                  </div>
                </div>
              ) : null,
            )}
            {!res.tracks.length && !res.artists.length && !res.albums.length && !res.playlists.length && <p className="empty">Nothing found for “{q}”. Check the spelling, or try fewer words.</p>}
          </motion.section>
        )}
      </AnimatePresence>
    </Screen>
  );
}
