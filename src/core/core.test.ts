import { describe, expect, it } from 'vitest';
import { PlaybackClock, normaliseOffset } from './clock';
import { contrastRatio, ensureContrast } from './color';
import { chooseScene, scoreScenes } from './engine';
import { parseLrc, parsePlain } from './lrc';
import { cleanTitle, pickMatch, type LrclibRecord } from './lrclib';
import { activeIndex, anchorLine, interludeAt, lineProgress, lyricDensity } from './lyrics';
import { extractPalette } from './palette';
import { createRng, frameCode, seedFromUri } from './seed';
import { formatClock, timecode } from './time';
import type { MoodSignals } from './types';

describe('seed (FR-SC-02)', () => {
  it('is stable for a URI and differs between URIs', () => {
    const a = seedFromUri('spotify:track:4uLU6hMCjMI75M1A2tKUQC');
    expect(seedFromUri('spotify:track:4uLU6hMCjMI75M1A2tKUQC')).toBe(a);
    expect(seedFromUri('spotify:track:7ouMYWpwJ422jRcDASZB7P')).not.toBe(a);
  });
  it('produces an identical stream for the same seed', () => {
    const r1 = createRng(42), r2 = createRng(42);
    const s1 = Array.from({ length: 50 }, () => r1());
    const s2 = Array.from({ length: 50 }, () => r2());
    expect(s1).toEqual(s2);
    expect(s1.every((v) => v >= 0 && v < 1)).toBe(true);
  });
  it('formats frame codes', () => {
    expect(frameCode(0x7a3c0000)).toBe('FR·7A3C');
  });
});

describe('LRC parser (FR-LY-02)', () => {
  const cases: Array<[string, string, Array<[number, string]>]> = [
    ['two-digit centiseconds', '[00:12.40]hello', [[12400, 'hello']]],
    ['one-digit tenths', '[00:12.4]hello', [[12400, 'hello']]],
    ['milliseconds', '[00:12.405]hello', [[12405, 'hello']]],
    ['no fraction', '[01:02]hello', [[62000, 'hello']]],
    ['colon centiseconds', '[01:12:40]hello', [[72400, 'hello']]],
    ['hours', '[1:02:03.50]long', [[3723500, 'long']]],
    ['three-digit minutes', '[100:00.00]x', [[6000000, 'x']]],
    ['multiple stamps', '[00:10.00][00:30.00]chorus', [[10000, 'chorus'], [30000, 'chorus']]],
    ['blank timed line', '[00:05.00]\n[00:09.00]sung', [[5000, ''], [9000, 'sung']]],
    ['word timings stripped', '[00:01.00]<00:01.00>a <00:01.50>b', [[1000, 'a b']]],
    ['CRLF + BOM', '﻿[00:01.00]a\r\n[00:02.00]b\r\n', [[1000, 'a'], [2000, 'b']]],
    ['out of order', '[00:20.00]b\n[00:10.00]a', [[10000, 'a'], [20000, 'b']]],
    ['metadata ignored', '[ar:Someone]\n[ti:Song]\n[length:03:20]\n[00:01.00]a', [[1000, 'a']]],
    ['brackets inside lyric', '[00:01.00]say [it] loud', [[1000, 'say [it] loud']]],
    ['collapses whitespace', '[00:01.00]  a    b  ', [[1000, 'a b']]],
    ['unicode text', '[00:01.00]तुम ही हो\n[00:02.00]سلام', [[1000, 'तुम ही हो'], [2000, 'سلام']]],
    ['positive offset shifts earlier', '[offset:+500]\n[00:02.00]a', [[1500, 'a']]],
    ['negative offset shifts later', '[offset:-250]\n[00:02.00]a', [[2250, 'a']]],
    ['offset never below zero', '[offset:+5000]\n[00:01.00]a', [[0, 'a']]],
    ['garbage lines skipped', 'not a lyric\n[00:01.00]a\n[xx:yy]b', [[1000, 'a']]],
  ];
  it.each(cases)('%s', (_name, input, expected) => {
    const out = parseLrc(input);
    expect(out.lines.map((l) => [l.timeMs, l.text])).toEqual(expected);
  });
  it('reads metadata and offset', () => {
    const out = parseLrc('[ar:A]\n[offset:120]\n[00:01.00]x');
    expect(out.meta.ar).toBe('A');
    expect(out.offsetMs).toBe(120);
    expect(out.synced).toBe(true);
  });
  it('reports unsynced text', () => {
    expect(parseLrc('just words\nmore words').synced).toBe(false);
    expect(parsePlain('[Chorus]\nline one\nline two')).toEqual(['line one', 'line two']);
  });
});

