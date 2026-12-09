import { describe, expect, it } from 'vitest';
import { pulseShapes } from './sceneGl';

describe('Pulse shapes', () => {
  // Landscape tablet, portrait tablet, phone.
  const cases = [
    { aspect: 1.6, art: { x: 0.08, y: 0.25, w: 0.3, h: 0.5 } },
    { aspect: 0.625, art: { x: 0.17, y: 0.5, w: 0.66, h: 0.4 } },
    { aspect: 0.46, art: { x: 0.07, y: 0.5, w: 0.86, h: 0.4 } },
  ];

  it('never overlap each other, whatever the seed', () => {
    for (const { aspect, art } of cases) {
      for (let seed = 1; seed < 400; seed++) {
        const s = pulseShapes(seed * 7919, art, aspect);
        const placed = [0, 1, 2, 3].map((i) => ({ x: s[i * 4]!, y: s[i * 4 + 1]!, r: s[i * 4 + 2]! * 1.25 })).filter((p) => p.r > 0);
        for (let i = 0; i < placed.length; i++) {
          for (let j = i + 1; j < placed.length; j++) {
            const a = placed[i]!, b = placed[j]!;
            expect(Math.hypot((a.x - b.x) * aspect, a.y - b.y)).toBeGreaterThan(a.r + b.r);
          }
        }
      }
    }
  });

  it('still places shapes where there is room', () => {
    const s = pulseShapes(12345, cases[0]!.art, cases[0]!.aspect);
    const count = [0, 1, 2, 3].filter((i) => s[i * 4 + 2]! > 0).length;
    expect(count).toBeGreaterThanOrEqual(3);
  });
});
