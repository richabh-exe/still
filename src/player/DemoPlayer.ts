/**
 * A stand-in for the Spotify app. It keeps a queue, advances a clock and
 * emits PlayerState the way App Remote does: on every change, plus a periodic
 * heartbeat that re-anchors the lyric clock.
 */
import type { PlayerSource } from '../core/player';
import type { PlayerState, Track } from '../core/types';

const now = () => performance.now();

export class DemoPlayer implements PlayerSource {
  private listeners = new Set<(s: PlayerState) => void>();
  private index = 0;
  private positionMs = 0;
  private anchor = now();
  private paused = true;
  private shuffle = false;
  private repeat: PlayerState['repeat'] = 'context';
  private saved = new Set<string>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private order: number[];

  private readonly tracks: Track[];

  constructor(tracks: Track[], startIndex = 0) {
    this.tracks = tracks;
    this.index = startIndex;
    this.order = tracks.map((_, i) => i);
    this.timer = setInterval(() => this.heartbeat(), 1000);
  }

  private pos(): number {
    return this.paused ? this.positionMs : this.positionMs + (now() - this.anchor);
  }

  private snapshot(): PlayerState {
    const track = this.tracks[this.order[this.index]!] ?? null;
    return {
      track,
      positionMs: Math.min(this.pos(), track?.durationMs ?? 0),
      isPaused: this.paused,
      playbackSpeed: 1,
      shuffle: this.shuffle,
      repeat: this.repeat,
      saved: track ? this.saved.has(track.uri) : false,
      timestamp: now(),
    };
  }

  private emit(): void {
    const s = this.snapshot();
    for (const l of this.listeners) l(s);
  }

  private heartbeat(): void {
    const track = this.tracks[this.order[this.index]!];
    if (!track || this.paused) return;
    if (this.pos() >= track.durationMs) {
      if (this.repeat === 'track') this.load(this.index, true);
      else this.step(1, true);
      return;
    }
    // App Remote reports position periodically; re-anchoring guards drift.
    if (Math.random() < 0.2) this.emit();
  }

  private load(i: number, keepPlaying: boolean): void {
    this.index = (i + this.order.length) % this.order.length;
    this.positionMs = 0;
    this.anchor = now();
    this.paused = !keepPlaying;
    this.emit();
  }

  private step(dir: 1 | -1, auto = false): void {
    const last = this.index === this.order.length - 1;
    if (auto && last && this.repeat === 'off') {
      this.positionMs = this.tracks[this.order[this.index]!]!.durationMs;
      this.paused = true;
      this.emit();
      return;
    }
    this.load(this.index + dir, auto ? true : !this.paused);
  }

  subscribe(listener: (s: PlayerState) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  getState(): PlayerState {
    return this.snapshot();
  }

  play(): void {
    if (!this.paused) return;
    this.anchor = now();
    this.paused = false;
    this.emit();
  }

  pause(): void {
    if (this.paused) return;
    this.positionMs = this.pos();
    this.paused = true;
    this.emit();
  }

  togglePlay(): void {
    if (this.paused) this.play();
    else this.pause();
  }

  next(): void {
    this.step(1);
  }

  previous(): void {
    // Spotify behaviour: restart the track if more than 3 s in.
    if (this.pos() > 3000) this.seek(0);
    else this.step(-1);
  }

  seek(positionMs: number): void {
    const track = this.tracks[this.order[this.index]!];
    this.positionMs = Math.max(0, Math.min(positionMs, track?.durationMs ?? 0));
    this.anchor = now();
    this.emit();
  }

  setShuffle(on: boolean): void {
    const current = this.order[this.index]!;
    this.shuffle = on;
    if (on) {
      const rest = this.tracks.map((_, i) => i).filter((i) => i !== current);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j]!, rest[i]!];
      }
      this.order = [current, ...rest];
      this.index = 0;
    } else {
      this.order = this.tracks.map((_, i) => i);
      this.index = current;
    }
    this.emit();
  }

  cycleRepeat(): void {
    this.repeat = this.repeat === 'off' ? 'context' : this.repeat === 'context' ? 'track' : 'off';
    this.emit();
  }

  toggleSaved(): void {
    const track = this.tracks[this.order[this.index]!];
    if (!track) return;
    if (this.saved.has(track.uri)) this.saved.delete(track.uri);
    else this.saved.add(track.uri);
    this.emit();
  }

  /** Jump straight to a track (demo reel picker). */
  playIndex(i: number): void {
    const at = this.order.indexOf(i);
    this.load(at >= 0 ? at : i, true);
  }

  get queue(): Track[] {
    return this.order.map((i) => this.tracks[i]!);
  }

  get currentIndex(): number {
    return this.order[this.index]!;
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer);
    this.listeners.clear();
  }
}
