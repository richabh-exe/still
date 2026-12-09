/**
 * Seed-generated covers (FR-SC-09: "A seed-based abstract cover is drawn.
 * Never show a grey placeholder."). The same seed always develops the same
 * picture. Demo tracks pass a recipe so their colours suit the song; tracks
 * with no recipe get a family and a harmonious palette from the seed alone.
 */
import { fromHex, hslToRgb, mix, rgba, toHex } from '../core/color';
import { createRng, subSeed, type Rng } from '../core/seed';
import type { RGB } from '../core/types';
import type { CoverFamily, CoverRecipe } from '../data/demo';

export const COVER_SIZE = 640;
const PALETTE_SAMPLE = 96;

export interface Artwork {
  /** Object URL of a PNG for <img>. */
  url: string;
  /** Small RGBA sample for palette extraction. */
  sample: Uint8ClampedArray;
  source: 'generated' | 'image';
}

const canvas = (w: number, h = w) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: false })!;

function toBlobUrl(c: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve) => {
    c.toBlob((b) => resolve(b ? URL.createObjectURL(b) : c.toDataURL('image/png')), 'image/png');
  });
}

function sampleOf(c: HTMLCanvasElement): Uint8ClampedArray {
  const s = canvas(PALETTE_SAMPLE);
  const x = s.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(c, 0, 0, PALETTE_SAMPLE, PALETTE_SAMPLE);
  return x.getImageData(0, 0, PALETTE_SAMPLE, PALETTE_SAMPLE).data;
}

/** Monochrome film grain, signed around mid-grey. */
function grain(x: CanvasRenderingContext2D, amount: number, rng: Rng) {
  const S = x.canvas.width;
  const img = x.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() + rng() - 1) * amount;
    d[i] = d[i]! + n;
    d[i + 1] = d[i + 1]! + n;
    d[i + 2] = d[i + 2]! + n;
  }
  x.putImageData(img, 0, 0);
}

function vignette(x: CanvasRenderingContext2D, strength: number) {
  const S = x.canvas.width;
  const g = x.createRadialGradient(S / 2, S / 2, S * 0.25, S / 2, S / 2, S * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
}

function glow(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, c: RGB, a: number) {
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, rgba(c, a));
  g.addColorStop(0.45, rgba(c, a * 0.45));
  g.addColorStop(1, rgba(c, 0));
  x.fillStyle = g;
  x.fillRect(0, 0, x.canvas.width, x.canvas.height);
}

/** A soft horizontal band whose top edge is a sum of seeded sines. */
function waveBand(x: CanvasRenderingContext2D, y0: number, amp: number, freq: number, phase: number, c: RGB | string) {
  const S = x.canvas.width;
  x.beginPath();
  x.moveTo(0, S);
  for (let px = 0; px <= S; px += 8) {
    const t = px / S;
    const y = y0 + amp * (Math.sin(t * Math.PI * 2 * freq + phase) * 0.7 + Math.sin(t * Math.PI * 2 * freq * 2.3 + phase * 1.7) * 0.3);
    x.lineTo(px, y);
  }
  x.lineTo(S, S);
  x.closePath();
  x.fillStyle = typeof c === 'string' ? c : toHex(c);
  x.fill();
}

type Painter = (x: CanvasRenderingContext2D, c: RGB[], rng: Rng, recipe?: CoverRecipe) => void | Promise<void>;

const S = COVER_SIZE;

