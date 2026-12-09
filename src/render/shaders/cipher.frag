// CIPHER — a gully wall at night, for desi hip-hop. Plaster over brick, the
// ghosts of torn wheatpaste posters, a spray-paint haze in the cover's colour
// with overspray and drips, and a sodium streetlight. The kick pushes the
// spray and lifts the light (beat clock from tempo × position).
// uPal: 0 wall, 1 spray, 2 poster paper, 3 overspray, 4 deep
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float ar = aspect();
  vec2 p = uv * vec2(ar, 1.0) + uPointer * 0.006;
  float t = uTime;
  float phase = fract(uBeat);
  float kick = exp(-phase * 6.0) * uPlay * uGain;

  // Plaster: broad mottling and fine grit.
  float mott = fbm(p * 2.4 + uSeed.xy * 7.0) * 0.5 + 0.5;
  float grit = vnoise(px * 0.6) * vnoise(px * 0.21 + 3.0);
  vec3 col = uPal[0] * (0.78 + 0.26 * mott) + (grit - 0.25) * 0.035;

  // Brick courses showing through where the plaster has worn.
  vec2 b = vec2(p.x * 8.0, p.y * 20.0);
  float row = floor(b.y);
  b.x += mod(row, 2.0) * 0.5;
  vec2 bf = fract(b);
  float worn = smoothstep(0.55, 0.85, fbm(p * 1.3 + uSeed.zw * 4.0) * 0.5 + 0.5);
  float mortar = max(smoothstep(0.07, 0.0, bf.y), smoothstep(0.035, 0.0, bf.x) * 0.8);
  col *= 1.0 - mortar * (0.05 + 0.12 * worn);

  // Torn poster remnants with ragged edges and halftone.
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 c = vec2(fract(uSeed.x * 3.7 + fi * 0.271) * ar, fract(uSeed.y * 5.3 + fi * 0.457));
    vec2 s = vec2(0.09 + 0.08 * fract(uSeed.z * 7.1 + fi * 0.33), 0.12 + 0.1 * fract(uSeed.w * 3.3 + fi * 0.71));
    float edge = (vnoise(p * 46.0 + fi * 9.0) - 0.5) * 0.022 + (fbm(p * 7.0 + fi) * 0.012);
    float d = sdBox(rot((fi - 1.5) * 0.06) * (p - c), s) + edge;
    float m = smoothstep(0.002, -0.002, d);
    vec2 hp = fract(p * 70.0) - 0.5;
    float dots = smoothstep(0.3, 0.26, length(hp) / (0.4 + 0.6 * fract(fi * 0.37 + p.y * 2.0)));
    // Old, sun-faded paper: kept close to the wall so lyrics stay legible over it.
    vec3 paper = mix(uPal[2], uPal[0], 0.55 + 0.1 * fi) * (0.92 + 0.08 * mott);
    col = mix(col, paper * (1.0 - dots * 0.15), m * 0.7);
  }

  // Spray haze around the artwork, pushed by the kick.
  float near = exp(-max(artDist(px), 0.0) * 2.6);
  float sprayN = fbm(p * 2.6 + vec2(t * 0.015, 0.0) + uSeed.zw * 9.0) * 0.5 + 0.5;
  float spray = smoothstep(0.5, 1.05, sprayN * 0.5 + near * 0.8);
  col = mix(col, uPal[1], spray * (0.26 + 0.14 * kick * (0.5 + uEnergy)));
  float over = step(0.986, hash12(floor(px / 1.4) + uSeed.xy * 31.0)) * smoothstep(0.25, 0.55, sprayN * 0.5 + near * 0.6);
  col = mix(col, uPal[3], over * 0.65);

  // Drips running down from the spray under the artwork.
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float x = uArt.x + fract(uSeed.y * 9.1 + fi * 0.173) * uArt.z;
    float top = uArt.y - 0.005;
    // Drips stop short of the title and controls below the poster.
    float room = uTextTop > 0.0 ? max(0.0, top - uTextTop - 0.03) : 0.22;
    float len = min(0.06 + 0.16 * fract(uSeed.x * 4.7 + fi * 0.61), room * (0.45 + 0.55 * fract(uSeed.z * 3.1 + fi * 0.29)));
    if (len < 0.012) continue;
    float w = (0.0018 + 0.0012 * fract(fi * 0.77)) * (1.0 + (top - uv.y) * 2.0);
    float dx = abs(uv.x - x) * ar;
    float inY = step(top - len, uv.y) * step(uv.y, top);
    float drip = smoothstep(w, w * 0.4, dx) * inY;
    float bead = smoothstep(w * 2.2, w * 1.2, length(vec2(dx, (uv.y - (top - len)) * 0.9)));
    col = mix(col, uPal[1] * 0.9, max(drip, bead) * 0.75);
  }

  // Sodium streetlight, upper left; a gentle buzz, lifted by the kick.
  vec2 lp = vec2(0.12 * ar, 1.15);
  float light = exp(-length(p - lp) * 1.5);
  float buzz = 0.97 + 0.03 * snoise(vec2(t * 3.0, 7.0)) * uPlay;
  col += vec3(1.0, 0.6, 0.24) * light * 0.2 * buzz * (1.0 + 0.3 * kick);

  col *= mix(0.42, 1.0, vignette(uv, 0.25, 1.25));
  fragColor = vec4(col + dither(px), uAlpha);
}
