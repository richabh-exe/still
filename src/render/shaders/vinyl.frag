// VINYL — a listening room. Warm felt, a spotlight on the deck and dust
// motes turning slowly in the light. Motes settle when the record stops.
// uPal: 0 room, 1 lamp, 2 accent, 3 shade, 4 deep
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float ar = aspect();
  vec2 c = artCenter();

  float felt = fbm(uv * vec2(ar, 1.0) * 46.0 + uSeed.xy * 9.0);
  vec3 col = uPal[0] * (0.86 + 0.14 * felt);

  vec2 lampAt = c + vec2(-0.1, 0.12);
  float spot = exp(-length((uv - lampAt) * vec2(ar, 1.0)) * 2.2);
  col += uPal[1] * spot * 0.2;

  float motes = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 q = uv * vec2(ar, 1.0) * (24.0 + fi * 13.0) + vec2(uTime * 0.04 * (1.0 + fi), -uTime * 0.07 * (1.0 + fi * 0.5)) + uSeed.xy * 50.0 + fi * 7.0;
    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5;
    float h = hash12(id + fi * 13.0);
    vec2 o = (hash22(id) - 0.5) * 0.6;
    float m = smoothstep(0.07, 0.0, length(f - o)) * step(0.92, h);
    motes += m * (0.5 + 0.5 * sin(uTime * (0.8 + h * 2.0) + h * 30.0));
  }
  col += uPal[1] * motes * spot * 0.55;

  col *= mix(0.35, 1.0, vignette(uv, 0.2, 1.15));
  fragColor = vec4(col + dither(px), uAlpha);
}