const painters: Record<CoverFamily, Painter> = {
  orb(x, c, rng) {
    const [base, a, b, d] = [c[0]!, c[1]!, c[2]!, c[3] ?? c[1]!];
    const ang = rng.range(0, Math.PI * 2);
    const g = x.createLinearGradient(S / 2 + Math.cos(ang) * S * 0.6, S / 2 + Math.sin(ang) * S * 0.6, S / 2 - Math.cos(ang) * S * 0.6, S / 2 - Math.sin(ang) * S * 0.6);
    g.addColorStop(0, toHex(base));
    g.addColorStop(1, toHex(mix(base, b, 0.35)));
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
    x.globalCompositeOperation = 'screen';
    glow(x, S * rng.range(0.55, 0.8), S * rng.range(0.2, 0.45), S * rng.range(0.5, 0.65), a, 0.95);
    glow(x, S * rng.range(0.2, 0.45), S * rng.range(0.6, 0.85), S * rng.range(0.45, 0.6), b, 0.85);
    glow(x, S * rng.range(0.7, 0.95), S * rng.range(0.75, 0.95), S * 0.32, d, 0.55);
    x.globalCompositeOperation = 'source-over';
    // A single drawn aperture — the "lens" mark.
    x.strokeStyle = 'rgba(243,239,230,0.38)';
    x.lineWidth = 1.5;
    x.beginPath();
    x.arc(S * rng.range(0.28, 0.72), S * rng.range(0.28, 0.72), S * rng.range(0.12, 0.2), 0, Math.PI * 2);
    x.stroke();
    grain(x, 14, rng);
    vignette(x, 0.35);
  },

  horizon(x, c, rng) {
    const [pink, lav, peach, rose, cream] = [c[0]!, c[1]!, c[2]!, c[3] ?? c[0]!, c[4] ?? [255, 244, 234]];
    const sky = x.createLinearGradient(0, 0, 0, S);
    sky.addColorStop(0, toHex(mix(cream as RGB, lav, 0.35)));
    sky.addColorStop(0.45, toHex(pink));
    sky.addColorStop(1, toHex(peach));
    x.fillStyle = sky;
    x.fillRect(0, 0, S, S);
    x.filter = 'blur(14px)';
    const sx = S * rng.range(0.3, 0.7), sy = S * rng.range(0.34, 0.46);
    x.fillStyle = toHex(mix(cream as RGB, peach, 0.2));
    x.beginPath();
    x.arc(sx, sy, S * 0.15, 0, Math.PI * 2);
    x.fill();
    x.filter = 'blur(10px)';
    waveBand(x, S * 0.56, S * 0.035, rng.range(0.8, 1.4), rng.range(0, 6), mix(lav, cream as RGB, 0.25));
    waveBand(x, S * 0.66, S * 0.04, rng.range(0.6, 1.2), rng.range(0, 6), mix(rose, lav, 0.35));
    waveBand(x, S * 0.78, S * 0.03, rng.range(1, 1.8), rng.range(0, 6), mix(rose, peach, 0.3));
    waveBand(x, S * 0.9, S * 0.02, rng.range(1, 2), rng.range(0, 6), mix(peach, cream as RGB, 0.2));
    x.filter = 'none';
    grain(x, 7, rng);
  },

  async type(x, c, rng, recipe) {
    const [paper, ink, red, grey] = [c[0]!, c[1]!, c[2]!, c[3] ?? c[1]!];
    x.fillStyle = toHex(paper);
    x.fillRect(0, 0, S, S);
    try {
      await document.fonts.load(`400 ${S}px "Instrument Serif"`);
      await document.fonts.load(`italic 400 40px "Instrument Serif"`);
    } catch {
      /* fall back to the default serif */
    }
    x.fillStyle = toHex(ink);
    x.font = `400 ${S * 1.12}px "Instrument Serif", Georgia, serif`;
    x.textBaseline = 'alphabetic';
    x.fillText(recipe?.word ?? 'S', -S * rng.range(0.04, 0.12), S * rng.range(0.98, 1.06));
    // Rule and folio.
    x.fillStyle = toHex(red);
    x.fillRect(S * 0.08, S * 0.1, S * 0.84, 3);
    x.fillRect(S * 0.08, S * 0.135, S * 0.05, S * 0.05);
    x.font = `italic 400 ${S * 0.06}px "Instrument Serif", Georgia, serif`;
    x.fillText('issue 04', S * 0.16, S * 0.18);
    // Faux columns of body copy.
    x.fillStyle = rgba(grey, 0.7);
    const colX = S * rng.range(0.56, 0.62);
    for (let i = 0; i < 9; i++) {
      const w = S * (0.3 - (i === 8 ? 0.12 : rng.range(0, 0.04)));
      x.fillRect(colX, S * 0.3 + i * S * 0.035, w, S * 0.012);
    }
    grain(x, 6, rng);
  },

  bauhaus(x, c, rng) {
    const [field, lime, dark, white] = [c[0]!, c[1]!, c[2]!, c[3] ?? [255, 255, 255]];
    x.fillStyle = toHex(field);
    x.fillRect(0, 0, S, S);
    const cell = S / 4;
    // Anchor: a big quarter circle from a seeded corner.
    const corner = rng.int(0, 3);
    const cx = corner % 2 === 0 ? 0 : S, cy = corner < 2 ? 0 : S;
    x.fillStyle = toHex(lime);
    x.beginPath();
    x.moveTo(cx, cy);
    x.arc(cx, cy, cell * 2.6, 0, Math.PI * 2);
    x.fill();
    const shapes = rng.int(4, 6);
    for (let i = 0; i < shapes; i++) {
      const gx = rng.int(0, 3) * cell, gy = rng.int(0, 3) * cell;
      const col = rng.pick([lime, dark, white as RGB, dark]);
      x.fillStyle = toHex(col);
      const kind = rng.int(0, 3);
      x.beginPath();
      if (kind === 0) x.arc(gx + cell / 2, gy + cell / 2, cell * 0.42, 0, Math.PI * 2);
      else if (kind === 1) x.rect(gx + cell * 0.15, gy + cell * 0.15, cell * 0.7, cell * 0.7);
      else if (kind === 2) { x.moveTo(gx, gy + cell); x.lineTo(gx + cell, gy + cell); x.lineTo(gx + cell / 2, gy); }
      else { x.arc(gx + cell / 2, gy + cell, cell / 2, Math.PI, 0); }
      x.fill();
    }
    x.strokeStyle = rgba(white as RGB, 0.85);
    x.lineWidth = 3;
    const ly = rng.int(1, 3) * cell;
    x.beginPath(); x.moveTo(0, ly); x.lineTo(S, ly); x.stroke();
    const lx = rng.int(1, 3) * cell;
    x.beginPath(); x.moveTo(lx, 0); x.lineTo(lx, S); x.stroke();
    grain(x, 4, rng);
  },

  neon(x, c, rng) {
    const [night, magenta, cyan, purple] = [c[0]!, c[1]!, c[2]!, c[3] ?? c[0]!];
    x.fillStyle = toHex(night);
    x.fillRect(0, 0, S, S);
    glow(x, S * 0.5, S * 0.45, S * 0.6, purple, 0.7);
    const tube = (draw: () => void, col: RGB, w: number) => {
      x.save();
      x.lineCap = 'round';
      x.lineJoin = 'round';
      x.shadowColor = toHex(col);
      x.shadowBlur = 28;
      x.strokeStyle = toHex(col);
      x.lineWidth = w;
      draw();
      x.stroke();
      x.shadowBlur = 8;
      x.strokeStyle = toHex(mix(col, [255, 255, 255], 0.75));
      x.lineWidth = w * 0.35;
      draw();
      x.stroke();
      x.restore();
    };
    const rw = S * rng.range(0.44, 0.56), rh = S * rng.range(0.4, 0.5);
    const rx = (S - rw) / 2 + rng.range(-20, 20), ry = S * 0.18;
    tube(() => { x.beginPath(); x.roundRect(rx, ry, rw, rh, 26); }, magenta, 9);
    tube(() => { x.beginPath(); x.arc(rx + rw * rng.range(0.2, 0.8), ry + rh * 0.55, S * 0.11, Math.PI * 1.05, Math.PI * 2.95); }, cyan, 7);
    tube(() => { x.beginPath(); x.moveTo(S * 0.2, S * 0.78); x.lineTo(S * 0.8, S * 0.78); }, cyan, 6);
    tube(() => { x.beginPath(); x.moveTo(S * 0.3, S * 0.84); x.lineTo(S * 0.7, S * 0.84); }, magenta, 5);
    grain(x, 5, rng);
    vignette(x, 0.5);
  },

  label(x, c, rng) {
    const [navy, mustard, cream, red] = [c[0]!, c[1]!, c[2]!, c[3] ?? c[1]!];
    x.fillStyle = toHex(navy);
    x.fillRect(0, 0, S, S);
    x.fillStyle = toHex(mustard);
    x.beginPath();
    x.arc(S * rng.range(0.62, 0.78), S * rng.range(0.3, 0.42), S * 0.36, 0, Math.PI * 2);
    x.fill();
    // Halftone sweep in cream: dots grow toward the lower left.
    x.fillStyle = toHex(cream);
    const step = S / 26;
    for (let yy = step / 2; yy < S; yy += step) {
      for (let xx = step / 2; xx < S; xx += step) {
        const t = Math.max(0, 1 - Math.hypot(xx / S - 0.05, yy / S - 0.95) / 0.8);
        const r = step * 0.48 * Math.pow(t, 1.4);
        if (r < 0.6) continue;
        x.beginPath();
        x.arc(xx, yy, r, 0, Math.PI * 2);
        x.fill();
      }
    }
    x.fillStyle = toHex(red);
    x.fillRect(S * 0.08, S * 0.08, S * 0.06, S * 0.5);
    // Age the print.
    x.fillStyle = 'rgba(214,170,90,0.10)';
    x.globalCompositeOperation = 'multiply';
    x.fillRect(0, 0, S, S);
    x.globalCompositeOperation = 'source-over';
    grain(x, 12, rng);
    vignette(x, 0.3);
  },

  print(x, c, rng) {
    const [dark, mid, shadow, light] = [c[0]!, c[1]!, c[2]!, c[3] ?? [230, 225, 210]];
    const hz = S * rng.range(0.58, 0.66);
    const sky = x.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, toHex(mix(mid, light as RGB, 0.3)));
    sky.addColorStop(1, toHex(light as RGB));
    x.fillStyle = sky;
    x.fillRect(0, 0, S, hz);
    glow(x, S * rng.range(0.25, 0.75), hz - S * 0.04, S * 0.4, light as RGB, 0.9);
    const field = x.createLinearGradient(0, hz, 0, S);
    field.addColorStop(0, toHex(shadow));
    field.addColorStop(1, toHex(dark));
    x.fillStyle = field;
    x.fillRect(0, hz, S, S - hz);
    // Grass streaks.
    x.strokeStyle = rgba(dark, 0.35);
    x.lineWidth = 1;
    for (let i = 0; i < 600; i++) {
      const gx = rng() * S, gy = hz + Math.pow(rng(), 0.7) * (S - hz);
      x.beginPath();
      x.moveTo(gx, gy);
      x.lineTo(gx + rng.range(-3, 3), gy - rng.range(4, 12) * (gy / S));
      x.stroke();
    }
    // A lone tree: trunk + a canopy built from many soft dots.
    const tx = S * rng.pick([0.22, 0.3, 0.7, 0.78]);
    x.fillStyle = toHex(dark);
    x.fillRect(tx - 3, hz - S * 0.12, 6, S * 0.12 + 2);
    for (let i = 0; i < 260; i++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * S * 0.09;
      x.globalAlpha = 0.55;
      x.beginPath();
      x.arc(tx + Math.cos(a) * r * 1.2, hz - S * 0.17 + Math.sin(a) * r * 0.8, rng.range(2, 7), 0, Math.PI * 2);
      x.fill();
    }
    x.globalAlpha = 1;
    grain(x, 26, rng);
    vignette(x, 0.55);
  },

  shore(x, c, rng) {
    const [deep, sea, sand, foam, night] = [c[0]!, c[1]!, c[2]!, c[3] ?? c[1]!, c[4] ?? c[0]!];
    const sky = x.createLinearGradient(0, 0, 0, S * 0.5);
    sky.addColorStop(0, toHex(mix(night, foam, 0.55)));
    sky.addColorStop(1, toHex(mix(foam, sand, 0.35)));
    x.fillStyle = sky;
    x.fillRect(0, 0, S, S);
    x.filter = 'blur(3px)';
    waveBand(x, S * 0.46, S * 0.012, 1.2, rng.range(0, 6), mix(sea, foam, 0.2));
    waveBand(x, S * 0.54, S * 0.025, rng.range(1, 2), rng.range(0, 6), sea);
    waveBand(x, S * 0.63, S * 0.03, rng.range(1, 2), rng.range(0, 6), mix(sea, deep, 0.6));
    waveBand(x, S * 0.73, S * 0.035, rng.range(0.8, 1.6), rng.range(0, 6), foam);
    waveBand(x, S * 0.76, S * 0.035, rng.range(0.8, 1.6), rng.range(0, 6), sand);
    x.filter = 'none';
    grain(x, 6, rng);
  },

  async gully(x, c, rng, recipe) {
    const [wall, block, ink, paper, red] = [c[0]!, c[1]!, c[2]!, c[3] ?? ([232, 224, 207] as RGB), c[4] ?? c[1]!];
    x.fillStyle = toHex(wall);
    x.fillRect(0, 0, S, S);
    grain(x, 34, rng);
    // A painted block, slightly off-square, like a shutter sign.
    x.fillStyle = toHex(block);
    const bx = S * rng.range(0.06, 0.14), by = S * rng.range(0.16, 0.24);
    x.save();
    x.translate(S / 2, S / 2);
    x.rotate(rng.range(-0.05, 0.05));
    x.fillRect(bx - S / 2, by - S / 2, S * 0.78, S * 0.46);
    x.restore();
    try {
      await document.fonts.load(`600 ${S * 0.5}px "Teko Variable"`, recipe?.word ?? 'गली');
    } catch {
      /* default font */
    }
    x.fillStyle = toHex(ink);
    x.font = `600 ${S * 0.52}px "Teko Variable", "Noto Sans Devanagari Variable", sans-serif`;
    x.textBaseline = 'alphabetic';
    x.fillText(recipe?.word ?? 'गली', S * 0.1, S * 0.66);
    // Sticker and stencil line.
    x.fillStyle = toHex(red);
    x.beginPath();
    x.arc(S * rng.range(0.72, 0.84), S * rng.range(0.72, 0.82), S * 0.085, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = toHex(paper);
    x.font = `500 ${S * 0.07}px "Teko Variable", sans-serif`;
    x.fillText('NUKKAD TAPES', S * 0.1, S * 0.86);
    x.fillStyle = rgba(paper, 0.6);
    for (let i = 0; i < 7; i++) x.fillRect(S * 0.1, S * (0.89 + i * 0.012), S * rng.range(0.2, 0.45), 2);
    grain(x, 14, rng);
    vignette(x, 0.4);
  },

  mic(x, c, rng) {
    const [booth, red, cream] = [c[0]!, c[1]!, c[2]!];
    x.fillStyle = toHex(booth);
    x.fillRect(0, 0, S, S);
    glow(x, S * 0.5, S * 0.55, S * 0.5, red, 0.18);
    const bars = 15, bw = S * 0.028, gap = S * 0.02;
    const total = bars * bw + (bars - 1) * gap;
    for (let i = 0; i < bars; i++) {
      const h = S * (0.06 + 0.3 * Math.abs(Math.sin(i * 1.7 + rng() * 0.6)) * (1 - Math.abs(i - 7) / 9));
      x.fillStyle = toHex(red);
      x.beginPath();
      x.roundRect((S - total) / 2 + i * (bw + gap), S * 0.55 - h / 2, bw, h, bw / 2);
      x.fill();
    }
    x.fillStyle = toHex(cream);
    x.font = `400 ${S * 0.1}px "Instrument Serif", Georgia, serif`;
    x.fillText('Frame Rate', S * 0.08, S * 0.16);
    grain(x, 5, rng);
  },
};

