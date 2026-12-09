import type { SequenceKind } from '../core/engine';
import { REEL } from '../core/scenes';
import type { SceneId, SceneMode } from '../core/types';

export type MotionSetting = 'system' | 'full' | 'reduced' | 'off';
export type LyricSize = 'S' | 'M' | 'L' | 'XL';
export type PreviewDevice = 'window' | 'phone' | 'poster' | 'cinema';
export type BeatIntensity = 'off' | 'subtle' | 'full';

export interface Settings {
  mode: SceneMode;
  pinned: SceneId;
  sequence: SequenceKind;
  varietyBoost: boolean;
  enabled: SceneId[];
  showLyrics: boolean;
  lyricSize: LyricSize;
  highContrast: boolean;
  motion: MotionSetting;
  fpsCap: 60 | 30;
  keepAwake: boolean;
  stageClock: boolean;
  debug: boolean;
  /** How strongly scenes move with the beat. */
  beat: BeatIntensity;
  /** Listen mode: lock the beat to kicks heard by the microphone. */
  listen: boolean;
  /** Single-key shortcuts can be turned off (WCAG 2.1.4). */
  shortcuts: boolean;
  preview: PreviewDevice;
  /** Scenes the user has seen offered; new scenes are switched on when they ship. */
  knownScenes: SceneId[];
  /** Windows app: closing the window keeps still playing in the tray. */
  closeToTray: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  mode: 'auto',
  pinned: 'still',
  sequence: 'rotate',
  varietyBoost: true,
  enabled: [...REEL],
  showLyrics: true,
  lyricSize: 'M',
  highContrast: false,
  motion: 'system',
  fpsCap: 60,
  keepAwake: true,
  stageClock: false,
  debug: false,
  beat: 'subtle',
  listen: false,
  shortcuts: true,
  preview: 'window',
  knownScenes: [...REEL],
  closeToTray: true,
};

/** Saved settings from an older reel: enable scenes that did not exist then. */
export function migrateSettings(s: Settings, savedKnown: SceneId[] | undefined, hadSaved: boolean): Settings {
  if (!hadSaved) return s;
  const known = new Set(savedKnown ?? ['still', 'bloom', 'grain', 'pulse', 'neon', 'paper', 'vinyl', 'tide']);
  const added = REEL.filter((id) => !known.has(id));
  return added.length ? { ...s, enabled: [...new Set([...s.enabled, ...added])], knownScenes: [...REEL] } : s;
}

/** Per-track choices, keyed by track URI (stand-in for the scene_choice and lyrics_cache tables). */
export interface TrackPrefs {
  picks: Record<string, SceneId>;
  excluded: Record<string, SceneId[]>;
  offsets: Record<string, number>;
  /** Tap-to-sync results per track. */
  beats?: Record<string, { bpm: number; offsetMs: number }>;
}

export const DEFAULT_PREFS: TrackPrefs = { picks: {}, excluded: {}, offsets: {}, beats: {} };

export const BEAT_GAIN: Record<BeatIntensity, number> = { off: 0, subtle: 0.5, full: 1 };

export const LYRIC_SCALE: Record<LyricSize, number> = { S: 0.86, M: 1, L: 1.18, XL: 1.4 };
