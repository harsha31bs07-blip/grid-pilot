// The cyclone over the map. No picture is moved here: the graphics chip works the cloud out again and again from the storm itself.
// 1. FIELD: how high and how thick the cloud is at every place, from bands, cells and an eye that turn with the wind.
// 2. MOON: how much moonlight reaches every place: slopes, and the shadows that high clouds throw on low ones.
// 3. VIEW: the cloud over the globe, with its depth; the lights of the towns glow through it. Around it, lines of wind.
import { BALL, LOOK } from './ball.js';
const N = 64; // squares of the surface that carries the cloud, each way
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;`;
const ALL_V = `${HEAD}
out vec2 uv; void main() { vec2 s = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; uv = s; gl_Position = vec4(s * 2. - 1., 0., 1.); }`;
// four kinds of noise that repeat without a seam: soft, soft again, cells, fine
const NOISE_F = `${HEAD}
in vec2 uv; out vec4 o;
vec2 h2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453) * 2. - 1.; }
float soft(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  #define G(a) dot(h2(mod(i + a, n) + n), f - a)
  return mix(mix(G(vec2(0., 0.)), G(vec2(1., 0.)), u.x), mix(G(vec2(0., 1.)), G(vec2(1., 1.)), u.x), u.y);
}
float cell(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p); float d = 1.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), r = g + .5 + .42 * h2(mod(i + g, n) + 3.7 * n) - f; d = min(d, dot(r, r)); }
  return 1. - sqrt(d);
}
float many(vec2 p, float n) { float s = 0., a = .55; for (int i = 0; i < 5; i++) { s += a * soft(p * n, n); n *= 2.; a *= .52; } return s; }
void main() {
  float c = cell(uv * 8., 8.) * .55 + cell(uv * 16., 16.) * .28 + cell(uv * 32., 32.) * .17;
  o = vec4(many(uv, 4.) * .9 + .5, many(uv + .37, 8.) * .95 + .5, c, many(uv + .71, 16.) + .5);
}`;
const FIELD_F = `${HEAD}
in vec2 uv; uniform sampler2D noise; uniform float t, might, hole; out vec4 o;
const float TAU = 6.2831853, TURN = 2.05; // how steeply the bands wind out of the middle
vec4 at(vec2 p, float d) { return textureLod(noise, p, d); }
void main() {
  vec2 p = uv * 2. - 1.; float r = length(p); if (r > 1.) { o = vec4(0.); return; }
  float L = log(r + .035), th = atan(p.y, p.x) / TAU, s = th - TURN * L / TAU, all = t * .011;
  vec4 a = vec4(0.), b = vec4(0.), c = vec4(0.); float norm = 0.;
  // the middle turns faster: two sets of clouds that wind up, fade and are born again somewhere else
  for (int i = 0; i < 2; i++) {
    float k = t / 17. + .5 * float(i), f = fract(k), n = floor(k) + 37. * float(i), w = 1. - abs(2. * f - 1.);
    float go = all + (f - .5) * .115 / (.16 + r); vec2 born = vec2(fract(n * .618), fract(n * .371));
    a += w * (at(vec2((s + go) * 2., L * .22) + born, 0.) - .5);
    b += w * (at(vec2((s + go) * 5., L * .62) + born.yx, 0.) - .5);
    c += w * (at(vec2((th + go) * 9., L * 1.43) + born, 0.) - .5);
    norm += w * w;
  }
  norm = 1. / sqrt(norm); a *= norm; b *= norm; c *= norm;
  float arm = .5 + .5 * cos(TAU * (2. * (s + all) + a.x * .75)), arm3 = .5 + .5 * cos(TAU * (5. * (s + all * 1.3) + b.y * 1.1 + .2));
  float shield = smoothstep(.70, .20, r + a.y * .38 - .12 * arm * might); // the closed roof around the eye
  // its rim is torn into threads that the wind pulls out along the bands
  float threads = b.x * 1.1 + b.w * .7 + a.w * .5;
  float band = smoothstep(.34, .98, arm * .56 + arm3 * .20 + a.x * .9 + b.x * .5 + .06) * smoothstep(1., .38, r);
  float lumps = c.z * 1.1 + c.w * .45, cover = max(shield * 1.45, band * .95) + threads * mix(.40, .10, shield) + lumps * .38 * (1. - shield) * smoothstep(.25, .6, r);
  float thick = smoothstep(.16, .92, cover); thick *= thick * (3. - 2. * thick) * .35 + .65;
  float veil = smoothstep(-.10, .60, b.x + a.x * .6 + b.w * .4) * smoothstep(1., .30, r) * .36; // thin ice clouds that stream out
  float roof = .30 + .42 * shield + .16 * band;
  float high_ = thick * (roof + lumps * .16 * (1. - shield) + ((arm3 - .5) * .075 + a.x * .17 + threads * .058) * mix(.6, 1., shield)) + veil * .10;
  float wall = exp(-pow((r - hole * 1.8) / (hole * .8), 2.)), open_ = smoothstep(hole * .70, hole * 1.45, r + b.x * hole * .3);
  high_ += wall * .16 * might; float eye = mix(1., open_, might);
  high_ = mix(.05 + .04 * c.z, high_, eye); thick = mix(.10, thick, eye);
  float rim = smoothstep(1., .74, r + a.z * .1);
  o = vec4(clamp(high_, 0., 1.) * rim, clamp(max(thick, veil), 0., 1.) * rim, 0., 1.);
}`;
const MOON_F = `${HEAD}
in vec2 uv; uniform sampler2D field; uniform vec2 one; out vec4 o;
const vec2 MOON = vec2(-.42, .30); // from the south-west, low
void main() {
  vec4 f = textureLod(field, uv, 0.); if (f.g < .004) { o = vec4(0.); return; }
  float h = f.r, shade = 0.;
  for (int i = 1; i <= 14; i++) { float k = float(i) * float(i) * .00062 + .003; shade = max(shade, (textureLod(field, uv + normalize(MOON) * k, 0.).r - h - k * 4.6) * 5.5); }
  float e = 1.5, x = textureLod(field, uv + vec2(one.x * e, 0.), 0.).r - textureLod(field, uv - vec2(one.x * e, 0.), 0.).r, y = textureLod(field, uv + vec2(0., one.y * e), 0.).r - textureLod(field, uv - vec2(0., one.y * e), 0.).r;
  float X = textureLod(field, uv + vec2(.012, 0.), 2.).r - textureLod(field, uv - vec2(.012, 0.), 2.).r, Y = textureLod(field, uv + vec2(0., .012), 2.).r - textureLod(field, uv - vec2(0., .012), 2.).r;
  vec3 n = normalize(vec3(-vec2(x, y) * .034 / (one.x * e * 2.) - vec2(X, Y) * 2.6, 1.));
  float sun = max(dot(n, normalize(vec3(MOON, .46))), 0.) * 1.28;
  float deep = clamp(.5 + (h - textureLod(field, uv, 5.).r) * 1.5, .2, 1.); // valleys see less of the sky
  float light = sun * (1. - clamp(shade, 0., 1.) * .88) * .80 + deep * .27;
  o = vec4(clamp(light, 0., 1.), f.g, h, 1.);
}`;
const CLOUD_V = `${HEAD}
uniform mat4 eye; uniform vec2 at; uniform float size, up, flat_; ${BALL}
out vec2 p, ground; out vec3 to, n;
void main() {
  vec2 q = vec2(gl_VertexID % ${N + 1}, gl_VertexID / ${N + 1}) / ${N}. * 2. - 1.; p = q;
  ground = at + q * size + flat_ * size * vec2(.030, -.022); to = stand(ground, flat_ > 0. ? 0. : up, n); gl_Position = eye * vec4(to, 1.); gl_Position.z = 0.;
}`;
const CLOUD_F = `${LOOK}
in vec2 p, ground; in vec3 to, n; uniform vec3 cam; uniform sampler2D moon, night; uniform vec2 frame; uniform float full, flat_, size, up, zone; uniform vec3 flash; out vec4 o;
void main() {
  float r = length(p);
  if (flat_ > 0.) { float a = textureLod(moon, p * .5 + .5, 2.5).g; o = vec4(0., 0., .012, .50) * a * full; return; } // its shadow on the ground
  // down through the cloud until the line from the eye meets its top
  vec3 d = normalize(to - cam), up_ = normalize(n), east = normalize(vec3(1., 0., 0.) - up_ * up_.x), south = cross(east, up_) * -1.;
  south = south.y < 0. ? -south : south; float down = max(.18, -dot(d, up_)); vec2 go = vec2(dot(d, east), dot(d, south)) / down * up / size * .5, q = p * .5 + .5; float z = 1.;
  for (int i = 0; i < 12; i++) { float h = textureLod(moon, q, 0.).b; if (h >= z) break; float k = max((z - h) * .5, .03); z -= k; q += go * k; }
  vec4 c = texture(moon, q); float light = c.r;
  vec3 rgb = mix(vec3(.050, .075, .150), vec3(.44, .55, .80), smoothstep(0., .55, light)); rgb = mix(rgb, vec3(.95, .97, 1.), smoothstep(.42, 1., light));
  float a = c.g * mix(.62, .95, smoothstep(.25, .62, c.b)), land = 0.;
  // the lamps under it light the cloud from below, as far as they still burn
  vec2 g = ground / frame; if (g.x > 0. && g.y > 0. && g.x < 1. && g.y < 1.) { vec2 l = lit(served, g); for (int i = 0; i < 4; i++) land += .25 * lit(served, clamp(g + (vec2(i & 1, i >> 1) * 2. - 1.) * size * .05 / frame, 0., 1.)).y; vec3 t = textureLod(night, g, 2.6).rgb; float lamp = smoothstep(.16, .85, t.r) * l.x * mix(.3, 1., l.y); rgb += vec3(1., .66, .30) * lamp * (.62 - .38 * c.b); }
  a *= mix(1., mix(1., .74, smoothstep(.10, .50, r)), land); // over land the story lies under it
  rgb += vec3(.62, .74, 1.) * flash.z * exp(-dot(p - flash.xy, p - flash.xy) * 90.) * (.4 + c.b);
  // how far gusts can break lines: a soft ring of light
  float w = r - zone; rgb = rgb * a; float ring = zone > 0. ? (exp(-w * w * 26000.) * .30 + exp(-abs(w) * 34.) * .07) : 0.;
  a *= full; o = vec4(rgb * full, a) + vec4(vec3(.80, .90, 1.) * ring, ring) * full * (1. - a * .4);
}`;
const TAIL = 18;
const WIND_V = `${HEAD}
uniform mat4 eye; uniform vec2 at, screen; uniform float size, up, time, px, power; out float a, side; ${BALL}
float rnd(float n) { return fract(sin(n * 91.345 + 47.853) * 43758.5453); }
void main() {
  float id = float(gl_InstanceID), life = 5.2 + 3.6 * rnd(id + .3), c = time / life + rnd(id), age = fract(c), key = id + floor(c) * 7.13;
  float r0 = mix(.45, 1.45, sqrt(rnd(key + .1))), a0 = rnd(key + .7) * 6.2832, in_ = .75 + .4 * rnd(key + .5), high = up * (.3 + 1.1 * rnd(key + .9) * smoothstep(1.4, .2, r0));
  float k = float(gl_VertexID >> 1) / ${TAIL}., s = float(gl_VertexID & 1) * 2. - 1.;
  vec4 q[2]; vec3 n;
  for (int i = 0; i < 2; i++) {
    float t = max(0., age - (k + float(i) * .02) * .24), r = max(.09, r0 * exp(-in_ * t)), w = a0 - 1.55 * (pow(r, -.9) - pow(r0, -.9)) / in_ - 1.1 * t;
    q[i] = eye * vec4(stand(at + vec2(cos(w), sin(w)) * r * size, high * smoothstep(0., .3, r + .1), n), 1.);
  }
  vec2 d = (q[0].xy / q[0].w - q[1].xy / q[1].w) * screen; d = length(d) < 1e-4 ? vec2(1., 0.) : normalize(d);
  q[0].xy += vec2(-d.y, d.x) * s * px * (1.6 - .7 * k) / screen * q[0].w; gl_Position = vec4(q[0].xy, 0., q[0].w); side = s;
  a = (1. - k) * (1. - k) * smoothstep(0., .2, age) * smoothstep(1., .7, age) * smoothstep(1.45, .9, r0 * exp(-in_ * age)) * power;
}`;
const WIND_F = `${HEAD}
in float a, side; out vec4 o;
void main() { float k = a * (1. - side * side * .8) * .34; o = vec4(vec3(.80, .90, 1.) * k, k); }`;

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
  /** Where gusts can break lines, for the shader of the lines: middle, reach, how much of it to show. */
  get danger() {
    return this.at ? [...this.at, Math.max(1e-6, this.zone * this.size), this.power] : [0, 0, 1e-6, 0];
  }
  /** Is this place under the thick part of the cloud? */
  over(lon, lat) {
    if (!this.at || this.power < 0.3) return false;
    const [x, y] = this.map.merc(lon, lat);
    return Math.hypot(x - this.at[0], y - this.at[1]) < this.size * 0.62;
  }
  begin(gl) {
    const { map } = this;
    this.gl = gl;
    this.cloud_ = map.program(CLOUD_V, CLOUD_F);
    this.wind_ = map.program(WIND_V, WIND_F);
    this.sheet = map.sheet(N, N);
    this.empty = gl.createVertexArray();
  }
  /** The workshop of the cloud, set up when the first storm comes. */
  workshop() {
    const { gl, map } = this,
      fine = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'),
      target = (size, kind, wrap) => {
        const t = map.texture();
        gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(size)), kind, size, size);
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, wrap);
        const f = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return { t, f, size };
      };
    this.noise_ = map.program(ALL_V, NOISE_F);
    this.field_ = map.program(ALL_V, FIELD_F);
    this.moon_ = map.program(ALL_V, MOON_F);
    this.noise = target(512, gl.RGBA8, gl.REPEAT);
    const size = map.mobile ? 640 : 1280;
    this.field = target(size, fine ? gl.RGBA16F : gl.RGBA8, gl.CLAMP_TO_EDGE);
    this.moon = target(size, gl.RGBA8, gl.CLAMP_TO_EDGE);
    this.fill(this.noise_, this.noise, null);
  }
  fill({ p, u }, to, from, more) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
    gl.viewport(0, 0, to.size, to.size);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from?.t ?? null);
    more?.(u);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, to.t);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  /** Before the map is drawn: the cloud in one picture, its moonlight in the next. */
  make(gl) {
    if (!this.at) return;
    for (const k of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.BLEND, gl.SCISSOR_TEST]) gl.disable(k);
    gl.colorMask(true, true, true, true);
    const first = !this.noise;
    if (first) this.workshop();
    this.turn = !this.turn;
    const seconds = this.map.time || 40;
    if (this.turn || first)
      this.fill(this.field_, this.field, this.noise, (u) => {
        gl.uniform1f(u.t, seconds % 3600);
        gl.uniform1f(u.might, this.might);
        gl.uniform1f(u.hole, this.hole);
      });
    if (!this.turn || first) this.fill(this.moon_, this.moon, this.field, (u) => gl.uniform2f(u.one, 1 / this.field.size, 1 / this.field.size));
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** Once in every picture, before both sides are drawn. */
  step(dt, seconds, merc) {
    const there = this.eye && this.eye.wind > 8 && performance.now() - this.said < 250,
      goal = there ? Math.min(1, this.eye.wind / 30) : 0;
    this.power += (goal - this.power) * (1 - Math.exp(-dt / 0.32));
    if (this.power < 0.004) {
      this.at = null;
      this.power = 0;
      return;
    }
    if (!there) return;
    const [x, y] = merc(this.eye.lon, this.eye.lat),
      km = (merc(this.eye.lon + 1, this.eye.lat)[0] - x) / (111.2 * Math.cos((this.eye.lat * Math.PI) / 180)),
      { wind, ring } = this.eye,
      size = Math.min(1050, Math.max(520, this.eye.reach * 2.5)) * km;
    // the engine speaks every ten minutes of the storm; in between it glides, but a new storm starts at its own place
    const far = !this.at || Math.hypot(x - this.at[0], y - this.at[1]) > size * 1.5,
      k = far ? 1 : 1 - Math.exp(-dt / 0.22),
      near = (a, b) => (far || a === undefined ? b : a + (b - a) * k);
    this.at = [near(this.at?.[0], x), near(this.at?.[1], y)];
    this.size = near(this.size, size);
    // the eye opens in a strong storm and closes when the wind drops
    this.might = near(this.might, Math.min(1, Math.max(0, (wind - 24) / 18)));
    this.hole = near(this.hole, Math.min(0.062, Math.max(0.04, (ring * km) / size)));
    // where gusts of 20 m/s end, the same rule as in the engine
    const wide = ring * (Math.E * Math.max(0, (1.275 * wind) / 20) ** 2) ** (2 / 3);
    this.zone = near(this.zone, 1.275 * wind > 20 ? Math.min(0.95, (wide * km) / size) : 0);
    // now and then a flash inside the cloud
    const beat = seconds % 4.7,
      n = Math.floor(seconds / 4.7),
      a = n * 2.4;
    this.flash = [0.24 * Math.cos(a), 0.24 * Math.sin(a), seconds && beat < 0.4 ? Math.max(0, Math.sin(beat * 38)) * (1 - beat / 0.4) * 0.9 : 0];
  }
  paint(gl, eye, side, W, H) {
    const { map, at, size, power } = this;
    if (!at || !this.moon) return;
    const up = size * 0.075,
      seconds = map.time;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let u = this.cloud_.u;
    gl.useProgram(this.cloud_.p);
    gl.uniformMatrix4fv(u.eye, false, eye);
    map.tell(gl, u);
    [
      ['moon', this.moon.t],
      ['night', map.night],
      ['served', side.servedT.t],
      ['fed', map.fed],
    ].forEach(([name, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(u[name], i);
    });
    gl.uniform2f(u.frame, 13 / 128, 14 / 128);
    gl.uniform2f(u.at, ...at);
    gl.uniform1f(u.size, size);
    gl.uniform1f(u.up, up);
    gl.uniform1f(u.full, power);
    gl.uniform1f(u.zone, this.zone);
    gl.uniform3f(u.flash, ...this.flash);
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
    gl.uniform1f(u.px, map.libre.getPixelRatio() * 0.6);
    gl.uniform1f(u.power, power);
    gl.bindVertexArray(this.empty);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (TAIL + 1) * 2, map.mobile ? 180 : 380);
  }
}