describe('lyric timing', () => {
  const lines = parseLrc('[00:00.00]\n[00:10.00]one\n[00:12.00]two\n[00:40.00]three\n[00:42.00]four').lines;
  it('finds the active line', () => {
    expect(activeIndex(lines, -1)).toBe(-1);
    expect(activeIndex(lines, 10_000)).toBe(1);
    expect(activeIndex(lines, 11_999)).toBe(1);
    expect(activeIndex(lines, 50_000)).toBe(4);
  });
  it('detects interludes and hands long gaps to the scene', () => {
    expect(interludeAt(lines, 5_000)?.handToScene).toBe(false); // 10 s intro
    const long = interludeAt(lines, 30_000);
    expect(long).not.toBeNull();
    expect(long!.handToScene).toBe(true); // 28 s gap
    expect(interludeAt(lines, 12_500)).toBeNull(); // just sung
    expect(interludeAt(lines, 41_000)).toBeNull(); // short gap
  });
  it('interlude progress completes at the next line', () => {
    const near = interludeAt(lines, 9_990)!;
    expect(near.progress).toBeGreaterThan(0.99);
  });
  it('computes density and line progress', () => {
    expect(lyricDensity(lines)).toBeCloseTo(4 / 0.5333, 0);
    expect(lineProgress(lines, 1, 11_000)).toBeCloseTo(0.5, 2);
  });  it('holds the next sung line in view through gaps, never the top', () => {
    // Empty timed line at 0 (intro): show "one", not the top of the list.
    expect(anchorLine(lines, 0, true)).toBe(1);
    expect(anchorLine(lines, -1, false)).toBe(1);
    // Singing "two": hold it.
    expect(anchorLine(lines, 2, false)).toBe(2);
    // The long gap after "two": wait on "three".
    expect(anchorLine(lines, 2, true)).toBe(3);
    // After the last line: stay on it.
    expect(anchorLine(lines, 4, true)).toBe(4);
  });
});

describe('playback clock (sync model)', () => {
  it('extrapolates while playing and holds while paused', () => {
    let now = 1000;
    const c = new PlaybackClock(() => now);
    c.reanchor({ positionMs: 5000, timestamp: 1000, speed: 1, paused: false, durationMs: 200_000 });
    now = 3500;
    expect(c.position()).toBe(7500);
    c.reanchor({ positionMs: 7500, timestamp: 3500, speed: 1, paused: true, durationMs: 200_000 });
    now = 9000;
    expect(c.position()).toBe(7500);
    expect(c.lyricPosition(-300)).toBe(7200);
  });
  it('clamps to the track duration', () => {
    let now = 0;
    const c = new PlaybackClock(() => now);
    c.reanchor({ positionMs: 9000, timestamp: 0, speed: 1, paused: false, durationMs: 10_000 });
    now = 5000;
    expect(c.position()).toBe(10_000);
  });
  it('snaps offsets to 100 ms within ±2 s', () => {
    expect(normaliseOffset(149)).toBe(100);
    expect(normaliseOffset(-2600)).toBe(-2000);
  });
});

