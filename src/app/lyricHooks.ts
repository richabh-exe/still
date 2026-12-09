import { useEffect, useRef, useState } from 'react';
import { activeIndex, interludeAt, type Interlude } from '../core/lyrics';
import type { LyricLine } from '../core/types';
import { onTick, type TickFn } from '../platform/ticker';
import { useStill } from './StillProvider';

/** Subscribe a callback to the master clock for the component's lifetime. */
export function useTick(fn: TickFn): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => onTick((n, d) => ref.current(n, d)), []);
}

export interface LineState {
  index: number;
  /** Present while a gap > 6 s is in progress. */
  interlude: Pick<Interlude, 'handToScene' | 'gapMs'> | null;
}

/**
 * Active lyric line, updated only when it changes. Uses the per-song offset
 * so a drifting file can be corrected (FR-LY-10).
 */
export function useActiveLine(lines: readonly LyricLine[] | null): LineState {
  const { clock, offsetMs } = useStill();
  const [state, setState] = useState<LineState>({ index: -1, interlude: null });
  const cur = useRef(state);
  useTick(() => {
    if (!lines || lines.length === 0) return;
    const pos = clock.lyricPosition(offsetMs);
    const index = activeIndex(lines, pos);
    const il = interludeAt(lines, pos);
    const interlude = il ? { handToScene: il.handToScene, gapMs: il.gapMs } : null;
    const prev = cur.current;
    if (prev.index !== index || !!prev.interlude !== !!interlude || prev.interlude?.handToScene !== interlude?.handToScene) {
      cur.current = { index, interlude };
      setState(cur.current);
    }
  });
  useEffect(() => {
    cur.current = { index: -1, interlude: null };
    setState(cur.current);
  }, [lines]);
  return state;
}

/** Lines from the current lyric state, or null. */
export function useSyncedLines(): LyricLine[] | null {
  const { lyrics } = useStill();
  return lyrics.kind === 'synced' ? lyrics.lines : null;
}
