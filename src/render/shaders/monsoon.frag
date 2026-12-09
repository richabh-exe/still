// MONSOON — a window at night in the rain, for heartbreak songs. City lights
// melt into bokeh behind the glass; condensation fogs it; drops cling, and some
// run, wiping clear trails. When the song pauses, the rain holds still.
// uPal: 0 night, 1 light A, 2 light B, 3 glass tint, 4 deep
vec3 city(vec2 p) {
  float ar = aspect();
  vec3 c = mix(uPal[4], uPal[0], smoothstep(-0.1, 1.1, p.y));
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    vec2 pos = vec2(fract(uSeed.x * 7.3 + fi * 0.618) * ar, 0.08 + 0.55 * fract(uSeed.y * 3.1 + fi * 0.381));
    pos.x += sin(uTime * 0.03 + fi) * 0.01;
    float r = 0.05 + 0.09 * fract(fi * 0.73 + uSeed.z);
    float d = length(p - pos);
    float disk = smoothstep(r, r * 0.82, d);
    float rim = smoothstep(r * 0.7, r, d) * disk;
    vec3 lc = mix(uPal[1], uPal[2], fract(fi * 0.53 + uSeed.w));
    float flick = 0.85 + 0.15 * sin(uTime * (0.4 + fract(fi * 0.31)) + fi * 4.0);
    c += lc * (disk * 0.22 + rim * 0.12) * flick;
  }
  return c;
}

// One layer of drops: returns refraction offset (xy) and a clear-trail mask (z).
vec3 drops(vec2 uv, float t, float scale, float seed) {
  float ar = aspect();
  vec2 g = vec2(uv.x * ar, uv.y) * scale;
  // Running drops: each column carries one drop sliding down at its own pace.
  vec2 rg = vec2(g.x * 1.0, g.y * 0.12);
  float colId = floor(rg.x);
  float h = hash12(vec2(colId, seed));
  float speed = 0.04 + 0.08 * h;
  float y = fract(rg.y + t * speed + h * 7.0);
  vec2 rf = vec2(fract(rg.x) - 0.5 + sin(rg.y * 20.0 + h * 6.0) * 0.06, (y - 0.5) * 8.0);
  float run = step(0.55, h);
  float rd = length(rf * vec2(1.0, 0.9));
  float runDrop = smoothstep(0.24, 0.14, rd) * run;
  float trail = smoothstep(0.12, 0.0, abs(rf.x)) * smoothstep(0.0, 2.5, rf.y) * smoothstep(3.6, 0.0, rf.y) * run;
  // Clinging drops.
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  vec2 hh = hash22(id + seed);
  vec2 o = (hh - 0.5) * 0.7;
  float r = 0.08 + 0.12 * hh.x;
  float d = length(f - o);
  float cling = smoothstep(r, r * 0.55, d) * step(0.45, hh.y) * (1.0 - trail);
  vec2 n = (f - o) / r * cling + rf * 0.6 * runDrop;
  return vec3(n, max(trail, runDrop));
}

void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float ar = aspect();
  float t = uTime;

  vec3 d1 = drops(uv, t, 9.0, 1.0);
  vec3 d2 = drops(uv, t * 0.8, 16.0, 7.0);
  vec2 n = d1.xy + d2.xy * 0.6;
  float clear = max(d1.z, d2.z);

  vec2 p = vec2(uv.x * ar, uv.y);
  vec3 sharp = city(p - n * 0.05);
  // Fog: a softer, brighter, cooler view where the glass is misted.
  vec3 misted = mix(city(p + vec2(0.0, 0.01)), uPal[3], 0.22) + 0.03;
  float fog = (0.75 - 0.5 * clear) * smoothstep(-0.3, 0.6, fbm(p * 1.7 + uSeed.xy * 5.0) * 0.5 + 0.6);
  vec3 col = mix(sharp, misted, clamp(fog, 0.0, 0.85));
  // Drop highlights.
  col += vec3(1.0) * smoothstep(0.4, 1.0, -n.y) * length(n) * 0.06;

  // The artwork lets a little light into the room.
  col += uPal[1] * exp(-max(artDist(px), 0.0) * 4.0) * 0.06;
  col *= mix(0.55, 1.0, vignette(uv, 0.3, 1.25));
  fragColor = vec4(col + dither(px), uAlpha);
}
