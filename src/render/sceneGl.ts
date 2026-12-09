/**
 * Per-scene GL inputs: how each scene arranges the extracted palette for its
 * shader, plus seeded extras (Pulse's shapes, Tide's top wave).
 */
import { clamp, contrastRatio, ensureContrast, hslToRgb, mix, rgbToHsl, toVec3 } from '../core/color';
import { createRng, seedVec4, subSeed } from '../core/seed';
import type { Palette, RGB, SceneId } from '../core/types';

const CREAM: RGB = [243, 239, 230];

const withHsl = (c: RGB, f: (h: number, s: number, l: number) => [number, number, number]): RGB => {
  const [h, s, l] = rgbToHsl(c);
  return hslToRgb(...f(h, s, l));
};
const pastel = (c: RGB, minL = 0.62, maxS = 0.7): RGB => withHsl(c, (h, s, l) => [h, Math.min(s, maxS), Math.max(l, minL)]);
const darken = (c: RGB, l: number, sMax = 1): RGB => withHsl(c, (h, s) => [h, Math.min(s, sMax), l]);
const saturate = (c: RGB, s: number, l: number): RGB => withHsl(c, (h) => [h, s, l]);

/** Five colours per scene, in the order its shader expects. */
export function scenePalette(scene: SceneId, p: Palette): RGB[] {
  switch (scene) {
    case 'still':
      return [mix(p.dominant, p.vibrant, 0.5), mix(p.light, CREAM, 0.4), p.dominant, p.light, p.dark];
    case 'bloom':
      return [pastel(p.vibrant, 0.66), pastel(p.light, 0.8), pastel(p.muted, 0.7), pastel(p.dominant, 0.68), pastel(mix(p.light, p.vibrant, 0.5), 0.74)];
    case 'grain':
      return [p.dark, p.muted, p.vibrant, p.light, darken(p.dark, 0.05)];
    case 'pulse': {
      const field = rgbToHsl(p.dominant)[1] > 0.45 && rgbToHsl(p.dominant)[2] > 0.18 ? p.dominant : saturate(p.vibrant, 0.85, 0.45);
      const candidates: RGB[] = [p.light, p.vibrant, p.dominant, p.muted, p.dark, CREAM, [12, 12, 16]];
      const byContrast = [...candidates].sort((a, b) => contrastRatio(b, field) - contrastRatio(a, field));
      const ink = ensureContrast(byContrast[0]!, field, 3);
      const second = ensureContrast(byContrast.find((c) => c !== byContrast[0] && contrastRatio(c, field) > 2.2) ?? ink, field, 3);
      return [field, ink, second, darken(field, clamp(rgbToHsl(field)[2] * 0.55, 0.06, 0.3)), ink];
    }
    case 'neon': {
      // Velvet: two soft stage lights from the cover, a deep room, a darker floor.
      const warm = saturate(p.vibrant, Math.min(0.72, Math.max(0.4, rgbToHsl(p.vibrant)[1])), 0.52);
      const [h] = rgbToHsl(warm);
      // The partner light: the palette colour furthest round the wheel, or a gentle split complement.
      const others = [p.light, p.muted, p.dominant].filter((c) => rgbToHsl(c)[1] > 0.25);
      const far = others.sort((a, b) => hueGap(rgbToHsl(b)[0], h) - hueGap(rgbToHsl(a)[0], h))[0];
      const cool = far && hueGap(rgbToHsl(far)[0], h) > 0.15 ? saturate(far, 0.6, 0.5) : hslToRgb(h + 0.38, 0.55, 0.5);
      const room = darken(mix(p.dark, warm, 0.18), 0.075, 0.45);
      return [warm, cool, mix(warm, cool, 0.5), room, darken(p.dark, 0.035, 0.3)];
    }
    case 'paper': {
      const paper = withHsl(mix(p.light, CREAM, 0.65), (hh, s) => [hh, Math.min(s, 0.3), 0.92]);
      const ink = darken(p.dark, 0.1, 0.35);
      const accent = ensureContrast(saturate(p.vibrant, 0.72, 0.45), paper, 3.2);
      return [paper, ink, accent, mix(paper, ink, 0.12), CREAM];
    }
    case 'vinyl': {
      const room = darken(mix(p.dark, [52, 30, 18], 0.55), 0.1, 0.5);
      return [room, mix(p.light, [255, 214, 160], 0.55), p.vibrant, darken(room, 0.05), [8, 6, 5]];
    }
    case 'tide': {
      // Dusk: a deep sky warming to a glow at the horizon, a low sun, and ridges
      // from hazy (far) to near-black (near) so cream type stays legible (FR-SC-04).
      const tone = (c: RGB, l: number, sMax = 0.55) => withHsl(c, (hh, s) => [hh, clamp(s, 0.18, sMax), l]);
      const sky = tone(mix(p.dark, [28, 30, 72], 0.5), 0.1, 0.5);
      const glow = tone(mix(p.vibrant, [236, 132, 96], 0.45), 0.34, 0.62);
      const sun = tone(mix(p.light, [255, 222, 184], 0.55), 0.84, 0.8);
      const farRidge = tone(mix(glow, p.muted, 0.5), 0.24, 0.4);
      const nearRidge = tone(mix(p.dark, sky, 0.4), 0.045, 0.4);
      return [sky, glow, sun, farRidge, nearRidge];
    }
    case 'cipher': {
      const wall = darken(mix(p.dark, [44, 40, 37], 0.55), 0.13, 0.22);
      const spray = saturate(p.vibrant, 0.85, 0.52);
      const paper = withHsl(mix(p.light, [222, 213, 194], 0.6), (hh, s) => [hh, Math.min(s, 0.25), 0.5]);
      const over = saturate(mix(p.vibrant, p.light, 0.45), 0.7, 0.62);
      return [wall, spray, paper, over, [6, 6, 7]];
    }
    case 'monsoon': {
      const night = darken(mix(p.dark, [12, 16, 32], 0.55), 0.09, 0.5);
      const lightA = saturate(mix(p.vibrant, [255, 168, 92], 0.35), 0.75, 0.56);
      const lightB = saturate(mix(p.light, [140, 172, 255], 0.4), 0.6, 0.62);
      const glass = withHsl(mix(p.muted, [178, 190, 214], 0.5), (hh, s) => [hh, Math.min(s, 0.3), 0.42]);
      return [night, lightA, lightB, glass, [3, 4, 9]];
    }
    case 'studio':
      return [darken(p.dark, 0.1), p.vibrant, p.vibrant, p.light, [8, 8, 10]];
  }
}

