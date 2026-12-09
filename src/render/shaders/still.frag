// STILL — the projection booth. Near-black gate, light spilling from the
// "screen" (the artwork), a beam from the projector, faint flicker and a rare
// scratch. Nearly silent by design.
// uPal: 0 spill tint, 1 beam tint, 2 dominant, 3 light, 4 dark
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float t = uTime;
  vec3 gate = vec3(0.047, 0.044, 0.055);

  float d = artDist(px);
  float spill = exp(-max(d, 0.0) * 4.2) * 0.2;

  vec2 q = uv - vec2(0.5 + (uSeed.x - 0.5) * 0.25 + uPointer.x * 0.01, 1.12);
  float cone = smoothstep(0.62, 0.0, abs(q.x * aspect()) / (-q.y + 0.04));
  float beam = cone * 0.05 * smoothstep(1.4, 0.15, length(q));
  // Dust turning in the beam.
  float dust = smoothstep(0.55, 0.95, vnoise(uv * vec2(aspect(), 1.0) * 26.0 + vec2(t * 0.15, -t * 0.22) + uSeed.zw * 40.0));
  beam += cone * dust * 0.035 * smoothstep(1.2, 0.3, length(q));

  float flicker = 1.0 + 0.012 * snoise(vec2(t * 5.0, uSeed.y * 9.0)) * uPlay;
  vec3 col = gate + uPal[0] * spill * flicker + uPal[1] * beam * flicker;

  // A scratch appears in some 2.5 s windows. Very low contrast.
  float win = floor(t * 0.4);
  float show = step(0.72, hash12(vec2(win, uSeed.z * 31.0))) * uPlay;
  float sx = fract(uSeed.y + win * 0.618) * uRes.x;
  float scratch = show * smoothstep(1.4, 0.0, abs(px.x - sx - sin(px.y * 0.01 + win) * 3.0));
  col += scratch * 0.045 * (0.6 + 0.4 * sin(px.y * 0.07 + t * 24.0));

  col *= mix(0.5, 1.0, vignette(uv, 0.3, 1.25));
  fragColor = vec4(col + dither(px), uAlpha);
}
