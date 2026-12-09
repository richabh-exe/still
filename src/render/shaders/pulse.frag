// PULSE — the only scene allowed fast motion. Every beat emits a ring from
// the artwork; seeded shapes kick on the beat and snap a quarter turn on each
// bar. Thin strokes only: no full-screen flashes (WCAG 2.3.1).
// uPal: 0 field, 1 ink (high contrast), 2 second ink, 3 deep field, 4 dot grid
// Exact equilateral triangle SDF (Inigo Quilez, MIT).
float sdTri(vec2 p, float r) {
  const float k = 1.7320508;
  p.x = abs(p.x) - r;
  p.y = p.y + r / k;
  if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
  p.x -= clamp(p.x, -2.0 * r, 0.0);
  return -length(p) * sign(p.y);
}
float easeOutBack(float x) { float c1 = 1.70158, c3 = c1 + 1.0; return 1.0 + c3 * pow(x - 1.0, 3.0) + c1 * pow(x - 1.0, 2.0); }

void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float ar = aspect();
  vec2 c = artCenter();
  vec2 p = (uv - c) * vec2(ar, 1.0);
  float r = length(p);
  float phase = fract(uBeat);
  float kick = exp(-phase * 7.0) * uPlay * (0.3 + 0.7 * uGain);
  float aa = 1.6 / uRes.y;

  vec3 col = mix(uPal[0], uPal[3], smoothstep(0.15, 1.5, r) * 0.45);

  // Dot grid that breathes with the kick.
  vec2 g = px / (26.0 * (uRes.y / 900.0));
  vec2 gf = fract(g) - 0.5;
  float dotR = 0.07 + 0.05 * kick;
  col = mix(col, uPal[4], smoothstep(dotR, dotR - 0.04, length(gf)) * 0.22);

  // Rings, one per beat, last six alive.
  float artR = max(uArt.z * ar, uArt.w) * 0.5 * 1.08;
  for (int i = 0; i < 6; i++) {
    float age = phase + float(i);
    float rad = artR + 1.1 * (1.0 - exp(-age * 0.42));
    float w = 0.0035 + 0.003 * exp(-age);
    float ring = smoothstep(w + aa, w, abs(r - rad));
    float fade = 1.0 - age / 6.0;
    // Rings support the beat; they never out-shout the words (one lead per moment).
    col = mix(col, uPal[1], ring * fade * fade * 0.45);
  }

  // Seeded shapes.
  float bar = uBeat / 4.0;
  float snap = floor(bar) + easeOutBack(clamp(fract(bar) * 4.0, 0.0, 1.0));
  for (int i = 0; i < 4; i++) {
    vec4 s = uShapes[i];
    if (s.z <= 0.0) continue;
    vec2 d = (uv - s.xy) * vec2(ar, 1.0);
    float dir = mod(float(i), 2.0) * 2.0 - 1.0;
    d = rot(snap * 1.5707963 * dir) * d;
    float size = s.z * (1.0 + 0.16 * kick);
    float sd;
    if (s.w < 0.5) sd = sdBox(rot(0.785398) * d, vec2(size * 0.75));            // diamond
    else if (s.w < 1.5) sd = sdBox(d, vec2(size * 0.7));                          // square
    else if (s.w < 2.5) sd = abs(length(d) - size) - 0.004;                       // ring outline
    else sd = sdTri(d, size * 0.8);                                               // triangle
    float shape = smoothstep(aa, -aa, sd);
    col = mix(col, i == 1 ? uPal[2] : uPal[1], shape);
  }
  fragColor = vec4(col + dither(px), uAlpha);
}
