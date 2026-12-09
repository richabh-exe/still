// STUDIO — a quiet booth for spoken word. Low light, a warm glow behind the
// show art, no rhythm to compete with a voice.
// uPal: 0 booth, 1 glow, 2 accent, 3 light, 4 dark
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  vec3 col = mix(uPal[4], uPal[0], uv.y);
  float d = artDist(px);
  col += uPal[1] * exp(-max(d, 0.0) * 5.0) * 0.12;
  col += uPal[3] * 0.012 * fbm(uv * 3.0 + uTime * 0.01);
  col *= mix(0.6, 1.0, vignette(uv, 0.3, 1.2));
  fragColor = vec4(col + dither(px), uAlpha);
}
