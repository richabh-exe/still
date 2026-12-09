/**
 * Palette extraction (FR-SC-03). A small, dependency-free take on Android's
 * Palette API: quantise → median cut → score swatches against targets.
 * Input is raw RGBA so it runs anywhere (canvas, Skia, a worker).
 */
import { clamp, hslToRgb, rgbToHsl } from './color';
import type { Palette, PaletteMetrics, RGB } from './types';

interface Swatch {
  rgb: RGB;
  pop: number;
  hsl: [number, number, number];
}

interface Bin {
  r: number;
  g: number;
  b: number;
  n: number;
}

const MAX_SWATCHES = 16;

/** Quantise to 5 bits/channel and collect populated bins with mean colours. */
function histogram(rgba: ArrayLike<number>, stride: number): Bin[] {
  const sums = new Map<number, Bin>();
  for (let i = 0; i < rgba.length; i += 4 * stride) {
    if (rgba[i + 3]! < 125) continue;
    const r = rgba[i]!, g = rgba[i + 1]!, b = rgba[i + 2]!;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const bin = sums.get(key);
    if (bin) {
      bin.r += r; bin.g += g; bin.b += b; bin.n++;
    } else {
      sums.set(key, { r, g, b, n: 1 });
    }
  }
  return [...sums.values()].map((s) => ({ r: s.r / s.n, g: s.g / s.n, b: s.b / s.n, n: s.n }));
}

function medianCut(bins: Bin[], max: number): Swatch[] {
  if (bins.length === 0) return [];
  let boxes: Bin[][] = [bins];
  const range = (box: Bin[]) => {
    let rmin = 255, rmax = 0, gmin = 255, gmax = 0, bmin = 255, bmax = 0;
    for (const c of box) {
      rmin = Math.min(rmin, c.r); rmax = Math.max(rmax, c.r);
      gmin = Math.min(gmin, c.g); gmax = Math.max(gmax, c.g);
      bmin = Math.min(bmin, c.b); bmax = Math.max(bmax, c.b);
    }
    const dr = rmax - rmin, dg = gmax - gmin, db = bmax - bmin;
    const widest: 'r' | 'g' | 'b' = dr >= dg && dr >= db ? 'r' : dg >= db ? 'g' : 'b';
    return { widest, size: Math.max(dr, dg, db) };
  };
  while (boxes.length < max) {
    // Split the box with the largest extent (weighted lightly by population).
    let best = -1, bestScore = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      const pop = box.reduce((s, c) => s + c.n, 0);
      const score = range(box).size * Math.sqrt(pop);
      if (score > bestScore) { bestScore = score; best = i; }
    });
    if (best < 0) break;
    const box = boxes[best]!;
    const { widest } = range(box);
    box.sort((a, b) => a[widest] - b[widest]);
    const total = box.reduce((s, c) => s + c.n, 0);
    let acc = 0, cut = 1;
    for (let i = 0; i < box.length - 1; i++) {
      acc += box[i]!.n;
      if (acc >= total / 2) { cut = i + 1; break; }
    }
    boxes = [...boxes.slice(0, best), box.slice(0, cut), box.slice(cut), ...boxes.slice(best + 1)];
  }
  return boxes.map((box) => {
    let r = 0, g = 0, b = 0, n = 0;
    for (const c of box) { r += c.r * c.n; g += c.g * c.n; b += c.b * c.n; n += c.n; }
    const rgb: RGB = [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
    return { rgb, pop: n, hsl: rgbToHsl(rgb) };
  });
}

interface Target {
  l: [number, number, number]; // min, target, max
  s: [number, number, number];
}

const T = {
  vibrant: { l: [0.3, 0.5, 0.7], s: [0.35, 1, 1] },
  lightVibrant: { l: [0.55, 0.74, 1], s: [0.35, 1, 1] },
  darkVibrant: { l: [0, 0.26, 0.45], s: [0.35, 1, 1] },
  muted: { l: [0.3, 0.5, 0.7], s: [0, 0.3, 0.4] },
  lightMuted: { l: [0.55, 0.74, 1], s: [0, 0.3, 0.4] },
  darkMuted: { l: [0, 0.26, 0.45], s: [0, 0.3, 0.4] },
} satisfies Record<string, Target>;