/** Seed-only colours for tracks without a recipe. */
function seedColours(rng: Rng): RGB[] {
  const h = rng();
  const scheme = rng.pick([[0, 0.08, 0.5], [0, 0.33, 0.66], [0, 0.45, 0.55], [0, 0.04, 0.92]]);
  return [
    hslToRgb(h, 0.45, 0.12),
    hslToRgb(h + scheme[1]!, 0.75, 0.58),
    hslToRgb(h + scheme[2]!, 0.6, 0.5),
    hslToRgb(h + 0.02, 0.5, 0.82),
    hslToRgb(h + scheme[1]! * 0.5, 0.35, 0.3),
  ];
}

export async function generateCover(seed: number, recipe?: CoverRecipe): Promise<Artwork> {
  const rng = createRng(subSeed(seed, 'cover'));
  const family: CoverFamily = recipe?.family ?? rng.pick(['orb', 'horizon', 'bauhaus', 'shore'] as const);
  const colours = recipe ? recipe.colors.map(fromHex) : seedColours(rng);
  const c = canvas(S);
  const x = ctx2d(c);
  await painters[family](x, colours, rng, recipe);
  return { url: await toBlobUrl(c), sample: sampleOf(c), source: 'generated' };
}

/** Spotify artwork by URL: shown as-is, sampled on the device for the palette. */
export async function artworkFromUrl(url: string): Promise<Artwork> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  const c = canvas(PALETTE_SAMPLE);
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, PALETTE_SAMPLE, PALETTE_SAMPLE);
  return { url, sample: x.getImageData(0, 0, PALETTE_SAMPLE, PALETTE_SAMPLE).data, source: 'image' };
}

