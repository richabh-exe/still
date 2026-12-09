// DUSK (scene id "tide") — layered ridges fading into haze under a low sun.
// The far ridges drift slower than the near ones (parallax), mist pools in
// the valleys, and stars come out after dark (uNight). Calm by design.
// uPal: 0 sky (high), 1 horizon glow, 2 sun, 3 far ridge, 4 near ridge
float ridgeLine(float x, float seed, float freq) {
  float h = 0.0, a = 0.55, f = freq;
  for (int i = 0; i < 4; i++) {
    h += a * snoise(vec2(x * f + seed * 17.0, seed * 3.7));
    f *= 2.15;
    a *= 0.42;
  }
  return h;
}

void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float ar = aspect();
  float t = uTime;
  float x = uv.x * ar;
  float hz = clamp(uHorizon, 0.12, 0.8);

  // Sky: deep overhead, warming to a glow at the horizon.
  float sy = clamp((uv.y - hz) / max(0.2, 1.0 - hz), 0.0, 1.0);
  vec3 col = mix(uPal[1], uPal[0], smoothstep(0.0, 0.75, sy));

  // Stars, more after dark; a slow twinkle.
  vec2 g = px / (3.2 * (uRes.y / 900.0));
  vec2 cell = floor(g / 9.0);
  float star = hash12(cell + uSeed.xy * 31.0);
  vec2 sp = fract(g / 9.0) - 0.5;
  float tw = 0.6 + 0.4 * sin(t * (0.6 + star * 1.4) + star * 40.0);
  col += vec3(1.0, 0.96, 0.9) * step(0.965, star) * smoothstep(0.09, 0.0, length(sp)) * tw * (0.25 + 0.6 * uNight) * smoothstep(0.1, 0.6, sy);

  // A low sun (or moon), seeded off to one side, half behind the far ridge.
  vec2 sun = vec2((artCenter().x + (uSeed.z - 0.5) * 0.5) * ar, hz + 0.05);
  float sd = length(vec2(x, uv.y) - sun);
  float breathe = 1.0 + 0.04 * sin(t * 0.25);
  col += uPal[2] * exp(-sd * 3.2) * 0.22 * breathe;
  col = mix(col, uPal[2], smoothstep(0.11, 0.105, sd) * 0.92);

  // Ridges, far to near. Each drifts slowly; nearer ones move more.
  float mist = 0.5 + 0.5 * fbm(vec2(x * 1.6 + t * 0.01, uv.y * 5.0 - t * 0.004) + uSeed.xy * 4.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float k = fi / 3.0;
    float base = hz + 0.07 - fi * hz * 0.27;
    float amp = 0.045 + fi * 0.022;
    float h = base + amp * ridgeLine(x * 0.85 + t * 0.0035 * (1.0 + fi * 1.2), uSeed.x * 3.0 + fi * 1.7, 0.9 + fi * 0.35);
    vec3 rc = mix(uPal[3], uPal[4], k);
    // Atmospheric haze: far ridges lean into the horizon glow.
    rc = mix(rc, uPal[1], (1.0 - k) * 0.3);
    float m = smoothstep(h + 0.0018, h - 0.0018, uv.y);
    // Valley mist: thickest a little below each ridge line, fading into it.
    float below = h - uv.y;
    float fog = smoothstep(0.0, 0.16, below) * (1.0 - smoothstep(0.16, 0.42, below));
    rc = mix(rc, uPal[1] * 0.85 + uPal[2] * 0.05, fog * (0.32 - fi * 0.06) * mist);
    // Rim light on the ridge line facing the sun.
    rc += uPal[2] * 0.08 * smoothstep(0.012, 0.0, below) * step(0.0, below) * exp(-abs(x - sun.x) * 1.4) * (1.0 - k);
    col = mix(col, rc, m);
  }

  col *= mix(0.78, 1.0, vignette(uv, 0.3, 1.35));
  fragColor = vec4(col + dither(px), uAlpha);
}
