/**
 * Playback clock (PRD §07 sync model):
 *   position = last reported position + (now − report time) × playback speed
 * measured on a monotonic clock, re-anchored on every PlayerState event.
 * A per-song offset (−2 s … +2 s, 100 ms steps) is applied on read.
 */
export interface ClockAnchor {
  positionMs: number;
  timestamp: number;
  speed: number;
  paused: boolean;
  durationMs: number;
}

export class PlaybackClock {
  private anchor: ClockAnchor = { positionMs: 0, timestamp: 0, speed: 1, paused: true, durationMs: 0 };

  private readonly now: () => number;

  constructor(now: () => number) {
    this.now = now;
  }

  reanchor(a: ClockAnchor): void {
    this.anchor = { ...a };
  }

  /** Raw position, no lyric offset. */
  position(at = this.now()): number {
    const a = this.anchor;
    const p = a.paused ? a.positionMs : a.positionMs + (at - a.timestamp) * a.speed;
    return Math.min(Math.max(0, p), a.durationMs || Number.POSITIVE_INFINITY);
  }

  /** Position for lyric lookup, with the per-song offset applied. */
  lyricPosition(offsetMs: number, at = this.now()): number {
    return this.position(at) + offsetMs;
  }

  get paused(): boolean {
    return this.anchor.paused;
  }

  get durationMs(): number {
    return this.anchor.durationMs;
  }
}

/** Clamp and snap a user offset to the PRD's range and step. */
export function normaliseOffset(ms: number): number {
  return Math.max(-2000, Math.min(2000, Math.round(ms / 100) * 100));
}
