// GRAIN — a darkroom. Monochrome silver tones from the palette's luminance,
// mottled like an old print, with gate flicker and dust stepping at 12 fps.
// The living grain itself is a full-screen overlay (it must cover the art).
// uPal: 0 dark tone, 1 mid tone, 2 accent (unused here), 3 light tone, 4 deep
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float step12 = floor(uTime * 12.0);

  float base = mix(0.06, 0.16, luma(uPal[0]));
  float m = fbm(uv * vec2(aspect() * 1.6, 1.6) + vec2(uTime * 0.008, 0.0) + uSeed.xy * 5.0);
  float L = base + 0.035 * m;

  float d = artDist(px);
  L += 0.11 * exp(-max(d, 0.0) * 3.6) * mix(0.8, 1.0, luma(uPal[3]));

  L *= 1.0 + 0.03 * (hash12(vec2(step12, 3.1)) - 0.5) * uPlay;

  // Dust: sparse specks that live for one stepped frame.
  vec2 cell = floor(px / 2.5);
  float h = hash12(cell + step12 * 37.0 + uSeed.xy * 13.0);
  float dust = step(0.99935, h) * uPlay;
  L = mix(L, h > 0.99968 ? 0.02 : 0.7, dust * 0.55);

  L *= mix(0.42, 1.0, vignette(uv, 0.25, 1.2));
  vec3 col = vec3(L) * vec3(1.0, 0.985, 0.955);
  fragColor = vec4(col + dither(px), uAlpha);
}
