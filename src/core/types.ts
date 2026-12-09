/**
 * Shared, platform-free types. Nothing in src/core may import from the DOM,
 * React or a renderer — this folder is meant to move into the Android app
 * (React Native) and the PWA unchanged.
 */

export type SceneId =
  | 'still'
  | 'bloom'
  | 'grain'
  | 'pulse'
  | 'neon'
  | 'paper'
  | 'vinyl'
  | 'tide'
  | 'cipher'
  | 'monsoon'
  | 'studio';

export type RGB = readonly [number, number, number]; // 0..255

export interface Palette {
  dominant: RGB;
  vibrant: RGB;
  muted: RGB;
  light: RGB;
  dark: RGB;
}

/** Summary numbers the scene engine reads from a palette (all 0..1). */
export interface PaletteMetrics {
  brightness: number;
  saturation: number;
  warmth: number;
  contrast: number;
}

/** Mirrors the fields of Spotify App Remote's PlayerState that still uses. */
export interface Track {
  uri: string;
  name: string;
  artist: string;
  album: string;
  durationMs: number;
  imageUri?: string;
  isEpisode?: boolean;
  /** Spotify extras (absent for demo tracks). */
  artists?: Array<{ id?: string; name: string }>;
  albumUri?: string;
  imageUrl?: string;
  releaseYear?: number;
}

export interface PlayerState {
  track: Track | null;
  positionMs: number;
  isPaused: boolean;
  playbackSpeed: number;
  shuffle: boolean;
  repeat: 'off' | 'context' | 'track';
  saved: boolean;
  /** Monotonic timestamp (ms) at which positionMs was true. */
  timestamp: number;
}

/** Everything the engine can know about a song. Every field is optional. */
export interface MoodSignals {
  palette?: PaletteMetrics;
  tempo?: number;
  energy?: number;
  valence?: number;
  acousticness?: number;
  instrumentalness?: number;
  tags?: string[];
  releaseYear?: number;
  /** Lyric lines per minute. */
  lyricDensity?: number;
  /** Hour of day, 0..23.99 */
  hour?: number;
  isEpisode?: boolean;
}

export type LyricStyle = 'caption' | 'ribbon' | 'quote' | 'glow' | 'italic' | 'snap' | 'typewriter' | 'wave' | 'stamp' | 'tears' | 'none';

export interface LyricLine {
  timeMs: number;
  text: string;
}

export type LyricsState =
  | { kind: 'loading' }
  | { kind: 'synced'; lines: LyricLine[] }
  | { kind: 'plain'; text: string[] }
  | { kind: 'instrumental' }
  | { kind: 'not-found' }
  | { kind: 'podcast' };

export type SceneMode = 'auto' | 'pinned' | 'sequence' | 'shuffle';