const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 1;
  return Math.min(d, 1 - d);
};

export function paletteUniform(colors: RGB[]): Float32Array {
  const out = new Float32Array(15);
  colors.slice(0, 5).forEach((c, i) => out.set(toVec3(c), i * 3));
  return out;
}

export interface ArtRect {
  /** uv, y measured from the bottom like gl_FragCoord. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Pulse: four seeded shapes placed away from the artwork and from every text
 * or control zone (rects in uv, y from the bottom). A shape that cannot find
 * clear space is dropped rather than allowed to sit under words.
 */
export function pulseShapes(seed: number, art: ArtRect, aspect: number, avoid: ArtRect[] = []): Float32Array {
  const rng = createRng(subSeed(seed, 'pulse-shapes'));
  const out = new Float32Array(16);
  const hits = (x: number, y: number, rx: number, ry: number, r: ArtRect, pad: number) =>
    x + rx > r.x - pad && x - rx < r.x + r.w + pad && y + ry > r.y - pad && y - ry < r.y + r.h + pad;
  // Shapes rotate and kick by 16 %: a diamond's corner reaches ~1.23 × size.
  const placed: Array<{ x: number; y: number; r: number }> = [];
  for (let i = 0; i < 4; i++) {
    const size = rng.range(0.028, 0.05) * (aspect < 1 ? 1 : 1.15);
    const ry = size * 1.25, rx = ry / aspect;
    let ok = false, x = 0, y = 0;
    for (let tries = 0; tries < 160 && !ok; tries++) {
      x = rng.range(0.06, 0.94);
      y = rng.range(0.08, 0.95);
      ok =
        !hits(x, y, rx, ry, art, 0.04) &&
        !avoid.some((r) => hits(x, y, rx, ry, r, 0.015)) &&
        // Never touch another shape: centre distance (aspect-correct) beats both radii plus a gap.
        placed.every((o) => Math.hypot((x - o.x) * aspect, y - o.y) > ry + o.r + 0.05);
    }
    if (ok) placed.push({ x, y, r: ry });
    out.set([x, y, ok ? size : 0, i % 4], i * 4);
  }
  return out;
}

export interface TideWave {
  amp: number;
  freq: number;
  speed: number;
  phase: number;
}

export function tideWave(seed: number): TideWave {
  const r = createRng(subSeed(seed, 'tide'));
  return { amp: r.range(0.008, 0.014), freq: r.range(4.5, 7), speed: r.range(0.16, 0.26), phase: r.range(0, Math.PI * 2) };
}

/** JS mirror of topWave() in tide.frag — returns uv y (from bottom). */
export function tideWaveY(xAspect: number, t: number, horizon: number, w: TideWave): number {
  return horizon + w.amp * (Math.sin(xAspect * w.freq + t * w.speed + w.phase) * 0.7 + Math.sin(xAspect * w.freq * 2.3 + t * w.speed * 1.3 + w.phase * 1.7) * 0.3);
}

/** 0 by day, 1 deep night; ramps 21→22 h and 5→6 h. */
export function nightAmount(hour: number): number {
  if (hour >= 22 || hour < 5) return 1;
  if (hour >= 21) return hour - 21;
  if (hour < 6) return 1 - (hour - 5);
  return 0;
}

export { seedVec4 };
