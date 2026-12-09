// PAPER — an editorial page. Uncoated stock with fibres and the odd ink
// speck, under a lamp that drifts almost imperceptibly.
// uPal: 0 paper, 1 ink, 2 accent, 3 shade, 4 light
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float ar = aspect();
  vec3 col = uPal[0];

  float cloud = fbm(uv * vec2(ar, 1.0) * 5.0 + uSeed.xy * 3.0);
  float fibres = vnoise(vec2(uv.x * ar * 110.0, uv.y * 7.0) + uSeed.zw * 20.0)
               * vnoise(vec2(uv.x * ar * 8.0, uv.y * 130.0) + uSeed.xy * 20.0);
  col *= 0.975 + 0.028 * cloud;
  col -= 0.035 * fibres;

  float speck = step(0.99968, hash12(floor(px / 1.6) + uSeed.xy * 100.0));
  col = mix(col, uPal[1], speck * 0.3);

  vec2 lamp = vec2(0.28 + 0.04 * sin(uTime * 0.04), 0.9);
  col *= 0.93 + 0.09 * smoothstep(1.3, 0.0, length((uv - lamp) * vec2(ar, 1.0)));
  fragColor = vec4(col + dither(px), uAlpha);
}
