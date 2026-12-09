/**
 * Building blocks for the browse screens: covers, colour-sampled folders,
 * cards and track rows. Artwork is shown whole with rounded corners
 * (Spotify Design Guidelines: no cropping or overlays on cover art).
 */
import { motion } from 'motion/react';
import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useStill } from '../app/StillProvider';
import { artworkFor } from '../app/frame';
import { mix, rgbToHsl, hslToRgb, toHex } from '../core/color';
import { extractPalette } from '../core/palette';
import type { RGB } from '../core/types';
import { formatClock } from '../core/time';
import type { MediaItem } from '../library/catalog';
import { artworkFromUrl } from '../render/covers';
import { go, type FolderId } from './router';

/** True on phone-width screens: browse stacks vertically, nothing scrolls sideways. */
export const NarrowCtx = createContext(false);
export const useNarrow = () => useContext(NarrowCtx);

/* ───────────── Cover ───────────── */

export function useCoverUrl(item: Pick<MediaItem, 'imageUrl' | 'demo'> | null | undefined): string | undefined {
  const [url, setUrl] = useState<string | undefined>(item?.imageUrl);
  useEffect(() => {
    if (item?.imageUrl) return setUrl(item.imageUrl);
    if (!item?.demo) return setUrl(undefined);
    let alive = true;
    void artworkFor(item.demo).then((a) => alive && setUrl(a.url));
    return () => {
      alive = false;
    };
  }, [item?.imageUrl, item?.demo]);
  return url;
}

export function Cover({ item, round, className = '' }: { item: Pick<MediaItem, 'imageUrl' | 'demo' | 'name'>; round?: boolean; className?: string }) {
  const url = useCoverUrl(item);
  return (
    <span className={`cover ${round ? 'cover--round' : ''} ${className}`}>
      {url ? <img src={url} alt="" loading="lazy" decoding="async" draggable={false} /> : <span className="cover-blank" aria-hidden="true">{item.name.slice(0, 1)}</span>}
    </span>
  );
}

/* ───────────── Colours sampled from covers ───────────── */

const colourCache = new Map<string, Promise<RGB | null>>();

function coverColour(url: string): Promise<RGB | null> {
  let p = colourCache.get(url);
  if (!p) {
    p = (url.startsWith('blob:') ? fetch(url).then((r) => r.blob()).then(async (b) => { const bmp = await createImageBitmap(b); const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(bmp, 0, 0, 32, 32); return x.getImageData(0, 0, 32, 32).data; }) : artworkFromUrl(url).then((a) => a.sample))
      .then((sample) => extractPalette(sample, 2).palette.vibrant)
      .catch(() => null);
    colourCache.set(url, p);
  }
  return p;
}

/** Folder identity colour: its own hue, warmed by what is inside. */
export const FOLDER_HUES: Record<FolderId, RGB> = {
  liked: [232, 72, 96],
  albums: [236, 160, 64],
  mine: [138, 104, 236],
  saved: [44, 170, 160],
  artists: [168, 196, 64],
};

export function useFolderColours(folder: FolderId, items: MediaItem[]): [string, string] {
  const base = FOLDER_HUES[folder];
  const [c, setC] = useState<[string, string]>(() => tone(base, null));
  const firstUrl = useCoverUrl(items[0]);
  useEffect(() => {
    let alive = true;
    if (!firstUrl) return setC(tone(base, null));
    void coverColour(firstUrl).then((col) => alive && setC(tone(base, col)));
    return () => {
      alive = false;
    };
  }, [firstUrl, base]);
  return c;
}

function tone(base: RGB, cover: RGB | null): [string, string] {
  const m = cover ? mix(base, cover, 0.35) : base;
  const [h, s] = rgbToHsl(m);
  return [toHex(hslToRgb(h, Math.min(0.75, s + 0.05), 0.58)), toHex(hslToRgb(h + 0.03, Math.min(0.7, s), 0.32))];
}

/* ───────────── Folder (double bezel) ───────────── */

export function Folder({ folder, title, count, items, size = 'md', onOpen }: { folder: FolderId; title: string; count: number | null; items: MediaItem[]; size?: 'lg' | 'md' | 'sm'; onOpen?: () => void }) {
  const [c1, c2] = useFolderColours(folder, items);
  const peek = items.slice(0, 3);
  return (
    <button type="button" className={`folder folder--${size}`} style={{ '--f1': c1, '--f2': c2 } as CSSProperties} onClick={onOpen ?? (() => go({ name: 'folder', folder }))}>
      <span className="folder-shell">
        <span className="folder-art" aria-hidden="true">
          <span className="folder-back" />
          <span className="folder-sheets">
            {peek.map((it, i) => (
              <span key={it.uri} className="folder-sheet" style={{ '--i': i - (peek.length - 1) / 2 } as CSSProperties}>
                <Cover item={it} round={it.kind === 'artist'} />
              </span>
            ))}
          </span>
          <span className="folder-front" />
        </span>
        <span className="folder-label">
          <span className="folder-title">{title}</span>
          <span className="folder-count">{count === null ? '…' : `${count} ${count === 1 ? 'item' : 'items'}`}</span>
        </span>
      </span>
    </button>
  );
}

/* ───────────── Cards & rows ───────────── */

export function Card({ item, onPlay, meta }: { item: MediaItem; onPlay?: () => void; meta?: ReactNode }) {
  const open = () => {
    if (item.kind === 'track') onPlay?.();
    else go({ name: 'item', kind: item.kind, id: item.id });
  };
  return (
    <button type="button" className={`card card--${item.kind}`} onClick={open}>
      <Cover item={item} round={item.kind === 'artist'} />
      <span className="card-name">{item.name}</span>
      <span className="card-sub">{meta ?? item.subtitle}</span>
    </button>
  );
}

export function TrackRow({ item, index, onPlay, showCover = true }: { item: MediaItem; index?: number; onPlay: () => void; showCover?: boolean }) {
  const { state } = useStill();
  const current = state.track?.uri === item.uri;
  return (
    <motion.button
      type="button"
      className={`row ${current ? 'is-current' : ''}`}
      onClick={onPlay}
      aria-current={current ? 'true' : undefined}
      whileTap={{ scale: 0.985 }}
    >
      {showCover ? <Cover item={item} /> : <span className="row-index">{current ? <span className="eq" aria-label="Playing"><i /><i /><i /></span> : (index ?? 0) + 1}</span>}
      <span className="row-text">
        <span className="row-name">{item.name}</span>
        <span className="row-sub">{item.subtitle}</span>
      </span>
      {item.track && <span className="row-time">{formatClock(item.track.durationMs)}</span>}
    </motion.button>
  );
}

export function SectionHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {action}
    </div>
  );
}

/** "12 min ago" — for recently played. */
export function ago(ts?: number): string {
  if (!ts) return '';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'Yesterday' : `${d} days ago`;
}

/** Load once per mount, with loading and error states. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null; loading: boolean } {
  const [s, setS] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  useEffect(() => {
    let alive = true;
    setS((p) => ({ ...p, loading: true, error: null }));
    fn()
      .then((data) => alive && setS({ data, error: null, loading: false }))
      .catch((e: Error) => alive && setS({ data: null, error: e.message || 'Something went wrong', loading: false }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return s;
}
