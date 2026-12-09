/**
 * Seeds (FR-SC-02). A track URI hashes to a 32-bit seed; the seed drives a
 * deterministic PRNG so "the same track in the same scene renders identically
 * across sessions and devices".
 */

/** cyrb53 — fast, well-distributed 53-bit string hash (public domain). */
export function cyrb53(str: string, salt = 0): number {
  let h1 = 0xdeadbeef ^ salt;
  let h2 = 0x41c6ce57 ^ salt;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** 32-bit unsigned seed for a track URI. */
export function seedFromUri(uri: string): number {
  return cyrb53(uri) >>> 0;
}

export type Rng = {
  /** float in [0, 1) */
  (): number;
  range(min: number, max: number): number;
  int(min: number, maxInclusive: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
  /** Approximately normal, mean 0, sd 1 (sum of uniforms). */
  gauss(): number;
};

/** mulberry32 PRNG. Deterministic for a given seed. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rng;
  next.range = (min, max) => min + (max - min) * next();
  next.int = (min, max) => Math.floor(min + (max - min + 1) * next());
  next.pick = (items) => items[Math.floor(next() * items.length)]!;
  next.chance = (p) => next() < p;
  next.gauss = () => (next() + next() + next() + next() + next() + next() - 3) / Math.sqrt(0.5);
  return next;
}

/** Derive an independent sub-seed for a named purpose ("cover", "pulse"…). */
export function subSeed(seed: number, purpose: string): number {
  return cyrb53(purpose, seed) >>> 0;
}

/** Frame code shown on screen, e.g. "FR·7A3C". Same song, same code. */
export function frameCode(seed: number): string {
  return `FR·${(seed >>> 16).toString(16).toUpperCase().padStart(4, '0')}`;
}

/** Four floats in [0,1) for shader uniforms. */
export function seedVec4(seed: number): [number, number, number, number] {
  const r = createRng(subSeed(seed, 'uniform'));
  return [r(), r(), r(), r()];
}
