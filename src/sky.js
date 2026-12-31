// The cyclone over the map: the clouds of Amphan (a NASA photo) on a surface that stands up and turns, its shadow on the ground,
// and the wind around it. The wind needs no memory: the graphics chip works out where every streak is from the time alone.
import { BALL } from './ball.js';
const N = 96; // squares of the cloud's surface, each way
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;`;
const CLOUD = `
uniform sampler2D cloud; uniform float turn;
float part(vec2 uv, float k) { uv = clamp(uv, .004, .996); return textureLod(cloud, vec2(uv.x, (uv.y + k) / 2.), 0.).r; }
float mass(vec2 uv) { uv = clamp(uv, .03, .97); return textureLod(cloud, vec2(uv.x, (uv.y + 1.) / 2.), 4.5).r; }
vec2 spun(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y) * .5 + .5; }
// the eye of the photo is tiny, so its middle is drawn larger; the middle turns faster than the rim: two pictures that wind up and take turns, so that it never winds up for good
vec3 sky(vec2 p) {
  float r = length(p), fast = .15 / (.3 + 2. * r), t = turn * .09; p *= mix(.30, 1., smoothstep(0., .42, r)); vec3 sum = vec3(0.);
  for (int i = 0; i < 2; i++) {
    float at = fract(t + .5 * float(i)), w = 1. - abs(2. * at - 1.); vec2 uv = spun(p, turn * .22 + (at - .5) * fast);
    sum += w * vec3(part(uv, 0.), mass(uv), part(uv, 1.));
  }
  return sum;
}`;
const CLOUD_V = `${HEAD}
uniform mat4 eye; uniform vec2 at; uniform float size, up, flat_; ${CLOUD} ${BALL}
out vec2 p;
void main() {
  vec2 q = vec2(gl_VertexID % ${N + 1}, gl_VertexID / ${N + 1}) / ${N}. * 2. - 1.; p = q;
  float h = flat_ > 0. ? 0. : up * (.25 + sky(q).y * smoothstep(0., .12, length(q))); vec3 n;
  gl_Position = eye * vec4(stand(at + q * size + flat_ * size * vec2(.035, -.02), h, n), 1.);
}`;
const CLOUD_F = `${HEAD}
in vec2 p; uniform float power, flat_, flash; ${CLOUD}
out vec4 o;
void main() {
  vec3 c = sky(p); float r = length(p);
  if (flat_ > 0.) { o = vec4(0., 0., 0., c.z * .62 * power); return; } // its shadow
  float e = .02, dx = sky(p + vec2(e, 0.)).y - c.y, dy = sky(p + vec2(0., e)).y - c.y;
  float moon = clamp(.98 + (dx - dy) * 3.4, .5, 1.25); // the same low moon as on the mountains, from the south-west
  vec3 rgb = mix(vec3(.16, .22, .36), vec3(.96, .97, 1.), c.x) * moon;
  rgb += vec3(.8, .88, 1.) * flash * smoothstep(.45, .0, distance(p, vec2(.16, .1))) * c.z;
  c.z *= smoothstep(.0, .045, r) * .75 + .25; rgb *= mix(.35, 1., smoothstep(.0, .06, r)); float a = c.z * mix(.94, .8, smoothstep(.3, .9, r)) * power; o = vec4(rgb * a, a);
}`;
const TAIL = 14;
const WIND_V = `${HEAD}
uniform mat4 eye; uniform vec2 at, screen; uniform float size, up, time, px, power; out float a, side; ${BALL}
float rnd(float n) { return fract(sin(n * 91.345 + 47.853) * 43758.5453); }
void main() {
  float id = float(gl_InstanceID), life = 3.6 + 3.2 * rnd(id + .3), c = time / life + rnd(id), age = fract(c), key = id + floor(c) * 7.13;
  float r0 = mix(.4, 1.6, sqrt(rnd(key + .1))), a0 = rnd(key + .7) * 6.2832, in_ = .75 + .4 * rnd(key + .5), high = up * (.12 + 1.5 * rnd(key + .9) * smoothstep(1.4, .2, r0));
  float k = float(gl_VertexID >> 1) / ${TAIL}., s = float(gl_VertexID & 1) * 2. - 1.;
  vec4 q[2]; vec3 n;
  for (int i = 0; i < 2; i++) {
    float t = max(0., age - (k + float(i) * .02) * .13), r = max(.09, r0 * exp(-in_ * t)), w = a0 - 1.55 * (pow(r, -.9) - pow(r0, -.9)) / in_ - 1.1 * t;
    q[i] = eye * vec4(stand(at + vec2(cos(w), sin(w)) * r * size, high * smoothstep(0., .3, r + .1), n), 1.);
  }
  vec2 d = (q[0].xy / q[0].w - q[1].xy / q[1].w) * screen; d = length(d) < 1e-4 ? vec2(1., 0.) : normalize(d);
  q[0].xy += vec2(-d.y, d.x) * s * px * (1.5 - .7 * k) / screen * q[0].w; gl_Position = q[0]; side = s;
  a = (1. - k) * (1. - k) * smoothstep(0., .12, age) * smoothstep(1., .75, age) * smoothstep(1.6, .9, r0 * exp(-in_ * age)) * power;
}`;
const WIND_F = `${HEAD}
in float a, side; out vec4 o;
void main() { float k = a * (1. - side * side * .8) * .42; o = vec4(vec3(.86, .93, 1.) * k, k); }`;

export class Sky {
  constructor(map) {
    this.map = map;
    this.power = 0;
  }
  /** Where the storm is now; said again with every picture for as long as there is one. */
  say(eye) {
    this.eye = eye;
    this.said = performance.now();
  }
  begin(gl) {
    const { map } = this;
    this.cloud_ = map.program(CLOUD_V, CLOUD_F);
    this.wind_ = map.program(WIND_V, WIND_F);
    this.sheet = map.sheet(N, N);
    this.empty = gl.createVertexArray();
  }
  /** Once in every picture, before both sides are drawn. */
  step(dt, seconds, merc) {
    const there = this.eye && this.eye.wind > 8 && performance.now() - this.said < 250,
      goal = there ? Math.min(1, this.eye.wind / 34) : 0;
    this.power += (goal - this.power) * (1 - Math.exp(-dt / 0.5));
    if (this.power < 0.004) {
      this.at = null;
      this.power = 0;
      return;
    }
    if (!there) return;
    const [x, y] = merc(this.eye.lon, this.eye.lat),
      size = merc(this.eye.lon + (this.eye.reach / 102) * 2.5, this.eye.lat)[0] - x;
    // the engine speaks every ten minutes of the storm; in between it glides, but a new storm starts at its own place
    const far = this.at && Math.hypot(x - this.at[0], y - this.at[1]) > size * 1.5,
      k = !this.at || far ? 1 : 1 - Math.exp(-dt / 0.22);
    this.at = this.at ? [this.at[0] + (x - this.at[0]) * k, this.at[1] + (y - this.at[1]) * k] : [x, y];
    this.size = this.size && !far ? this.size + (size - this.size) * k : size;
    // now and then a flash inside the cloud
    const beat = seconds % 5.3;
    this.flash = seconds && beat < 0.35 ? Math.max(0, Math.sin(beat * 42)) * (1 - beat / 0.35) * 0.5 : 0;
  }
  paint(gl, eye, W, H) {
    const { map, at, size, power } = this;
    if (!at || !this.texture) return;
    const up = size * 0.11,
      seconds = map.time;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let u = this.cloud_.u;
    gl.useProgram(this.cloud_.p);
    gl.uniformMatrix4fv(u.eye, false, eye);
    map.tell(gl, u);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(u.cloud, 0);
    gl.uniform2f(u.at, ...at);
    gl.uniform1f(u.size, size);
    gl.uniform1f(u.up, up);
    gl.uniform1f(u.turn, seconds);
    gl.uniform1f(u.power, power);
    gl.uniform1f(u.flash, this.flash ?? 0);
    gl.bindVertexArray(this.sheet.shape);
    for (const flat of [1, 0]) {
      gl.uniform1f(u.flat_, flat);
      gl.drawElements(gl.TRIANGLES, this.sheet.count, gl.UNSIGNED_SHORT, 0);
    }
    if (!seconds) return; // less movement: the cloud alone
    u = this.wind_.u;
    gl.useProgram(this.wind_.p);
    gl.uniformMatrix4fv(u.eye, false, eye);
    map.tell(gl, u);
    gl.uniform2f(u.at, ...at);
    gl.uniform2f(u.screen, W / 2, H / 2);
    gl.uniform1f(u.size, size);
    gl.uniform1f(u.up, up);
    gl.uniform1f(u.time, seconds);
    gl.uniform1f(u.px, map.libre.getPixelRatio() * 0.5);
    gl.uniform1f(u.power, power);
    gl.bindVertexArray(this.empty);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (TAIL + 1) * 2, map.mobile ? 500 : 1100);
  }
}
