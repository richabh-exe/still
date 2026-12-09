/**
 * A Frame is one song rendered inside one scene: Scene × seed × palette.
 * This module gathers everything about a track (artwork, palette, lyrics,
 * signals) and derives the chrome colours that keep text legible (FR-SC-04).
 */
import { contrastRatio, ensureContrast, luminance, mix, toHex, toVec3 } from '../core/color';
import type { Choice } from '../core/engine';
import { lyricDensity } from '../core/lyrics';
import { parseLrc, parsePlain } from '../core/lrc';
import { extractPalette } from '../core/palette';
import { frameCode, seedFromUri, seedVec4 } from '../core/seed';
import type { LyricsState, MoodSignals, Palette, PaletteMetrics, RGB, SceneId, Track } from '../core/types';
import type { DemoTrack } from '../data/demo';
import { artworkFromUrl, generateCover, type Artwork } from '../render/covers';
import { cachedSignals, networkSignals } from '../library/enrich';
import { paletteUniform, scenePalette, tideWave } from '../render/sceneGl';
import type { FrameParams } from '../render/StageRenderer';

export interface TrackData {
  track: FrameTrack;
  seed: number;
  code: string;
  artwork: Artwork;
  palette: Palette;
  metrics: PaletteMetrics;
  swatches: RGB[];
  lyrics: LyricsState;
  signals: MoodSignals;
  paletteMs: number;
}

export interface Frame extends TrackData {
  sceneId: SceneId;
  choice: Choice;
  chrome: Chrome;
  gl: FrameParams;
}

export interface Chrome {
  /** Approximate colour behind the text in this scene. */
  bg: RGB;
  ink: RGB;
  ink2: RGB;
  accent: RGB;
  /** True when the text needed a scrim to pass 4.5:1. */
  scrim: boolean;
  dark: boolean;
  /** Decorative glows: Bloom's tinted shadow, Neon's second tube. */
  glow: RGB;
  glow2: RGB;
}

const CREAM: RGB = [243, 239, 230];
const INK: RGB = [20, 18, 22];

const artCache = new Map<string, Promise<Artwork>>();

export function lyricsFor(track: DemoTrack): LyricsState {
  if (track.isEpisode) return { kind: 'podcast' };
  switch (track.lyrics.kind) {
    case 'lrc': {
      const parsed = parseLrc(track.lyrics.text);
      return parsed.synced ? { kind: 'synced', lines: parsed.lines } : { kind: 'plain', text: parsePlain(track.lyrics.text) };
    }
    case 'plain':
      return { kind: 'plain', text: parsePlain(track.lyrics.text) };
    case 'instrumental':
      return { kind: 'instrumental' };
    default:
      return { kind: 'not-found' };
  }
}

export type FrameTrack = Track & { trackNumber?: number };

const isDemo = (t: Track): t is DemoTrack => 'cover' in t;

/** Cover for any track: demo recipe, Spotify URL, or a seed-generated cover (FR-SC-09). */
export function artworkFor(track: Track): Promise<Artwork> {
  let p = artCache.get(track.uri);
  if (!p) {
    const seed = seedFromUri(track.uri);
    p = isDemo(track)
      ? generateCover(seed, track.cover)
      : track.imageUrl
        ? artworkFromUrl(track.imageUrl).catch(() => generateCover(seed))
        : generateCover(seed);
    artCache.set(track.uri, p);
  }
  return p;
}