/** A user-supplied image (drag & drop) through the same pipeline, centre-cropped square. */
export async function artworkFromFile(file: Blob): Promise<Artwork> {
  const bmp = await createImageBitmap(file);
  const c = canvas(S);
  const x = ctx2d(c);
  const side = Math.min(bmp.width, bmp.height);
  x.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, S, S);
  bmp.close();
  return { url: await toBlobUrl(c), sample: sampleOf(c), source: 'image' };
}

/**
 * Edge trace for Neon: luminance → blur → Sobel → white edges on transparent.
 * Used as a CSS mask so the outline can be tinted and made to glow.
 */
export async function traceEdges(url: string, size = 360): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = canvas(size);
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.filter = 'blur(1.2px)';
  x.drawImage(img, 0, 0, size, size);
  x.filter = 'none';
  const src = x.getImageData(0, 0, size, size).data;
  const lum = new Float32Array(size * size);
  for (let i = 0; i < lum.length; i++) lum[i] = (0.299 * src[i * 4]! + 0.587 * src[i * 4 + 1]! + 0.114 * src[i * 4 + 2]!) / 255;
  const mag = new Float32Array(size * size);
  let max = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let xx = 1; xx < size - 1; xx++) {
      const i = y * size + xx;
      const gx = -lum[i - size - 1]! - 2 * lum[i - 1]! - lum[i + size - 1]! + lum[i - size + 1]! + 2 * lum[i + 1]! + lum[i + size + 1]!;
      const gy = -lum[i - size - 1]! - 2 * lum[i - size]! - lum[i - size + 1]! + lum[i + size - 1]! + 2 * lum[i + size]! + lum[i + size + 1]!;
      const m = Math.hypot(gx, gy);
      mag[i] = m;
      if (m > max) max = m;
    }
  }
  const out = x.createImageData(size, size);
  const d = out.data;
  for (let i = 0; i < mag.length; i++) {
    const v = Math.max(0, mag[i]! / (max || 1) - 0.06) / 0.94;
    const a = Math.min(1, Math.pow(v, 0.7) * 2.2);
    d[i * 4] = 255; d[i * 4 + 1] = 255; d[i * 4 + 2] = 255; d[i * 4 + 3] = Math.round(a * 255);
  }
  x.putImageData(out, 0, 0);
  return toBlobUrl(c);
}

/** A tile of film grain for the CSS overlay (seeded, so it never "swims" differently). */
export function grainTile(seed: number, size = 180): string {
  const c = canvas(size);
  const x = c.getContext('2d')!;
  const img = x.createImageData(size, size);
  const rng = createRng(subSeed(seed, 'grain'));
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.round(128 + (rng() + rng() + rng() - 1.5) * 120);
    img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}