function pickTarget(sw: Swatch[], t: Target, used: Set<Swatch>): Swatch | undefined {
  const maxPop = Math.max(...sw.map((s) => s.pop), 1);
  let best: Swatch | undefined, bestScore = -1;
  for (const s of sw) {
    const [, sat, lum] = s.hsl;
    if (used.has(s)) continue;
    if (sat < t.s[0] || sat > t.s[2] || lum < t.l[0] || lum > t.l[2]) continue;
    const score = (1 - Math.abs(sat - t.s[1])) * 0.24 + (1 - Math.abs(lum - t.l[1])) * 0.52 + (s.pop / maxPop) * 0.24;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  if (best) used.add(best);
  return best;
}

/**
 * Extract the five-role palette from RGBA pixels. `stride` skips pixels
 * for speed (1 = every pixel).
 */
export function extractPalette(rgba: ArrayLike<number>, stride = 1): { palette: Palette; metrics: PaletteMetrics; swatches: RGB[] } {
  const swatches = medianCut(histogram(rgba, stride), MAX_SWATCHES);
  if (swatches.length === 0) {
    const grey: RGB = [40, 40, 44];
    return { palette: derive(grey), metrics: { brightness: 0.16, saturation: 0, warmth: 0.5, contrast: 0 }, swatches: [grey] };
  }
  const dominant = swatches.reduce((a, b) => (b.pop > a.pop ? b : a));
  const used = new Set<Swatch>();
  const vibrant = pickTarget(swatches, T.vibrant, used) ?? pickTarget(swatches, T.lightVibrant, used) ?? pickTarget(swatches, T.darkVibrant, used);
  const muted = pickTarget(swatches, T.muted, used) ?? pickTarget(swatches, T.darkMuted, used) ?? pickTarget(swatches, T.lightMuted, used);
  const light = pickTarget(swatches, T.lightVibrant, used) ?? pickTarget(swatches, T.lightMuted, used);
  const dark = pickTarget(swatches, T.darkMuted, used) ?? pickTarget(swatches, T.darkVibrant, used);

  const fallback = derive(dominant.rgb);
  const palette: Palette = {
    dominant: dominant.rgb,
    vibrant: vibrant?.rgb ?? fallback.vibrant,
    muted: muted?.rgb ?? fallback.muted,
    light: light?.rgb ?? fallback.light,
    dark: dark?.rgb ?? fallback.dark,
  };
  return { palette, metrics: metricsOf(swatches), swatches: swatches.map((s) => s.rgb) };
}

/** Build a full palette from one colour (used for fallbacks and generated art). */
export function derive(base: RGB): Palette {
  const [h, s, l] = rgbToHsl(base);
  return {
    dominant: base,
    vibrant: hslToRgb(h, clamp(Math.max(s, 0.55) + 0.15), clamp(l < 0.3 ? 0.5 : l, 0.4, 0.62)),
    muted: hslToRgb(h, clamp(s * 0.45, 0.08, 0.35), clamp(l, 0.35, 0.6)),
    light: hslToRgb(h, clamp(s * 0.6, 0.1, 0.6), 0.84),
    dark: hslToRgb(h, clamp(s * 0.7, 0.1, 0.55), 0.12),
  };
}

function metricsOf(sw: Swatch[]): PaletteMetrics {
  const total = sw.reduce((a, s) => a + s.pop, 0) || 1;
  let bright = 0, sat = 0, warmNum = 0, warmDen = 0;
  for (const s of sw) {
    const w = s.pop / total;
    const [h, sa, l] = s.hsl;
    bright += l * w;
    sat += sa * w;
    // Warm hues (reds → yellows) score 1, blues 0; weighted by how coloured they are.
    const warm = 0.5 + 0.5 * Math.cos(2 * Math.PI * (h - 0.08));
    warmNum += warm * sa * w;
    warmDen += sa * w;
  }
  let variance = 0;
  for (const s of sw) variance += (s.pop / total) * (s.hsl[2] - bright) ** 2;
  return {
    brightness: clamp(bright),
    saturation: clamp(sat),
    warmth: warmDen > 0.02 ? clamp(warmNum / warmDen) : 0.5,
    contrast: clamp(Math.sqrt(variance) * 3),
  };
}
