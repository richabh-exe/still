// BLOOM — a mesh gradient of five palette points that breathes once every
// eight seconds. Inverse-distance blending over a domain-warped plane gives
// soft, organic seams instead of radial blobs.
// uPal: five soft colours (arranged in JS)
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float ar = aspect();
  vec2 p = vec2(uv.x * ar, uv.y) + uPointer * 0.015;
  float t = uTime;
  float breath = 0.5 + 0.5 * sin(t * 6.2831853 / 8.0);

  vec2 w = p + 0.2 * vec2(fbm(p * 1.1 + vec2(t * 0.028, 0.0) + uSeed.xy * 10.0),
                          fbm(p * 1.1 - vec2(0.0, t * 0.024) + uSeed.zw * 10.0));
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    vec2 base = vec2(fract(uSeed.x * 7.13 + fi * 0.381) * ar, fract(uSeed.y * 3.71 + fi * 0.618));
    vec2 orbit = 0.14 * vec2(sin(t * 0.06 * (1.0 + fi * 0.27) + fi * 2.1 + uSeed.z * 6.28),
                             cos(t * 0.05 * (1.0 + fi * 0.21) + fi * 1.3 + uSeed.w * 6.28));
    float d = length(w - base - orbit);
    float wt = 1.0 / pow(d * d + 0.025, 1.5 + 0.35 * breath);
    acc += uPal[i] * wt;
    wsum += wt;
  }
  vec3 col = acc / wsum;
  col = mix(col, uPal[1], 0.1 + 0.06 * breath);
  // A soft swell on each bar's downbeat.
  float bar = fract(uBeat / 4.0);
  col += vec3(0.035) * exp(-bar * 9.0) * uPlay * uGain;

  // Light pooling behind the floating cover.
  float d = artDist(px);
  col += vec3(1.0) * exp(-max(d, 0.0) * 5.0) * 0.05 * (0.7 + 0.3 * breath);
  fragColor = vec4(col + dither(px) * 1.5, uAlpha);
}
