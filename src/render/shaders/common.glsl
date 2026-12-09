#version 300 es
precision highp float;

// ---- Shared uniforms (see StageRenderer) ----
uniform vec2  uRes;       // drawing-buffer size in px
uniform float uTime;      // scene clock (s) — eased to a stop on pause
uniform vec4  uSeed;      // four seeded randoms in [0,1)
uniform vec3  uPal[5];    // scene-arranged palette
uniform vec4  uArt;       // artwork rect in uv: x, y (from bottom), w, h
uniform float uBeat;      // beats elapsed (tempo × position)
uniform float uEnergy;    // 0..1
uniform float uNight;     // 0..1, ramps up after 21:00
uniform float uDay;       // hour / 24
uniform float uPlay;      // 0 paused … 1 playing (eased over 400 ms)
uniform float uAlpha;     // crossfade
uniform vec4  uShapes[4]; // Pulse: x, y (uv), size, kind
uniform float uHorizon;   // Dusk/Tide: art bottom in uv (from bottom)
uniform float uTextTop;   // top of the first text/control zone under the art (uv, from bottom); 0 if none
uniform vec4  uWave;      // Tide: amp, freq, speed, phase of the top wave
uniform vec2  uPointer;   // -1..1 damped, for parallax
uniform float uGain;      // beat intensity: 0 off, 0.5 subtle, 1 full

out vec4 fragColor;

// ---- Hashes & noise ----
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
// 2D simplex noise — Ashima Arts / Stefan Gustavson (MIT).
vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * snoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}

// ---- Helpers ----
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float sdBox(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float aspect() { return uRes.x / uRes.y; }
vec2 artCenter() { return uArt.xy + uArt.zw * 0.5; }
/** Signed distance (in screen heights) from this pixel to the artwork rect. */
float artDist(vec2 frag) {
  vec2 c = artCenter() * uRes;
  vec2 h = uArt.zw * 0.5 * uRes;
  return sdBox(frag - c, h) / uRes.y;
}
float vignette(vec2 uv, float inner, float outer) {
  return smoothstep(outer, inner, length((uv - 0.5) * vec2(aspect(), 1.0)));
}
/** Blue-ish triangular dither to kill gradient banding. */
vec3 dither(vec2 frag) {
  float n = hash12(frag + fract(uTime * 0.37) * 91.0) + hash12(frag * 1.37 + 11.0) - 1.0;
  return vec3(n / 255.0);
}