export async function loadTrackData(track: Track, override?: Artwork, demo?: DemoTrack): Promise<TrackData> {
  const seed = seedFromUri(track.uri);
  const spotify = !demo && !isDemo(track);
  // Network signals run alongside the artwork, inside the PRD's budget.
  const netP = spotify ? networkSignals(track) : Promise.resolve({});
  const artwork = override ?? (await artworkFor(demo ?? track));
  const t0 = performance.now();
  const { palette, metrics, swatches } = extractPalette(artwork.sample);
  const paletteMs = performance.now() - t0;
  const lyrics: LyricsState = demo ? lyricsFor(demo) : isDemo(track) ? lyricsFor(track) : { kind: 'loading' };
  const hour = new Date().getHours() + new Date().getMinutes() / 60;
  const base: Partial<MoodSignals> = demo ? demo.signals : isDemo(track) ? track.signals : { ...cachedSignals(track), ...(await netP) };
  const signals: MoodSignals = {
    ...base,
    palette: metrics,
    hour,
    lyricDensity: lyrics.kind === 'synced' ? lyricDensity(lyrics.lines) : undefined,
    isEpisode: track.isEpisode,
  };
  const t: FrameTrack = demo ? { ...demo } : { ...track };
  return { track: t, seed, code: frameCode(seed), artwork, palette, metrics, swatches, lyrics, signals, paletteMs };
}

/** The colour text actually sits on in each scene, for contrast decisions. */
function textBackground(scene: SceneId, p: Palette): RGB {
  const sp = scenePalette(scene, p);
  switch (scene) {
    case 'bloom':
      return mix(mix(sp[0]!, sp[1]!, 0.5), mix(sp[2]!, sp[3]!, 0.5), 0.5);
    case 'paper':
    case 'pulse':
      return sp[0]!;
    case 'tide':
      // Text sits on the ridges (phone, poster) or the low sky (cinema): judge against the lighter.
      return mix(sp[1]!, sp[3]!, 0.5);
    case 'neon':
      return mix(sp[3]!, sp[4]!, 0.5);
    case 'grain':
      return [26, 25, 24];
    case 'vinyl':
    case 'cipher':
    case 'monsoon':
      return sp[0]!;
    default:
      return [14, 13, 17];
  }
}

export function chromeFor(scene: SceneId, p: Palette, highContrast = false): Chrome {
  const bg = textBackground(scene, p);
  const darkBg = luminance(bg) < 0.32;
  let ink: RGB = darkBg ? CREAM : scene === 'paper' ? scenePalette('paper', p)[1]! : INK;
  if (scene === 'pulse') ink = scenePalette('pulse', p)[1]!;
  ink = ensureContrast(ink, bg, highContrast ? 7 : 4.5);
  const scrim = contrastRatio(ink, bg) < (highContrast ? 7 : 4.5);
  const ink2 = ensureContrast(mix(ink, bg, 0.32), bg, 4.5);
  const accentBase = scene === 'neon' ? scenePalette('neon', p)[0]! : scene === 'paper' ? scenePalette('paper', p)[2]! : scene === 'tide' ? scenePalette('tide', p)[2]! : p.vibrant;
  const accent = ensureContrast(accentBase, bg, 3);
  const glow2 = scene === 'neon' ? scenePalette('neon', p)[1]! : p.light;
  return { bg, ink, ink2, accent, scrim, dark: darkBg, glow: p.vibrant, glow2 };
}

export function glParams(scene: SceneId, data: TrackData, energy = 0.5): FrameParams {
  const w = tideWave(data.seed);
  return {
    key: `${data.track.uri}|${scene}|${data.artwork.url}`,
    scene,
    pal: paletteUniform(scenePalette(scene, data.palette)),
    seed: seedVec4(data.seed),
    energy,
    shapes: new Float32Array(16),
    wave: [w.amp, w.freq, w.speed, w.phase],
    edge: toVec3(mix(data.palette.light, data.palette.vibrant, 0.35)),
  };
}

export function cssVars(c: Chrome): Record<string, string> {
  return {
    '--ink': toHex(c.ink),
    '--ink-2': toHex(c.ink2),
    '--accent': toHex(c.accent),
    '--scene-bg': toHex(c.bg),
    '--ink-rgb': c.ink.join(' '),
    '--bg-rgb': c.bg.join(' '),
    '--accent-rgb': c.accent.join(' '),
    '--glow-rgb': c.glow.join(' '),
    '--glow2': toHex(c.glow2),
  };
}
