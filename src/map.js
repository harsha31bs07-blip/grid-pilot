// The night map: one light for every few kilometres where people live, the power lines, the borders. Plain WebGL 2, no library.
// Lights and lines ask two small textures what the engine says right now: how much power a place gets, how full a line is.
const FLARE = 0.55; // seconds from the arrival of a blackout until a place is dark
const WIDE = 64,
  KX = 0.92; // places per texture row; degrees of longitude are shorter than those of latitude

const LAND_V = `#version 300 es
in vec2 at; uniform mat4 eye; out float in_; void main() { gl_Position = eye * vec4(at, 0., 1.); in_ = at.x; }`;
const LAND_F = `#version 300 es
precision mediump float; uniform vec4 paint; in float in_; out vec4 o;
void main() { o = mix(vec4(.03, .045, .04, 1.), paint, smoothstep(-20., -12., in_) * (1. - smoothstep(16., 20., in_))); } // our data of the neighbours ends there`;
const LIGHT_V = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 at; in vec2 how; in uvec2 fed; uniform mat4 eye; uniform float scale, halo, planned; uniform sampler2D served; out vec4 c;
float power(uint i) { return texelFetch(served, ivec2(int(i) % ${WIDE}, int(i) / ${WIDE}), 0).r; }
void main() {
  float v = mix(power(fed.x), power(fed.y), how.y), b = how.x, on = pow(v, 2.4); // some homes off already shows
  gl_Position = eye * vec4((mix(66., 98., at.x) - 82.) * ${KX}, mix(6., 38., at.y) - 22., 0., 1.);
  float turn = planned * smoothstep(.004, .1, 1. - v); // where the AI switches off by turns
  vec3 lamp = mix(mix(vec3(1., .64, .28), vec3(1., .84, .58), b), vec3(.28, 1., .62), .9 * turn), ember = vec3(.93, .20, .08);
  float near = scale / gl_Position.w;
  float full = pow(b, 2.6); // people live close together in cities: that is what has to shine
  if (halo > 0.) { gl_PointSize = near * (.25 + .9 * b); c = vec4(mix(ember * .5, lamp, on), .011 * full); if (b < .7) gl_Position = vec4(2., 2., 2., 1.); }
  else { float s = near * (.03 + .06 * full), thin = clamp(s / 2.8, .5, 1.); gl_PointSize = clamp(s, 2.8, 22.); c = vec4(mix(ember * .8, lamp, on), (.085 + 1.15 * full) * thin); }
}`;
const LIGHT_F = `#version 300 es
precision mediump float; in vec4 c; out vec4 o;
void main() { float r = length(gl_PointCoord - .5) * 2.; float a = max(0., 1. - r); o = vec4(c.rgb * c.a * a * (.5 + a), 1.); }`;
const LINE_V = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 corner; in vec4 ends; in uvec2 fed; in float tie; in float number; uniform mat4 eye; uniform vec2 screen; uniform float px; uniform sampler2D served, full;
out vec4 c; out float along; out float side; flat out float off; flat out float hot; flat out float way_;
float look(sampler2D t, uint i) { return texelFetch(t, ivec2(int(i) % ${WIDE}, int(i) / ${WIDE}), 0).r; }
void main() {
  vec4 a = eye * vec4(ends.xy, 0., 1.), b = eye * vec4(ends.zw, 0., 1.);
  vec2 way = (b.xy / b.w - a.xy / a.w) * screen; float len = max(length(way), .001); way /= len;
  float f = look(full, uint(number)), on = min(look(served, fed.x), look(served, fed.y));
  way_ = f < 0. ? -1. : 1.; off = on < .03 || f < -9. ? 1. : 0.; f = abs(f); hot = tie * smoothstep(.97, 1.03, f) * (1. - off);
  float w = px * mix(1.6, 5., hot);
  vec4 p = mix(a, b, corner.x); p.xy += vec2(-way.y, way.x) * corner.y * w / screen * p.w; gl_Position = p;
  c = off > .5 ? vec4(.75, .16, .07, .55) : mix(vec4(1., .62, .27, .16 + .34 * min(f, 1.)), vec4(1., .36, .12, 1.), hot);
  along = corner.x * len / px; side = corner.y; c.a *= mix(1., .45 + .55 * smoothstep(0., .5, f), 1. - off);
}`;
const LINE_F = `#version 300 es
precision mediump float; in vec4 c; in float along; in float side; flat in float off; flat in float hot; flat in float way_; uniform float time; out vec4 o;
void main() {
  float a = c.a * (1. - side * side);
  if (off > .5) a *= step(.5, fract(along / 9.)); else { float bead = fract(way_ * along / 46. - time * .55); a *= .7 + 1.5 * smoothstep(.72, .98, bead) * (1. - smoothstep(.985, 1., bead)); a *= 1. + hot * .3 * sin(time * 5.); } // light that runs the way the power goes
  o = vec4(c.rgb * a, 1.);
}`;