describe('palette (FR-SC-03)', () => {
  const image = (fill: (x: number, y: number) => [number, number, number]) => {
    const w = 60, h = 60, px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const [r, g, b] = fill(x, y);
      const i = (y * w + x) * 4;
      px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
    }
    return px;
  };
  it('finds a dominant and a vibrant swatch', () => {
    const px = image((x) => (x < 45 ? [20, 24, 60] : [255, 80, 30]));
    const { palette, metrics } = extractPalette(px);
    expect(palette.dominant).toEqual([20, 24, 60]);
    expect(palette.vibrant[0]).toBeGreaterThan(200);
    expect(metrics.brightness).toBeLessThan(0.4);
  });
  it('fills every role for a monochrome image', () => {
    const { palette, metrics } = extractPalette(image(() => [128, 128, 128]));
    for (const c of Object.values(palette)) expect(c).toHaveLength(3);
    expect(metrics.saturation).toBeLessThan(0.05);
  });
  it('is fast on a 300 px image', () => {
    const w = 300, px = new Uint8ClampedArray(w * w * 4);
    for (let i = 0; i < px.length; i += 4) { px[i] = (i * 7) % 255; px[i + 1] = (i * 13) % 255; px[i + 2] = (i * 3) % 255; px[i + 3] = 255; }
    const t0 = performance.now();
    extractPalette(px);
    expect(performance.now() - t0).toBeLessThan(120);
  });
});

