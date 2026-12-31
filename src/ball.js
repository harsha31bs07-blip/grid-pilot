// a place of the map in space: on a ball that touches the map in the middle of the picture
export const BALL = `
uniform vec2 mid, tip; uniform float R, bend;
vec3 stand(vec2 m, float h, out vec3 n) {
  float l = (m.x - mid.x) * 6.2831853, y = (${0.5 - 49 / 128} - m.y) * 6.2831853, s = tanh(y), c = 1. / cosh(y);
  n = vec3(c * sin(l), tip.x * c * cos(l) - tip.y * s, tip.x * s + tip.y * c * cos(l));
  vec3 p = vec3(mid, -R) + n * (R + h); n = normalize(mix(vec3(0., 0., 1.), n, bend)); return mix(vec3(m, h), p, bend);
}`;
