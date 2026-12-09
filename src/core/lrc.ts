/**
 * LRC parser (FR-LY-02). Handles:
 *  - [mm:ss], [mm:ss.x], [mm:ss.xx], [mm:ss.xxx], [mm:ss:xx], [h:mm:ss.xx]
 *  - several timestamps on one line ("[00:12.00][01:30.00]chorus")
 *  - [offset:+/-ms] (positive offset = lyrics appear earlier, per LRC convention)
 *  - metadata tags ([ar:], [ti:], [al:], [length:] …) which are ignored
 *  - enhanced word timings <mm:ss.xx> (stripped; word-level karaoke is P2)
 *  - BOM, CRLF, blank timed lines (kept as empty strings — they mark breaks)
 */
import type { LyricLine } from './types';

export interface ParsedLrc {
  lines: LyricLine[];
  offsetMs: number;
  meta: Record<string, string>;
  /** True when at least one timestamp was found. */
  synced: boolean;
}

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?(?:[.:](\d{1,3}))?\]/g;
const META_TAG = /^\[([a-zA-Z#]+):(.*)\]$/;
const WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

function toMs(a: string, b: string, c: string | undefined, frac: string | undefined): number {
  // [mm:ss.xx] or [h:mm:ss.xx]
  let h = 0, m: number, s: number;
  if (c !== undefined) {
    h = Number(a); m = Number(b); s = Number(c);
  } else {
    m = Number(a); s = Number(b);
  }
  let ms = 0;
  if (frac !== undefined) {
    // ".5" = 500 ms, ".05" = 50 ms, ".005" = 5 ms
    ms = Math.round(Number(`0.${frac}`) * 1000);
  }
  return ((h * 60 + m) * 60 + s) * 1000 + ms;
}

export function parseLrc(input: string): ParsedLrc {
  const meta: Record<string, string> = {};
  const lines: LyricLine[] = [];
  let offsetMs = 0;
  const text = input.replace(/^﻿/, '');

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    TIME_TAG.lastIndex = 0;
    const stamps: number[] = [];
    let match: RegExpExecArray | null;
    let lastEnd = 0;
    // Timestamps must be a prefix run: "[t1][t2]text".
    while ((match = TIME_TAG.exec(line)) !== null) {
      if (match.index !== lastEnd) break;
      // "[mm:ss:xx]" is centiseconds, not h:mm:ss, when the last group is ≤ 2 digits and first ≤ 2.
      const [, a, b, c, frac] = match;
      if (c !== undefined && frac === undefined && a!.length <= 2 && Number(b) < 60) {
        stamps.push(toMs(a!, b!, undefined, c));
      } else {
        stamps.push(toMs(a!, b!, c, frac));
      }
      lastEnd = TIME_TAG.lastIndex;
    }

    if (stamps.length === 0) {
      const m = META_TAG.exec(line);
      if (m) {
        const key = m[1]!.toLowerCase();
        const val = m[2]!.trim();
        if (key === 'offset') {
          const n = Number(val);
          if (Number.isFinite(n)) offsetMs = n;
        } else {
          meta[key] = val;
        }
      }
      continue;
    }

    const lyric = line.slice(lastEnd).replace(WORD_TAG, '').replace(/\s+/g, ' ').trim();
    for (const t of stamps) lines.push({ timeMs: t, text: lyric });
  }

  // LRC: a positive offset shifts lyrics earlier.
  const shifted = lines.map((l) => ({ timeMs: Math.max(0, l.timeMs - offsetMs), text: l.text }));
  shifted.sort((a, b) => a.timeMs - b.timeMs);
  return { lines: shifted, offsetMs, meta, synced: shifted.length > 0 };
}

/** Plain lyrics: split into display lines, dropping section markers like "[Chorus]". */
export function parsePlain(input: string): string[] {
  return input
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => !/^\[[^\]]*\]$/.test(l));
}
