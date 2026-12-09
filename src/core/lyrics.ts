/**
 * Lyric timing helpers: active line lookup, interludes (gaps > 6 s get the
 * breathing dots; gaps > 20 s hand the screen to the scene) and density.
 */
import type { LyricLine } from './types';

export const INTERLUDE_MS = 6000;
export const HAND_TO_SCENE_MS = 20000;

/** Index of the line whose time has most recently passed, or −1 before the first. */
export function activeIndex(lines: readonly LyricLine[], posMs: number): number {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid]!.timeMs <= posMs) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

export interface Interlude {
  /** 0..1 progress toward the next line. */
  progress: number;
  remainingMs: number;
  gapMs: number;
  /** Gap long enough that lyrics step aside for the scene. */
  handToScene: boolean;
}

/**
 * When the current position sits in a long gap (an intro, a solo, or an
 * empty timed line), describe it. The gap is measured from the start of the
 * silence: the previous line's time if it is empty, else the time the
 * previous line could reasonably finish (≈ its own duration, capped at 4 s).
 */
export function interludeAt(lines: readonly LyricLine[], posMs: number): Interlude | null {
  if (lines.length === 0) return null;
  const i = activeIndex(lines, posMs);
  const next = lines[i + 1];
  if (!next) return null;
  const prev = i >= 0 ? lines[i]! : null;
  const start = prev === null ? 0 : prev.text === '' ? prev.timeMs : prev.timeMs + Math.min(4000, Math.max(1500, (next.timeMs - prev.timeMs) * 0.35));
  const gap = next.timeMs - (prev === null ? 0 : prev.timeMs);
  if (gap <= INTERLUDE_MS || posMs < start) return null;
  const span = next.timeMs - start;
  return {
    progress: Math.min(1, Math.max(0, (posMs - start) / span)),
    remainingMs: next.timeMs - posMs,
    gapMs: gap,
    handToScene: gap > HAND_TO_SCENE_MS,
  };
}

/** Lines per minute across the sung part of the song (for Paper). */
export function lyricDensity(lines: readonly LyricLine[]): number | undefined {
  const sung = lines.filter((l) => l.text.length > 0);
  if (sung.length < 4) return undefined;
  const spanMin = (sung[sung.length - 1]!.timeMs - sung[0]!.timeMs) / 60000;
  return spanMin > 0 ? sung.length / spanMin : undefined;
}

/** Progress (0..1) through the active line — drives the left-to-right fill. */
export function lineProgress(lines: readonly LyricLine[], idx: number, posMs: number): number {
  const cur = lines[idx];
  if (!cur) return 0;
  const next = lines[idx + 1];
  const end = next ? Math.min(next.timeMs, cur.timeMs + 6000) : cur.timeMs + 4000;
  return Math.min(1, Math.max(0, (posMs - cur.timeMs) / Math.max(1, end - cur.timeMs)));
}

/**
 * The line a scrolling lyric list should hold in view: the one being sung,
 * else (in an instrumental gap or on an empty timed line) the next one to
 * sing, so it can be read ahead. Never jumps back to the top.
 */
export function anchorLine(lines: readonly LyricLine[], index: number, inGap: boolean): number {
  if (index >= 0 && !inGap && lines[index]?.text) return index;
  for (let i = Math.max(0, index + 1); i < lines.length; i++) if (lines[i]!.text) return i;
  // Past the last line: stay on the last sung one.
  for (let i = Math.min(index, lines.length - 1); i >= 0; i--) if (lines[i]!.text) return i;
  return -1;
}
