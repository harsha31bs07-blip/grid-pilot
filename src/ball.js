// a place of the map in space: on a ball that touches the map in the middle of the picture
export const BALL = `
uniform vec2 mid, tip; uniform float R, bend;
vec3 stand(vec2 m, float h, out vec3 n) {
  float l = (m.x - mid.x) * 6.2831853, y = (${0.5 - 49 / 128} - m.y) * 6.2831853, s = tanh(y), c = 1. / cosh(y);
  n = vec3(c * sin(l), tip.x * c * cos(l) - tip.y * s, tip.x * s + tip.y * c * cos(l));
  vec3 p = vec3(mid, -R) + n * (R + h); n = normalize(mix(vec3(0., 0., 1.), n, bend)); return mix(vec3(m, h), p, bend);
}`;

export const WIDE = 64; // places per texture row
// what the engine says about a place: how much power it gets
export const LOOK = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;
uniform sampler2D served; uniform usampler2D fed;
float power(sampler2D t, uint i) { return texelFetch(t, ivec2(int(i) % ${WIDE}, int(i) / ${WIDE}), 0).r; }
// power and "is it India" at a place of the picture, softly between the pieces
vec2 lit(sampler2D t, vec2 uv) {
  vec2 size = vec2(textureSize(fed, 0)), p = uv * size - .5, f = fract(p); ivec2 q = ivec2(floor(p)), most = ivec2(size) - 1; f = f * f * (3. - 2. * f);
  float sum = 0., in_ = 0.;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1); uint id = texelFetch(fed, clamp(q + o, ivec2(0), most), 0).r;
    float w = (o.x == 1 ? f.x : 1. - f.x) * (o.y == 1 ? f.y : 1. - f.y);
    if (id != 65535u) { sum += w * power(t, id); in_ += w; }
  }
  return vec2(in_ > .001 ? sum / in_ : 1., in_);
}
// the same close up, where the pieces would show as stairs
vec2 soft(sampler2D t, vec2 uv) {
  vec2 s = .85 / vec2(textureSize(fed, 0)); return (lit(t, uv + s * vec2(1., .3)) + lit(t, uv + s * vec2(-.3, 1.)) + lit(t, uv + s * vec2(-1., -.3)) + lit(t, uv + s * vec2(.3, -1.))) * .25;
}`;