describe('contrast (FR-SC-04)', () => {
  it('pushes text to 4.5:1', () => {
    const bg: [number, number, number] = [40, 40, 50];
    const fixed = ensureContrast([70, 70, 90], bg);
    expect(contrastRatio(fixed, bg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('scene engine (§06)', () => {
  const base = { seed: 7, mode: 'auto' as const, history: [] };
  const choose = (signals: MoodSignals, extra: Partial<Parameters<typeof chooseScene>[0]> = {}) => chooseScene({ ...base, signals, ...extra });

  it('falls back to Still with no confident signal', () => {
    expect(choose({}).sceneId).toBe('still');
  });
  it('picks Pulse for fast, energetic dance music', () => {
    expect(choose({ energy: 0.9, tempo: 128, tags: ['house'] }).sceneId).toBe('pulse');
  });
  it('picks Vinyl for old jazz', () => {
    expect(choose({ releaseYear: 1962, tags: ['jazz'] }).sceneId).toBe('vinyl');
  });
  it('picks Tide for instrumentals', () => {
    expect(choose({ instrumentalness: 0.9, energy: 0.2, valence: 0.2, tags: ['ambient'] }).sceneId).toBe('tide');
  });
  it('picks Paper for dense lyrics', () => {
    expect(choose({ lyricDensity: 26, tags: ['rap'], palette: { brightness: 0.8, saturation: 0.2, warmth: 0.6, contrast: 0.3 } }).sceneId).toBe('paper');
  });
  it('gives Neon its night bonus', () => {
    const s: MoodSignals = { tags: ['synthwave'], palette: { brightness: 0.2, saturation: 0.7, warmth: 0.3, contrast: 0.5 } };
    expect(scoreScenes({ ...s, hour: 22 }).neon.score).toBeGreaterThan(scoreScenes({ ...s, hour: 14 }).neon.score);
  });
  it('sends desi hip-hop to Cipher, not Neon', () => {
    const dark = { brightness: 0.2, saturation: 0.7, warmth: 0.4, contrast: 0.6 };
    expect(choose({ tags: ['desi hip hop', 'hindi hip hop'], palette: dark, hour: 23, lyricDensity: 22 }).sceneId).toBe('cipher');
    expect(choose({ tags: ['hip hop', 'trap'], palette: dark, hour: 23 }).sceneId).toBe('neon');
  });
  it('sends Hindi heartbreak to Monsoon', () => {
    expect(choose({ tags: ['filmi', 'modern bollywood'], valence: 0.25, energy: 0.35, hour: 22 }).sceneId).toBe('monsoon');
    expect(choose({ tags: ['hindi indie'], hour: 14 }).sceneId).toBe('monsoon');
  });
  it('routes episodes to Studio', () => {
    expect(choose({ isEpisode: true }).sceneId).toBe('studio');
  });
  it('honours manual picks and exclusions', () => {
    const s: MoodSignals = { energy: 0.9, tempo: 128, tags: ['house'] };
    expect(choose(s, { manualPick: 'paper' }).sceneId).toBe('paper');
    expect(choose(s, { excluded: ['pulse'] }).sceneId).not.toBe('pulse');
  });
  it('applies the variety boost on a 4th repeat', () => {
    const s: MoodSignals = { energy: 0.9, tempo: 128, tags: ['house'] };
    const c = choose(s, { history: ['pulse', 'pulse', 'pulse'] });
    expect(c.sceneId).not.toBe('pulse');
    expect(c.source).toBe('variety');
    expect(choose(s, { history: ['pulse', 'pulse', 'pulse'], varietyBoost: false }).sceneId).toBe('pulse');
  });
  it('supports pinned, sequence and shuffle', () => {
    expect(choose({}, { mode: 'pinned', pinned: 'tide' }).sceneId).toBe('tide');
    expect(choose({}, { mode: 'sequence', sequence: 'rotate', history: ['still'] }).sceneId).toBe('bloom');
    const sh = choose({}, { mode: 'shuffle', history: ['still', 'bloom'] }).sceneId;
    expect(['still', 'bloom']).not.toContain(sh);
  });
  it('is repeatable', () => {
    const s: MoodSignals = { tags: ['indie'], acousticness: 0.8 };
    expect(choose(s).sceneId).toBe(choose(s).sceneId);
  });
});

describe('LRCLIB matching', () => {
  const rec = (o: Partial<LrclibRecord>): LrclibRecord => ({ id: 1, trackName: 't', artistName: 'a', duration: 200, instrumental: false, plainLyrics: null, syncedLyrics: null, ...o });
  it('cleans titles', () => {
    expect(cleanTitle('Song - Remastered 2011')).toBe('Song');
    expect(cleanTitle('Song (feat. Somebody)')).toBe('Song');
    expect(cleanTitle('Song (sped up)')).toBe('Song');
  });
  it('prefers synced within ±2 s', () => {
    const recs = [rec({ id: 1, duration: 205, syncedLyrics: '[00:01.00]x' }), rec({ id: 2, duration: 201, plainLyrics: 'x' }), rec({ id: 3, duration: 199, syncedLyrics: '[00:01.00]y' })];
    expect(pickMatch(recs, 200_000)?.id).toBe(3);
    expect(pickMatch([rec({ duration: 230, syncedLyrics: 'x' })], 200_000)).toBeNull();
  });
});

describe('tap to sync', async () => {
  const { tapToSync } = await import('../platform/beatListener');
  it('reads tempo and phase from taps', () => {
    // 120 BPM, taps landing 100 ms after the grid.
    const taps = [600, 1100, 1600, 2100, 2600];
    const r = tapToSync(taps)!;
    expect(r.bpm).toBe(120);
    const beatMs = 500;
    // With the offset applied, taps sit on beats.
    for (const t of taps) expect(Math.abs(((t + r.offsetMs) % beatMs + beatMs) % beatMs) < 1 || Math.abs(((t + r.offsetMs) % beatMs + beatMs) % beatMs - beatMs) < 1).toBe(true);
  });
  it('needs four taps', () => {
    expect(tapToSync([0, 500, 1000])).toBeNull();
  });
});

describe('time', () => {
  it('formats clock and timecode', () => {
    expect(formatClock(102_000)).toBe('01:42');
    expect(timecode(102_500)).toBe('00:01:42:12');
  });
});
