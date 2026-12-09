/**
 * The contract still needs from a playback bridge. On Android this is the
 * Kotlin Expo module wrapping Spotify App Remote; on the web, a Web API
 * poller; in this prototype, DemoPlayer. still never streams audio itself.
 */
import type { PlayerState } from './types';

export interface PlayerSource {
  subscribe(listener: (s: PlayerState) => void): () => void;
  getState(): PlayerState;
  play(): void;
  pause(): void;
  togglePlay(): void;
  next(): void;
  previous(): void;
  seek(positionMs: number): void;
  setShuffle(on: boolean): void;
  cycleRepeat(): void;
  toggleSaved(): void;
}
