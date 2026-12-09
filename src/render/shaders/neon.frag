// VELVET (scene id "neon") — a late-night lounge. Smoke drifts through two
// soft stage lights in the cover's colours, a spotlight falls on the cover,
// and a glossy floor holds its reflection (the reflection itself is DOM).
// Nothing flickers; the lights only breathe a little with the kick.
// uPal: 0 warm light, 1 partner light, 2 haze, 3 room, 4 floor
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float ar = aspect();
  float t = uTime;
  vec2 p = vec2(uv.x * ar, uv.y);
  vec2 c = vec2(artCenter().x * ar, artCenter().y);
  float halfW = uArt.z * ar * 0.5;
  float floorY = uArt.y;

  // Room: deep, a touch lighter behind the cover.
  vec3 col = uPal[3] * (0.75 + 0.55 * exp(-length((p - c) * vec2(0.7, 1.0)) * 1.6));

  // Smoke: slow fbm the lights fall through.
  float smoke = smoothstep(-0.45, 0.95, fbm(p * 1.25 + vec2(t * 0.011, -t * 0.007) + uSeed.xy * 5.0));
  float kick = exp(-fract(uBeat) * 4.0) * uPlay * uGain * 0.08;

  // Two stage lights, drifting on long, unrelated periods.
  vec2 la = c + vec2(-max(halfW, 0.25) * 0.9 + 0.1 * sin(t * 0.047 + uSeed.x * 6.28), 0.2 + 0.08 * cos(t * 0.039 + uSeed.y * 6.28));
  vec2 lb = c + vec2(max(halfW, 0.25) * 0.95 + 0.1 * cos(t * 0.033 + uSeed.z * 6.28), -0.02 + 0.1 * sin(t * 0.029 + uSeed.w * 6.28));
  col += uPal[0] * exp(-length(p - la) * 2.1) * (0.22 + kick) * (0.55 + 0.65 * smoke);
  col += uPal[1] * exp(-length(p - lb) * 2.3) * (0.17 + kick) * (0.55 + 0.65 * smoke);

  // Spotlight: a cone from above that lands on the cover, dust caught in it.
  float apexY = min(1.25, c.y + 0.85);
  float depth = apexY - uv.y;
  float spread = (halfW * 1.15) / max(0.05, apexY - c.y);
  float cone = depth * spread;
  float beam = smoothstep(cone, cone * 0.55, abs(p.x - c.x)) * step(floorY, uv.y) * smoothstep(apexY, apexY - 0.25, uv.y);
  vec3 lamp = mix(vec3(1.0, 0.93, 0.84), uPal[0], 0.25);
  col += lamp * beam * (0.035 + 0.05 * smoke);

  // Floor: glossy and darker, with a pool of light spilling from the cover.
  float onFloor = smoothstep(floorY + 0.002, floorY - 0.004, uv.y);
  col = mix(col, uPal[4] + uPal[3] * 0.25, onFloor * 0.88);
  float spill = exp(-length(vec2((p.x - c.x) / max(0.12, halfW * 1.4), (floorY - uv.y) * 5.0)));
  col += mix(uPal[0], uPal[1], 0.4) * spill * onFloor * 0.12;
  // The floor's edge catches the light, brightest under the cover.
  col += lamp * 0.05 * exp(-abs(uv.y - floorY) * 380.0) * exp(-abs(p.x - c.x) / max(0.15, halfW * 1.6));

  col *= mix(0.5, 1.0, vignette(uv, 0.22, 1.25));
  fragColor = vec4(col + dither(px), uAlpha);
}
