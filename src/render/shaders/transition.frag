// TRANSITION — one frame becomes the next. The new scene spreads out from the
// artwork through a soft noise front (like light finding its way across a
// screen), while the old frame drifts slightly closer and the new one settles
// from a hair further out. A thin band of the incoming light rides the front.
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform float uP;      // 0..1, eased
uniform vec3 uEdge;    // incoming frame's light

void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float ar = aspect();
  vec2 c = artCenter();

  vec2 fromUv = c + (uv - c) * (1.0 - 0.035 * uP);
  vec2 toUv = c + (uv - c) * (1.0 + 0.05 * (1.0 - uP));
  vec3 a = texture(uFrom, clamp(fromUv, 0.001, 0.999)).rgb;
  vec3 b = texture(uTo, clamp(toUv, 0.001, 0.999)).rgb;

  float d = length((uv - c) * vec2(ar, 1.0));
  float n = fbm(uv * vec2(ar, 1.0) * 2.0 + uSeed.xy * 10.0) * 0.5 + 0.5;
  float field = d * 0.7 + n * 0.45;
  const float W = 0.26;
  float t = uP * (1.5 + 2.0 * W) - W;
  float reveal = 1.0 - smoothstep(t - W, t + W, field);

  float front = 1.0 - abs(reveal * 2.0 - 1.0);
  vec3 col = mix(a, b, reveal) + uEdge * front * front * 0.22 * (1.0 - uP * 0.5);
  fragColor = vec4(col + dither(px), 1.0);
}