// Lights add up without a ceiling in their own picture; this exposes it like a camera, so that bright places keep their colour.
const FILM_V = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;
const FILM_F = `#version 300 es
precision highp float; uniform sampler2D seen; out vec4 o;
void main() { vec3 c = texelFetch(seen, ivec2(gl_FragCoord.xy), 0).rgb; float most = max(max(c.r, c.g), max(c.b, 1e-4)), to = 1. - exp(-1.15 * most); o = vec4(mix(c / most, vec3(1., .94, .80), .4 * smoothstep(1.2, 5., most) * step(.35, c.g / most)) * to, 1.); }`;

const times = (a, b) => {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k];
  return o;
};

export class NightMap {
  constructor(canvas, { lights, land, buses }) {
    const gl = canvas.getContext('webgl2', {
      stencil: true,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('This page needs WebGL 2.');
    Object.assign(this, {
      canvas,
      gl,
      buses,
      n: buses.length,
      panes: [],
      view: { x: 81.5, y: 21.5, far: 46, tilt: 0.42 },
      from: null,
      spin: 0,
    });
    const program = (v, f) => {
      const p = gl.createProgram();
      for (const [type, text] of [
        [gl.VERTEX_SHADER, v],
        [gl.FRAGMENT_SHADER, f],
      ]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, text);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const { name } = gl.getActiveUniform(p, i);
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u, at: (name) => gl.getAttribLocation(p, name) };
    };
    this.land = program(LAND_V, LAND_F);
    this.light = program(LIGHT_V, LIGHT_F);
    this.line = program(LINE_V, LINE_F);
    this.film = program(FILM_V, FILM_F);
    this.empty = gl.createVertexArray();
    this.wide = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.seen = gl.createTexture();
    this.pass = gl.createFramebuffer();
    // borders: every ring once as a fan for the ground and once as a line
    const points = [],
      ring = (list) =>
        list.map((r) => {
          const at = points.length / 2;
          for (const [x, y] of r) points.push((x - 82) * KX, y - 22);
          return [at, r.length];
        });
    // the neighbours' ground ends at the edge of our data: that edge is no coast, so it is not drawn as one
    const cut = ([x, y]) => x < 60.02 || x > 103.98 || y < 2.02 || y > 41.98,
      coast = land.others.flatMap((r) => {
        const parts = [[]];
        for (const q of r) cut(q) ? parts.push([]) : parts.at(-1).push(q);
        return parts.filter((k) => k.length > 2);
      });
    this.rings = {
      others: ring(land.others),
      coast: ring(coast),
      india: ring(land.india),
      states: Object.values(land.states).flatMap(ring),
    };
    this.landShape = this.shape(() => {
      this.fill(new Float32Array(points));
      this.point(this.land.at('at'), 2, gl.FLOAT, false, 0, 0);
    });
    this.count = lights.byteLength / 10;
    this.lightShape = this.shape(() => {
      const p = this.light;
      this.fill(lights);
      this.point(p.at('at'), 2, gl.UNSIGNED_SHORT, true, 10, 0);
      this.point(p.at('how'), 2, gl.UNSIGNED_BYTE, true, 10, 4);
      gl.enableVertexAttribArray(p.at('fed'));
      gl.vertexAttribIPointer(p.at('fed'), 2, gl.UNSIGNED_SHORT, 10, 6);
    });
    this.sides = [0, 1].map(() => ({
      served: this.table(this.n, 1),
      full: null,
      goal: new Float32Array(this.n).fill(1),
      shown: new Float32Array(this.n).fill(1),
      late: new Float32Array(this.n),
      from: new Float32Array(this.n),
    }));
  }

  shape(make) {
    const { gl } = this,
      v = gl.createVertexArray();
    gl.bindVertexArray(v);
    make();
    gl.bindVertexArray(null);
    return v;
  }
  fill(data) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  }
  point(at, size, type, norm, step, from, each = 0) {
    const { gl } = this;
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, type, norm, step, from);
    gl.vertexAttribDivisor(at, each);
  }
  /** A list of numbers for the shaders, in rows of 64. */
  table(n, value) {
    const { gl } = this,
      high = Math.ceil(n / WIDE),
      data = new Float32Array(WIDE * high).fill(value),
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, WIDE, high, 0, gl.RED, gl.FLOAT, data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    return {
      t,
      data,
      high,
      put: (list) => {
        data.set(list);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDE, high, gl.RED, gl.FLOAT, data);
      },
    };
  }

  /** The lines of a day: pairs of places, and the numbers of those between the regions. */
  lines(pairs, ties) {
    const { gl, buses } = this,
      m = pairs.length / 2,
      between = new Set(ties),
      at = (i) => [(buses[i][2] - 82) * KX, buses[i][3] - 22],
      p = this.line;
    const ends = new Float32Array(m * 4),
      fed = new Uint16Array(m * 2),
      rest = new Float32Array(m * 2);
    for (let i = 0; i < m; i++) {
      ends.set([...at(pairs[2 * i]), ...at(pairs[2 * i + 1])], 4 * i);
      fed.set([pairs[2 * i], pairs[2 * i + 1]], 2 * i);
      rest.set([between.has(i) ? 1 : 0, i], 2 * i);
    }
    this.m = m;
    this.lineShape = this.shape(() => {
      this.fill(new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]));
      this.point(p.at('corner'), 2, gl.FLOAT, false, 0, 0);
      this.fill(ends);
      this.point(p.at('ends'), 4, gl.FLOAT, false, 0, 0, 1);
      this.fill(fed);
      gl.enableVertexAttribArray(p.at('fed'));
      gl.vertexAttribIPointer(p.at('fed'), 2, gl.UNSIGNED_SHORT, 0, 0);
      gl.vertexAttribDivisor(p.at('fed'), 1);
      this.fill(rest);
      this.point(p.at('tie'), 1, gl.FLOAT, false, 8, 0, 1);
      this.point(p.at('number'), 1, gl.FLOAT, false, 8, 4, 1);
    });
    for (const s of this.sides) s.full = this.table(m, 0);
  }

  /** What the engine says about one side. The lights follow within a moment, or at once. */
  show(side, served, full, atOnce = false) {
    const s = this.sides[side];
    s.goal.set(served);
    if (atOnce) {
      s.shown.set(served);
      s.late.fill(0);
      s.served.put(s.shown);
    }
    if (full && s.full) s.full.put(full);
  }
  /** The next change on a side runs over the land from one point, like the blackout did: a place waits until the wave is there, flares up once and is dark. */
  wave(side, lon, lat, wait, seconds) {
    const s = this.sides[side],
      far = this.buses.map((b) => Math.hypot((b[2] - lon) * KX, b[3] - lat)),
      most = 16;
    for (let i = 0; i < this.n; i++) {
      s.late[i] = wait + 1e-3 + (seconds * Math.min(far[i], most)) / most + 0.12 * ((i * 0.618) % 1);
      s.from[i] = s.shown[i];
    }
  }
  follow(dt) {
    const quick = 1 - Math.exp(-dt / 0.14);
    for (const s of this.sides) {
      let moved = false;
      for (let i = 0; i < this.n; i++) {
        const goal = s.goal[i];
        let v = s.shown[i];
        if (s.late[i] > 0) {
          s.late[i] -= dt;
          if (s.late[i] <= 0) s.late[i] = -FLARE;
        } else if (s.late[i] < 0) {
          // the wave is here
          const t = (s.late[i] = Math.min(0, s.late[i] + dt)) / FLARE + 1,
            k = t < 0.2 ? 1 - 3.6 * t : t < 0.45 ? 0.28 + 1.6 * (t - 0.2) : 0.68 * (1 - (t - 0.45) / 0.55);
          v = goal + (s.from[i] - goal) * Math.max(0, k);
        } else if (v !== goal) {
          v += (goal - v) * quick;
          if (Math.abs(goal - v) < 0.002) v = goal;
        }
        if (v !== s.shown[i]) {
          s.shown[i] = v;
          moved = true;
        }
      }
      if (moved) s.served.put(s.shown);
    }
  }

  /** Fly to a view: longitude, latitude, distance, tilt. */
  look(to, seconds = 0) {
    if (seconds) {
      this.from = { ...this.view, to, t: 0, seconds };
    } else {
      this.from = null;
      this.view = { ...to };
    }
  }

  /** Where the camera stands for one pane. */
  eye(pane) {
    const { x, y, far, tilt } = this.view,
      box = pane.whole ?? pane,
      w = box.w * this.canvas.width,
      h = box.h * this.canvas.height,
      f = 1 / Math.tan(0.35),
      wide = w / h,
      back = far * (wide < 1 ? Math.min(1.9, 0.62 + 0.38 / wide) : 1) * 0.62;
    const s = Math.sin(tilt),
      c = Math.cos(tilt),
      cx = (x - 82) * KX,
      cy = y - 22,
      near = 0.1,
      away = 400;
    const see = new Float32Array([
      f / wide,
      0,
      0,
      0,
      0,
      f,
      0,
      0,
      0,
      0,
      (away + near) / (near - away),
      -1,
      0,
      0,
      (2 * away * near) / (near - away),
      0,
    ]);
    const turn = new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, -cx, -cy * c, -cy * s - back, 1]);
    const m = times(see, turn),
      up = pane.up ?? 0,
      aside = pane.aside ?? 0;
    for (let i = 0; i < 4; i++) {
      m[4 * i + 1] += up * m[4 * i + 3];
      m[4 * i] += aside * m[4 * i + 3];
    } // moves the picture out from behind a card
    return { m, scale: (h * f) / 2 };
  }
  /** Longitude and latitude to a point on the page, for the labels. */
  place(lon, lat, pane) {
    const { m } = this.eye(pane),
      box = pane.whole ?? pane,
      x = (lon - 82) * KX,
      y = lat - 22,
      w = m[3] * x + m[7] * y + m[15],
      r = this.canvas.getBoundingClientRect();
    return [
      (box.x + box.w * (0.5 + (0.5 * (m[0] * x + m[4] * y + m[12])) / w)) * r.width,
      (box.y + box.h * (0.5 - (0.5 * (m[1] * x + m[5] * y + m[13])) / w)) * r.height,
      w > 0,
    ];
  }

  /** The point of the page back to longitude and latitude. */
  under(px, py, pane) {
    const { m } = this.eye(pane),
      box = pane.whole ?? pane,
      r = this.canvas.getBoundingClientRect(),
      X = (((px - r.left) / r.width - box.x) / box.w - 0.5) * 2,
      Y = (0.5 - ((py - r.top) / r.height - box.y) / box.h) * 2;
    const a = m[0] - X * m[3],
      b = m[4] - X * m[7],
      e = X * m[15] - m[12],
      c = m[1] - Y * m[3],
      d = m[5] - Y * m[7],
      f = Y * m[15] - m[13],
      D = a * d - b * c;
    return [(e * d - b * f) / D / KX + 82, (a * f - e * c) / D + 22];
  }

  draw(seconds, dt) {
    this.follow(dt);
    const { gl, canvas } = this,
      ratio = Math.min(devicePixelRatio, 2),
      W = Math.round(canvas.clientWidth * ratio),
      H = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== W || canvas.height !== H || !this.ready) {
      canvas.width = W;
      canvas.height = H;
      this.ready = true;
      gl.bindTexture(gl.TEXTURE_2D, this.seen);
      if (this.wide) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pass);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.seen, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    if (this.from) {
      const f = this.from;
      f.t = Math.min(1, f.t + dt / f.seconds);
      const k = f.t * f.t * (3 - 2 * f.t);
      for (const q of ['x', 'y', 'tilt']) this.view[q] = f[q] + (f.to[q] - f[q]) * k;
      this.view.far = f.far * (f.to.far / f.far) ** k;
      if (f.t === 1) this.from = null;
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0.03, 0.045, 0.04, 1);
    gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    const inPixels = (p) => [
      Math.round(p.x * W),
      Math.round((1 - p.y - p.h) * H),
      Math.round(p.w * W),
      Math.round(p.h * H),
    ];
    const boxes = this.panes
      .map((pane) => ({
        pane,
        side: this.sides[pane.side],
        ...this.eye(pane),
        cut: inPixels(pane),
        box: inPixels(pane.whole ?? pane),
      }))
      .filter((p) => p.cut[2] > 1 && p.cut[3] > 1);
    for (const { box, cut, m } of boxes) {
      gl.viewport(...box);
      gl.scissor(...cut);
      gl.useProgram(this.land.p);
      gl.uniformMatrix4fv(this.land.u.eye, false, m);
      gl.bindVertexArray(this.landShape);
      gl.disable(gl.BLEND);
      const ground = (rings, ...paint) => {
        // even-odd filling: a fan flips the stencil, then the marked ground is painted
        gl.enable(gl.STENCIL_TEST);
        gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, 0, 1);
        gl.stencilOp(gl.INVERT, gl.INVERT, gl.INVERT);
        for (const [at, n] of rings) gl.drawArrays(gl.TRIANGLE_FAN, at, n);
        gl.colorMask(true, true, true, true);
        gl.stencilFunc(gl.EQUAL, 1, 1);
        gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO);
        gl.uniform4f(this.land.u.paint, ...paint);
        for (const [at, n] of rings) gl.drawArrays(gl.TRIANGLE_FAN, at, n);
        gl.disable(gl.STENCIL_TEST);
      };
      ground(this.rings.others, 0.038, 0.058, 0.05, 1);
      ground(this.rings.india, 0.075, 0.066, 0.04, 1);
      const edge = (rings, ...paint) => {
        gl.uniform4f(this.land.u.paint, ...paint);
        for (const [at, n] of rings) gl.drawArrays(gl.LINE_STRIP, at, n);
      };
      edge(this.rings.coast, 0.07, 0.11, 0.09, 1);
      edge(this.rings.states, 0.16, 0.13, 0.075, 1);
      edge(this.rings.india, 0.32, 0.25, 0.14, 1);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pass);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    for (const { box, cut, m, scale, side } of boxes) {
      gl.viewport(...box);
      gl.scissor(...cut);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, side.served.t);
      if (this.lineShape && side.full) {
        const { p, u } = this.line;
        gl.useProgram(p);
        gl.uniformMatrix4fv(u.eye, false, m);
        gl.uniform2f(u.screen, box[2] / 2, box[3] / 2);
        gl.uniform1f(u.px, ratio);
        gl.uniform1f(u.time, seconds);
        gl.uniform1i(u.served, 0);
        gl.uniform1i(u.full, 1);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, side.full.t);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindVertexArray(this.lineShape);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.m);
      }
      const { p, u } = this.light;
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.eye, false, m);
      gl.uniform1f(u.scale, scale);
      gl.uniform1f(u.planned, side.planned ? 1 : 0);
      gl.uniform1i(u.served, 0);
      gl.bindVertexArray(this.lightShape);
      for (const halo of [1, 0]) {
        gl.uniform1f(u.halo, halo);
        gl.drawArrays(gl.POINTS, 0, this.count);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.film.p);
    gl.uniform1i(this.film.u.seen, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.seen);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
