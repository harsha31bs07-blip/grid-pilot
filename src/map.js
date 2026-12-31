// The night map. MapLibre moves the camera and draws streets and names; the picture of India at night (NASA), the power lines on their real ways
// and the darkness are drawn here, inside the same picture. The shaders ask two small textures what the engine says right now:
// how much power a place gets, and how full a line is.
import { Map as Libre, setWorkerUrl } from 'maplibre-gl';
import { BALL, LOOK, WIDE } from './ball.js';
import { Sky } from './sky.js';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
setWorkerUrl(workerUrl);

const FLARE = 0.55; // seconds from the arrival of a blackout until a place is dark
const KX = 0.92; // degrees of longitude are shorter than those of latitude
const TILES = 'https://tiles.openfreemap.org/planet',
  GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

// the picture: pieces x 87 to 99 and y 49 to 62 of zoom 7. All points are counted from its corner, so that 32 bits are enough when zoomed in
const FROM = [87 / 128, 49 / 128],
  SIZE = [13 / 128, 14 / 128];

// the picture of the whole Earth: its corners on the map, from 12 to 152 degrees east and 64 north to 48 south
const EARTH = [0.5333333333, 0.2666934428, 0.9222222222, 0.6523855844];
const LAMPS = 6.6; // squares of 5 to 10 points on the screen, one lamp in each
const soft = (t) => (t = Math.min(1, Math.max(0, t))) * t * (3 - 2 * t);
// the land stands up: real heights, drawn larger than they are, and flat again near the streets
const ROWS = 256,
  COLS = 232,
  TALL = 0.0045; // the height of Everest on the map, in widths of the world
const HIGH = `uniform sampler2D heights; uniform float lift;
float high(vec2 uv) { vec2 e = smoothstep(vec2(0.), vec2(.08), uv) * smoothstep(vec2(0.), vec2(.08), 1. - uv); return pow(textureLod(heights, uv, 0.).r, 1.7) * lift * e.x * e.y; }
${BALL}`;
// the ground at night: NASA's Blue Marble under a moon, a sea that shines, and air that turns the rim blue
const DUSK = `
uniform vec3 cam;
vec3 dusk(vec3 c, vec3 n, vec3 p, float moon) {
  float g = dot(c, vec3(.3, .55, .15)), sea = smoothstep(.01, .06, c.b - c.r); vec3 v = normalize(cam - p);
  vec3 land = pow(mix(vec3(g), c, .42), vec3(1.18)) * vec3(.40, .46, .74) * moon + vec3(.010, .016, .036);
  vec3 h = normalize(v + normalize(vec3(.62, .30, .72))); float shine = pow(max(dot(n, h), 0.), 26.);
  vec3 water = vec3(.007, .018, .052) + c * vec3(.35, .52, .62) * .62 + vec3(.20, .30, .55) * shine * .62;
  vec3 o = mix(land, water, sea); float rim = 1. - max(dot(n, v), 0.);
  return mix(o, vec3(.20, .38, .82), pow(rim, 3.4) * .70 * bend);
}`;
const SHEET_V = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; uniform mat4 eye; out vec2 uv; out vec3 at, n; ${HIGH}
void main() { uv = vec2(gl_VertexID % ${COLS + 1}, gl_VertexID / ${COLS + 1}) / vec2(${COLS}., ${ROWS}.); at = stand(uv * vec2(${SIZE}), high(uv), n); gl_Position = eye * vec4(at, 1.); gl_Position.z = 0.; }`; // no depth: the ball falls behind the far plane that the flat map needs
const EDGE_V = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 corner; in vec4 ends; uniform mat4 eye; uniform vec2 screen; uniform float px; out float side; ${HIGH}
void main() {
  vec3 n; vec4 a = eye * vec4(stand(ends.xy, high(ends.xy / vec2(${SIZE})), n), 1.), b = eye * vec4(stand(ends.zw, high(ends.zw / vec2(${SIZE})), n), 1.);
  vec2 way = (b.xy / b.w - a.xy / a.w) * screen; way = length(way) < .01 ? vec2(1., 0.) : normalize(way);
  vec4 p = mix(a, b, corner.x); p.xy += vec2(-way.y, way.x) * corner.y * (px + .5) / screen * p.w; gl_Position = vec4(p.xy, 0., p.w); side = corner.y * (px + .5);
}`;
const EDGE_F = `#version 300 es
precision highp float; in float side; uniform vec4 color; uniform float px; out vec4 o;
void main() { float a = color.a * clamp(px + .5 - abs(side), 0., 1.); o = vec4(color.rgb * a, a); }`;
const PHOTO_F = `${LOOK}
in vec2 uv; in vec3 at, n; uniform sampler2D night, preview, other, relief, soil; uniform float raised, fade, near, planned, versus, close, bend, town, deep, spark, level; out vec4 o; ${DUSK}
// single lamps, one in each square of a grid that gets finer with the zoom: many where the photo is bright, few where it is dim
float dots(vec2 p, float bright) {
  float px = fwidth(p.x), sum = 0.; vec2 q = floor(p - .5);
  for (int i = 0; i < 4; i++) { // a lamp stands anywhere in its square, so that no rows show
    vec2 c = q + vec2(i & 1, i >> 1); uvec2 h = uvec2(ivec2(c) + 8) * uvec2(1597334677u, 3812015801u); uint n = (h.x ^ h.y) * 1597334677u; n ^= n >> 15; n *= 2246822519u; n ^= n >> 13; n *= 3266489917u; n ^= n >> 16;
    vec3 r = vec3(n & 1023u, (n >> 10) & 1023u, (n >> 20) & 1023u) / 1023.; float d = distance(p, c + r.xy), k = fract(r.x * 7.3 + r.y * 3.1), wide = .10 + .15 * k * k;
    sum += smoothstep(wide + px * .7, max(0., wide - px * .7), d) * smoothstep(r.z * .60 + .03, r.z * .60 + .20, bright) * (.6 + .5 * k);
  }
  return sum;
}
void main() {
  vec3 c = texture(night, uv).rgb; if (deep > 0.) c = mix(c, textureLod(night, uv, 3.4).rgb, deep); vec2 l = deep > 0. ? soft(served, uv) : lit(served, uv);
  c = clamp(c + (c - textureLod(night, uv, 1.6).rgb) * .45 * close * (1. - deep), 0., 1.); // close up the picture is stretched: its small lights get their edges back
  if (fade > 0.) c = mix(c, texture(preview, uv).rgb, fade);
  float gap = versus > 0. ? (l.x - (deep > 0. ? soft(other, uv) : lit(other, uv)).x) * l.y : 0., kept = smoothstep(.12, .7, gap), lost = -gap; // against the side without the AI
  // the picture holds two things: moonlit land, which is bluish, and lamps, which are not
  float warm = smoothstep(.02, .16, c.r - c.b * .55), glow = max(0., dot(c, vec3(.34, .38, .28)) - .10) / .90 * warm;
  // the camera of the satellite is blinded by a city: its middle comes back from what lies around it
  float core = textureLod(night, uv, 4.).g, hot = pow(glow, mix(1.05, 1.7, close)) * mix(1., .62 + .46 * core, close), lamps = hot * mix(1., .75 / (.75 + .60 * hot), town), under = town * hot * hot * .7, bright = hot; hot *= mix(1., .50, town);
  // moonlight on the mountains, from a Blender render of the real heights
  float shade = texture(relief, uv).r / .853, moon = mix(1., shade < 1. ? pow(shade, 1.5) : 1. + (shade - 1.) * 3., raised);
  vec3 land = dusk(texture(soil, uv).rgb, normalize(n), at, moon); land = mix(land, land * 1.35 + vec3(.022, .026, .046) * moon, l.y); // India a little nearer to the moon than its neighbours
  land = mix(land, vec3(.060, .092, .180) * mix(1., moon, .35), deep * .88 * l.y); // close to the ground: one calm night blue under the streets
  float on = pow(l.x, 1.7), cut = planned * smoothstep(.004, .1, 1. - l.x) * l.y;
  vec3 lamp = mix(mix(vec3(1., .55, .16), vec3(1., .76, .36), smoothstep(.06, .5, hot)), vec3(1., .94, .80), smoothstep(.5, .95, hot)); lamp = mix(lamp, vec3(.36, 1., .66), cut * .85);
  lamp *= mix(vec3(.62, .46, .32) * mix(1., .38, close), vec3(1.12), l.y); // the neighbours stay quiet
  vec3 ember = vec3(.62, .13, .05) * lamps * .55 * l.y;
  vec3 dead = land * mix(1., .30, l.y * (1. - on)) * (1. - under * on * (1. - deep)); // no blue moonlight under the lamps of a city
  lamp = mix(lamp, vec3(.40, 1., .66) * (.8 + .6 * lamps), kept); dead = mix(dead, vec3(.020, .165, .098) + land * vec3(.4, 1.25, .8), kept * mix(.9, .42, close) * mix(1., .62, deep)); // saved by the AI
  lamp = mix(lamp, vec3(1., .42, .18), smoothstep(.02, .25, lost) * .85); // and what it took away, also where that is little
  dead += vec3(.95, .36, .14) * .8 * smoothstep(.16, 0., abs(lost - .5)) * step(.05, lost); // an edge around what only the AI's side lost
  vec3 light = mix(ember, lamp * pow(lamps, mix(.70, 1.05, close)), on) * mix(1., .13, deep);
  if (spark > 0.) {
    float fine = fract(level); vec2 p = uv * vec2(${SIZE}) * exp2(floor(level));
    light = light * mix(1., .55, spark) + mix(lamp, vec3(1., .84, .56), .5) * (dots(p, bright) * (1. - fine) + dots(p * 2., bright) * fine) * spark * on * mix(.35, 1., l.y);
  }
  o = vec4((dead + light) * near, 1.);
  o.rgb += vec3(1., .62, .26) * pow(textureLod(night, uv, 3.6).r, 1.6) * .42 * on * (1. - kept) * near * (1. - close) * mix(.4, 1., l.y); // light in the air over the towns
  // around this picture the whole Earth goes on
  vec2 rim = smoothstep(vec2(0.), vec2(.10), uv) * smoothstep(vec2(0.), vec2(.10), 1. - uv);
  o *= max(l.y, near) * rim.x * rim.y;
}`;
const DARK_F = `${LOOK}
in vec2 uv; uniform sampler2D other; uniform float near, versus; out vec4 o;
void main() {
  vec2 l = soft(served, uv); float off = l.y * (1. - pow(l.x, 1.3)) * near; o = vec4(vec3(.030, .010, .007) * off, .86 * off);
  if (versus > 0.) { float kept = smoothstep(.12, .7, (l.x - soft(other, uv).x) * l.y) * near * .12; o += vec4(vec3(.2, .9, .5) * kept, kept) * (1. - off); }
}`; // over the streets
const LINE_V = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 corner; in vec4 ends; in float before; in uvec4 how; // from, to, number, kind: 1 between the regions, 2 the 220 kV level
uniform mat4 eye; uniform vec2 screen; uniform vec4 storm; uniform float px, wide, small, beam; uniform sampler2D served, full;
${HIGH}
out vec4 c; out float along, side; out vec2 here; flat out float off, gone, hot, way_, fat, long_;
float look(sampler2D t, uint i) { return texelFetch(t, ivec2(int(i) % ${WIDE}, int(i) / ${WIDE}), 0).r; }
void main() {
  vec3 n; vec4 a = eye * vec4(stand(ends.xy, high(ends.xy / vec2(${SIZE})), n), 1.), b = eye * vec4(stand(ends.zw, high(ends.zw / vec2(${SIZE})), n), 1.);
  vec2 way = (b.xy / b.w - a.xy / a.w) * screen; float len = length(way); way = len < .01 ? vec2(1., 0.) : way / len;
  float f = look(full, how.z), on = min(look(served, how.x), look(served, how.y)), tie = (how.w & 1u) == 1u ? 1. : 0., low = (how.w & 2u) == 2u ? 1. : 0.;
  way_ = f < 0. ? -1. : 1.; gone = f < -9. ? 1. : 0.; off = max(gone, on < .03 ? 1. : 0.); f = abs(f); hot = mix(smoothstep(1.0, 1.06, f) * small, smoothstep(.97, 1.03, f), tie) * (1. - off);
  float scale = mix(min(wide, 1.65), wide, max(off, smoothstep(.97, 1., f)));
  // a line over its limit is drawn a second time as a beam (beam = 1): a wider strip around it, for the glow and the round ends
  float w = beam > .5 ? 18. * px : px * mix(1.7, 1.2, low) * scale + px, t = beam > .5 ? corner.x + (corner.x * 2. - 1.) * w / max(len, .01) : corner.x; fat = w / px; long_ = len; here = vec2(t * len, corner.y * w);
  vec4 p = mix(a, b, corner.x); p.xy += (vec2(-way.y, way.x) * corner.y * w + way * (corner.x * 2. - 1.) * w * min(beam, 1.)) / screen * p.w; gl_Position = beam > .5 && hot < .01 ? vec4(2., 2., 2., 1.) : vec4(p.xy, 0., p.w);
  vec4 calm = vec4(.72, .82, 1., mix(mix(.15, .065, low), mix(.47, .37, low), smoothstep(.5, 1., f))); calm.rgb = mix(calm.rgb, vec3(1., .74, .42), smoothstep(.7, 1., f));
  float risk = storm.w * smoothstep(storm.z, storm.z * .55, distance(mix(ends.xy, ends.zw, corner.x), storm.xy)); calm = mix(calm, vec4(1., .86, .58, .62), risk * .8); // where gusts can break it
  c = off > .5 ? vec4(.92, .27, .13, mix(mix(.42, .2, low), .9, gone)) : calm;
  along = before + t * length(ends.zw - ends.xy); side = corner.y;
}`;
const LINE_F = `#version 300 es
precision highp float; in vec4 c; in float along, side; in vec2 here; flat in float off, gone, hot, way_, fat, long_; uniform float time, beat, beam, px; out vec4 o;
void main() {
  if (beam > .5) { // first the thin line in one colour, then its bright core and a soft glow (with MAX, so that the joints of a bent line do not show)
    float d = length(vec2(max(0., max(-here.x, here.x - long_)), here.y)) / px, body = 1. - smoothstep(2.1, 2.1 + 1.3 / px, d), core = 1. - smoothstep(.2, 1.7, d);
    float glow = (.50 * exp(-d * d / 26.) + .20 * exp(-d * d / 90.)) * smoothstep(18., 11., d) * (1. + .12 * sin(time * 2.2));
    float bead = fract(way_ * along / beat * .5 - time * .3), k = smoothstep(.45, .95, bead) * (1. - smoothstep(.95, 1., bead));
    if (beam < 1.5) o = vec4(1., .47, .19, 1.) * body * hot;
    else o = vec4(max(vec3(1., .42, .12) * glow * (1. + .5 * k), vec3(1., .92, .78) * core * (.62 + .38 * k)), max(glow, core)) * hot;
    return;
  }
  float edge = clamp((1. - abs(side)) * fat, 0., 1.), a = c.a * edge; vec3 rgb = c.rgb;
  if (off > .5) a *= mix(1., step(.45, fract(along / beat * 9.)), gone);
  else { float bead = fract(way_ * along / beat - time * .45), k = smoothstep(.86, .985, bead) * (1. - smoothstep(.985, 1., bead)); rgb = mix(rgb, vec3(1., .95, .82), k * .7); a = min(1., a * (.85 + 1.1 * k)); } // light that runs the way the power goes
  o = vec4(rgb * a, a);
}`;

// The planet itself and the space around it, worked out for every point of the screen
const EARTH_V = `#version 300 es
precision highp float; uniform vec3 rayA, rayB, rayC; out vec3 ray; out vec2 s;
void main() { s = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; ray = rayA + rayB * s.x + rayC * s.y; gl_Position = vec4(s, 0., 1.); }`;
const EARTH_F = `#version 300 es
precision highp float; precision highp sampler2D; in vec3 ray; in vec2 s; uniform sampler2D earth; out vec4 o;
${BALL} ${DUSK}
float rnd(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 d = normalize(ray), c = vec3(mid, -R), q = cam - c; float b = dot(q, d), k = dot(q, q), far = sqrt(max(0., k - b * b)), hit = R * R - far * far;
  vec3 space = vec3(.006, .009, .022);
  vec2 cell = floor(gl_FragCoord.xy / 3.); float star = rnd(cell); space += vec3(.75, .84, 1.) * smoothstep(.9985, 1., star) * (.15 + .5 * rnd(cell + 7.));
  float out_ = max(0., far / R - 1.); vec3 air = vec3(.50, .72, 1.) * exp(-out_ * 260.) * .62 + vec3(.13, .30, .80) * exp(-out_ * 42.) * .42 + vec3(.05, .11, .36) * exp(-out_ * 9.) * .45;
  vec3 col = space * (1. - exp(-out_ * 12.)) + air;
  if (hit > 0. && b < 0.) {
    vec3 p = cam + d * (-b - sqrt(hit)), n = (p - c) / R;
    float north = -n.y, sn = tip.y * north + tip.x * n.z, l = atan(n.x, tip.y * n.z - tip.x * north); // back to a place on the map
    vec2 m = vec2(mid.x + l / 6.2831853, .5 - .5 * log((1. + sn) / (1. - sn)) / 6.2831853 - ${FROM[1]});
    vec2 uv = (m + vec2(${FROM}) - vec2(${EARTH.slice(0, 2)})) / vec2(${EARTH[2] - EARTH[0]}, ${EARTH[3] - EARTH[1]});
    vec2 e = smoothstep(vec2(0.), vec2(.03), uv) * smoothstep(vec2(0.), vec2(.03), 1. - uv);
    vec3 ground = mix(vec3(.01, .03, .10), textureLod(earth, clamp(uv, 0., 1.), 0.).rgb, e.x * e.y);
    col = mix(col, dusk(ground, n, p, 1.), smoothstep(0., .006, hit / (R * R)));
  }
  o = vec4(col, 1.) * bend;
}`;

/** The way back through a 4 x 4 matrix. */
const inverse = (m) => {
  const a = Array.from({ length: 4 }, (_, r) => [0, 1, 2, 3].map((c) => m[c * 4 + r]).concat([0, 1, 2, 3].map((c) => +(c === r))));
  for (let i = 0; i < 4; i++) {
    let best = i;
    for (let r = i + 1; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[best][i])) best = r;
    [a[i], a[best]] = [a[best], a[i]];
    const d = a[i][i];
    for (let c = 0; c < 8; c++) a[i][c] /= d;
    for (let r = 0; r < 4; r++) {
      if (r === i) continue;
      const k = a[r][i];
      for (let c = 0; c < 8; c++) a[r][c] -= k * a[i][c];
    }
  }
  return a.map((r) => r.slice(4)); // rows
};
const shift = (m, [x, y]) => {
  // the matrix of the map, with our own corner as the starting point; in 64 bits
  const o = Float64Array.from(m);
  for (let i = 0; i < 4; i++) o[12 + i] += m[i] * x + m[4 + i] * y;
  return o;
};
const merc = (lon, lat) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return [(lon + 180) / 360 - FROM[0], 0.5 - Math.log((1 + s) / (1 - s)) / 4 / Math.PI - FROM[1]];
};

/** Streets, water and names from OpenFreeMap: they come in when somebody goes near. */
function style(rings) {
  const india = { type: 'MultiPolygon', coordinates: rings.map((r) => [[...r, r[0]]]) };
  const lamp = '#ffb35a',
    grow = (...stops) => ['interpolate', ['exponential', 1.6], ['zoom'], ...stops],
    road = (id, min, classes, color, width, opacity) => ({
      id,
      type: 'line',
      source: 'near',
      'source-layer': 'transportation',
      minzoom: min,
      filter: ['match', ['get', 'class'], classes, true, false],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': width, 'line-opacity': opacity },
    }),
    lamps = (id, min, classes, color, width, dash, opacity) => {
      const r = road(id, min, classes, color, width, opacity);
      return { ...r, paint: { ...r.paint, 'line-dasharray': dash } };
    },
    name = (id, min, classes, size, color, max = 24) => ({
      id,
      type: 'symbol',
      source: 'near',
      'source-layer': 'place',
      minzoom: min,
      maxzoom: max,
      filter: ['match', ['get', 'class'], classes, true, false],
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']],
        'text-font': ['Noto Sans Regular'],
        'text-size': size,
        'text-max-width': 8,
        'text-padding': 6,
      },
      paint: { 'text-color': color, 'text-halo-color': 'rgba(5, 9, 18, .85)', 'text-halo-width': 1.4 },
    });
  const called = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']],
    halo = { 'text-halo-color': 'rgba(5, 9, 18, .9)', 'text-halo-width': 1.4 },
    // the name of a road or a river, written along it
    along = (id, min, layer, classes, color, size, space = 340) => ({
      id,
      type: 'symbol',
      source: 'near',
      'source-layer': layer,
      minzoom: min,
      filter: ['match', ['get', 'class'], classes, true, false],
      layout: { 'symbol-placement': 'line', 'symbol-spacing': space, 'text-field': called, 'text-font': ['Noto Sans Regular'], 'text-size': size, 'text-padding': 14, 'text-max-angle': 30 },
      paint: { 'text-color': color, ...halo },
    }),
    // a place that people know: a dot and its name
    spot = (id, min, layer, filter, color, size = 12) => ({
      id,
      type: 'symbol',
      source: 'near',
      'source-layer': layer,
      minzoom: min,
      filter,
      layout: {
        'text-field': ['format', '•\n', { 'font-scale': 1.3 }, called, {}],
        'text-font': ['Noto Sans Regular'],
        'text-size': size,
        'text-max-width': 9,
        'text-line-height': 1.05,
        'text-padding': 12,
        'symbol-sort-key': ['coalesce', ['get', 'rank'], 9],
      },
      paint: { 'text-color': color, ...halo },
    }),
    kind = (classes, rank = 99) => ['all', ['match', ['get', 'class'], classes, true, false], ['<=', ['coalesce', ['get', 'rank'], 1], rank]];
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      near: { type: 'vector', url: TILES },
    },
    layers: [
      { id: 'ground', type: 'background', paint: { 'background-color': '#070b14' } },
      { id: 'sea', type: 'fill', source: 'near', 'source-layer': 'water', filter: ['==', ['get', 'class'], 'ocean'], paint: { 'fill-color': '#040a1c' } },
      {
        id: 'coast',
        type: 'line',
        source: 'near',
        'source-layer': 'water',
        filter: ['==', ['get', 'class'], 'ocean'],
        maxzoom: 7,
        paint: { 'line-color': '#4f6fa8', 'line-width': 0.8, 'line-opacity': 0.22 },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'near',
        'source-layer': 'water',
        minzoom: 7,
        paint: { 'fill-color': '#0a1840', 'fill-opacity': grow(7, 0, 9, 0.95) },
      },
      {
        id: 'rivers',
        type: 'line',
        source: 'near',
        'source-layer': 'waterway',
        minzoom: 8,
        paint: { 'line-color': '#152b5a', 'line-width': grow(8, 0.6, 13, 3) },
      },
      // dim asphalt first, then the lamps along it: dots, the way a town looks from a plane at night
      road('streets', 11.5, ['minor', 'service', 'tertiary'], '#b8742f', grow(11.5, 0.5, 14, 2.6), grow(11.5, 0, 12.4, 0.34)),
      road('roads', 8.5, ['secondary', 'primary', 'tertiary'], '#d08a3c', grow(8.5, 0.5, 14, 4.4), grow(8.5, 0.22, 12, 0.5)),
      {
        ...road('glow', 8, ['motorway', 'trunk', 'primary'], lamp, 1, 1),
        paint: { 'line-color': lamp, 'line-width': grow(8, 4, 14, 30), 'line-opacity': 0.2, 'line-blur': grow(8, 4, 14, 26) },
      },
      road('highways', 6.5, ['motorway', 'trunk'], '#ffd9a0', grow(6.5, 0.4, 14, 3), grow(7, 0, 8.6, 0.7, 13, 0.4)),
      lamps('street-lamps', 11.4, ['minor', 'service', 'tertiary'], '#ffc27a', grow(11.4, 0.9, 14, 2.1), [0, 6], grow(11.4, 0, 12.3, 0.95)),
      lamps('road-lamps', 10.5, ['secondary', 'primary'], '#ffcf8e', grow(10.5, 1, 14, 2.8), [0, 5], grow(10.5, 0, 11.6, 0.95)),
      lamps('highway-lamps', 10, ['motorway', 'trunk'], '#fff0d0', grow(10, 1.2, 14, 3.4), [0, 4.5], grow(10, 0, 11, 1)),
      {
        id: 'houses',
        type: 'fill-extrusion',
        source: 'near',
        'source-layer': 'building',
        minzoom: 13,
        paint: {
          'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 4, '#26345a', 20, '#4d5578', 60, '#c79a5c'],
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 13.8, ['*', 1.8, ['coalesce', ['get', 'render_height'], 6]]],
          'fill-extrusion-opacity': 0.9,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      {
        id: 'states',
        type: 'line',
        source: 'near',
        'source-layer': 'boundary',
        minzoom: 7.6,
        filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1], ['within', india]],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#b4c8ff', 'line-width': grow(8, 1.4, 14, 3), 'line-opacity': grow(7.6, 0, 8.2, 0.8) },
      },
      // the later one in this list wins the room: the town first, then its parts, then what stands in them
      spot('parks', 14, 'poi', kind(['park', 'garden', 'stadium', 'museum', 'monument', 'attraction', 'zoo'], 2), '#8fb39a'),
      spot('schools', 14, 'poi', kind(['college', 'town_hall'], 2), '#b3b0c9'),
      spot('hospitals', 14, 'poi', kind(['hospital'], 1), '#e0b9b0'),
      along('lanes', 14.6, 'transportation_name', ['minor', 'service'], '#a89270', 11),
      along('road-names', 12, 'transportation_name', ['tertiary', 'secondary'], '#bfa67c', 11.5),
      along('highway-names', 10.8, 'transportation_name', ['primary', 'trunk', 'motorway'], '#dcc196', 12),
      along('river-names', 9.6, 'waterway', ['river'], '#7f9fd6', 12, 420),
      spot('lakes', 12, 'water_name', ['match', ['get', 'class'], ['lake'], true, false], '#7f9fd6', 11.5),
      spot('stations', 12, 'poi', kind(['railway'], 1), '#c3cbe6'),
      spot('airports', 10, 'aerodrome_label', ['has', 'name'], '#c3cbe6'),
      name('quarters-names', 13, ['neighbourhood', 'hamlet', 'quarter'], 12.5, '#a9a797'),
      name('villages', 10.6, ['village', 'suburb'], grow(10.6, 11.5, 14, 15), '#c4c0ac'),
      name('cities', 8.9, ['city'], grow(9, 17, 13, 22), '#f1ead9'),
      name('towns', 8.9, ['town'], grow(8, 12, 13, 17), '#d9d3be'),
    ],
  };
}

export class NightMap {
  static async make(box, { land, buses, grid, night, earth, fed, routes, mobile }) {
    const map = new Libre({
      container: box,
      style: style(land.india),
      center: [81.5, 22],
      zoom: 4,
      minZoom: 2.3,
      maxZoom: 14.5,
      maxPitch: 60,
      maxBounds: [
        [30, -30],
        [135, 60],
      ],
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      keyboard: false,
      doubleClickZoom: true,
      renderWorldCopies: false,
      attributionControl: false,
      fadeDuration: 150,
      pixelRatio: Math.min(devicePixelRatio, mobile ? 1.75 : 2),
      canvasContextAttributes: { antialias: false, powerPreference: 'high-performance' },
    });
    map.touchZoomRotate.disableRotation();
    // the lights live on the graphics chip: if the browser takes it away and gives it back, start again instead of showing an empty map
    map.on('webglcontextrestored', () => {
      history.replaceState(null, '', '#start');
      location.reload();
    });
    map.on('error', (e) => console.warn('map:', e.error?.message ?? e)); // no streets without the net; everything of ours still works
    await new Promise((go) => map.once('style.load', go));
    return new NightMap(map, { box, land, buses, grid, night, earth, fed, routes, mobile });
  }
  constructor(libre, { box, land, buses, grid, night, earth, fed, routes, mobile }) {
    Object.assign(this, {
      land,
      mobile,
      raised: 0,
      sky: new Sky(this),
      libre,
      box,
      buses,
      n: buses.length,
      panes: [],
      dirty: true,
      time: 0,
      room: { top: 0, right: 0, bottom: 0, left: 0 },
    });
    this.sides = [0, 1].map(() => ({
      goal: new Float32Array(this.n).fill(1),
      shown: new Float32Array(this.n).fill(1),
      late: new Float32Array(this.n),
      from: new Float32Array(this.n),
      moved: true,
      full: null,
      fuller: false,
    }));
    this.read(grid, routes);
    const layer = (id, before, draw, start, make) =>
      libre.addLayer(
        {
          id,
          type: 'custom',
          renderingMode: '2d',
          onAdd: (_, gl) => start?.(gl),
          prerender: make,
          render: (gl, a) => this.paint(gl, a.defaultProjectionData.mainMatrix, draw),
        },
        before,
      );
    layer('photo', 'water', this.photo, (gl) => this.begin(gl, night, fed, earth));
    layer('edge', 'villages', this.edge);
    layer('dark', 'edge', this.dark);
    layer('sky', 'villages', (gl, eye, side, W, H) => this.sky.paint(gl, eye, side, W, H), (gl) => this.sky.begin(gl), (gl) => this.sky.make(gl));
    layer('power', 'villages', this.power);
    libre.on('move', () => {
      this.changed = true;
    });
  }

  // ---- once
  program(v, f) {
    const { gl } = this,
      p = gl.createProgram();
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
  }
  begin(gl, night, fed, earth) {
    this.gl = gl;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.photo_ = this.program(SHEET_V, PHOTO_F);
    this.dark_ = this.program(SHEET_V, DARK_F);
    this.line_ = this.program(LINE_V, LINE_F);
    this.edge_ = this.program(EDGE_V, EDGE_F);
    this.earth_ = this.program(EARTH_V, EARTH_F);
    this.empty = gl.createVertexArray();
    this.surface = this.sheet(COLS, ROWS);
    this.heights = this.plain(0); // flat until the heights are here
    this.relief = this.plain(217);
    [this.earth, this.soil] = [earth, earth].map((x, i) => (i ? this.part(x) : this.coloured(x)));
    this.borders = [this.land.india, Object.values(this.land.states).flat()].map((rings) => this.ring(rings));
    this.night = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, night);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.fade = 0;
    const [w, h, ...runs] = new Uint16Array(fed),
      ids = new Uint16Array(w * h);
    for (let i = 0, at = 0; i < runs.length; i += 2) ids.fill(runs[i], at, (at += runs[i + 1]));
    this.fed = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fed);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, w, h, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, ids);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const s of this.sides) s.servedT = this.table(this.n);
  }
  /** A surface of cols x rows squares, from the far edge to the near one, so that near hills cover far ones. */
  sheet(cols, rows) {
    const { gl } = this,
      list = new Uint16Array(cols * rows * 6),
      shape = gl.createVertexArray();
    let k = 0;
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const a = y * (cols + 1) + x,
          b = a + cols + 1;
        list.set([a, b, a + 1, a + 1, b, b + 1], k);
        k += 6;
      }
    gl.bindVertexArray(shape);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, list, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { shape, count: list.length };
  }
  /** One grey picture for the shaders; a number stands for a picture that is the same everywhere. */
  plain(picture) {
    const { gl } = this,
      t = this.texture();
    if (typeof picture === 'number') gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([picture]));
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  coloured(picture) {
    const { gl } = this,
      t = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  /** India's frame cut out of the picture of the Earth, until the sharp one is here. */
  part(earth) {
    const c = document.createElement('canvas').getContext('2d'),
      [x, y] = [earth.width / (EARTH[2] - EARTH[0]), earth.height / (EARTH[3] - EARTH[1])];
    [c.canvas.width, c.canvas.height] = [416, 448];
    c.drawImage(earth, (FROM[0] - EARTH[0]) * x, (FROM[1] - EARTH[1]) * y, SIZE[0] * x, SIZE[1] * y, 0, 0, 416, 448);
    return this.coloured(c.canvas);
  }
  /** Outlines as pieces of line that lie on the land. */
  ring(rings) {
    const { gl } = this,
      p = this.edge_,
      list = [];
    for (const r of rings) {
      const q = r.map((x) => merc(...x));
      q.forEach((a, i) => list.push(...a, ...q[(i + 1) % q.length]));
    }
    const shape = gl.createVertexArray();
    gl.bindVertexArray(shape);
    [['corner', new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), 2, 0], ['ends', new Float32Array(list), 4, 1]].forEach(([name, data, size, each]) => {
      const at = p.at(name);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(at, each);
    });
    gl.bindVertexArray(null);
    return { shape, count: list.length / 4 };
  }
  /** The mountains and the cloud come after the first picture; then the land rises. */
  rise({ heights, relief, soil }) {
    const { gl } = this,
      c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    [c.canvas.width, c.canvas.height] = [heights.width, heights.height];
    c.drawImage(heights, 0, 0);
    this.metres = c.getImageData(0, 0, heights.width, heights.height);
    [this.heights, this.relief] = [heights, relief].map((x) => this.plain(x));
    gl.deleteTexture(this.soil);
    this.soil = this.coloured(soil);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.rising = true;
  }
  /** The same relief with twice the points each way, for coming closer. */
  finer(relief) {
    const old = this.relief;
    this.relief = this.plain(relief);
    this.gl.deleteTexture(old);
    this.gl.bindTexture(this.gl.TEXTURE_2D, null);
  }
  /** How far a place of the map is lifted, the same number as in the shaders. */
  lift(u, v) {
    if (!this.metres || !this.up) return 0;
    const { width: W, height: H, data } = this.metres,
      x = Math.min(W - 1.001, Math.max(0, (u / SIZE[0]) * W - 0.5)),
      y = Math.min(H - 1.001, Math.max(0, (v / SIZE[1]) * H - 0.5)),
      [i, j] = [Math.floor(x), Math.floor(y)],
      at = (a, b) => data[(b * W + a) * 4],
      row = (b) => at(i, b) * (1 - x + i) + at(i + 1, b) * (x - i);
    return ((row(j) * (1 - y + j) + row(j + 1) * (y - j)) / 255) ** 1.7 * this.up * [u / SIZE[0], v / SIZE[1]].reduce((k, x) => k * soft(x / 0.08) * soft((1 - x) / 0.08), 1);
  }
  texture() {
    const { gl } = this,
      t = gl.createTexture();
    if (!t) return null;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  }
  /** Send the big picture to the GPU a strip at a time so the opening can keep moving. */
  async sharpen(picture, phone) {
    const { gl } = this,
      { width, height } = picture,
      levels = 1 + Math.floor(Math.log2(Math.max(width, height))),
      t = this.texture();
    if (!t) return;
    try {
      while (gl.getError()); // an older error says nothing about this picture
      gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGB8, width, height);
      for (let y = 0; y < height; y += 256) {
        await new Promise(requestAnimationFrame);
        if (phone.matches) return;
        const rows = Math.min(256, height - y),
          part = await createImageBitmap(picture, 0, y, width, rows, { colorSpaceConversion: 'none' });
        try {
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, gl.RGB, gl.UNSIGNED_BYTE, part);
        } finally {
          part.close();
        }
      }
      gl.generateMipmap(gl.TEXTURE_2D);
      await new Promise(requestAnimationFrame);
      if (phone.matches || gl.getError() !== gl.NO_ERROR) return;
      this.preview = this.night;
      this.night = t;
      this.fade = 1;
    } finally {
      if (this.night !== t) gl.deleteTexture(t);
    }
  }
  /** A list of numbers for the shaders, in rows of 64. */
  table(n) {
    const { gl } = this,
      high = Math.ceil(n / WIDE),
      data = new Float32Array(WIDE * high),
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, WIDE, high, 0, gl.RED, gl.FLOAT, data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    return {
      t,
      n,
      put: (list) => {
        data.set(list);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDE, high, gl.RED, gl.FLOAT, data);
      },
    };
  }
  /** The real way of every line of the grid, by the pair of places it joins. */
  read(grid, file) {
    const q = new Uint8Array(file);
    this.ways = new Map();
    let at = 0;
    const word = () => q[at++] | (q[at++] << 8);
    const next = (last) => {
      const step = q[at++];
      return step ? last + step - 128 : word();
    };
    for (const [a, b, kv] of grid.lines) {
      const head = word(),
        n = head & 32767,
        list = [];
      let x = 0,
        y = 0;
      for (let i = 0; i < n; i++) {
        x = next(x);
        y = next(y);
        list.push([66 + x / 2000, 5 + y / 2000]);
      }
      const key = a < b ? a * 8192 + b : b * 8192 + a,
        w = { from: a, kv, known: !(head & 32768), list };
      this.ways.has(key) ? this.ways.get(key).push(w) : this.ways.set(key, [w]);
    }
  }
  /** The points of one line of the day, from its first place to its second. */
  way(l) {
    const [a, b] = [this.pairs[2 * l], this.pairs[2 * l + 1]],
      w = this.routes[l];
    if (!w) return [a, b].map((i) => [this.buses[i][2], this.buses[i][3]]);
    return w.from === a ? w.list : [...w.list].reverse();
  }

  /** The lines of a day: pairs of places, and the numbers of those between the regions. */
  lines(pairs, ties) {
    const m = pairs.length / 2,
      between = new Set(ties),
      used = new Map();
    this.pairs = pairs;
    this.routes = Array.from({ length: m }, (_, l) => {
      const a = pairs[2 * l],
        b = pairs[2 * l + 1],
        key = a < b ? a * 8192 + b : b * 8192 + a,
        all = this.ways.get(key);
      if (!all) return null;
      const k = used.get(key) ?? 0;
      used.set(key, k + 1);
      return all[Math.min(k, all.length - 1)];
    });
    const order = Array.from({ length: m }, (_, l) => l).sort((x, y) => this.low(x, between) - this.low(y, between)),
      ends = [],
      before = [],
      how = [];
    this.high = 0;
    for (const l of order) {
      const low = this.low(l, between),
        list = this.way(l).map((p) => merc(...p));
      let far = 0;
      for (let i = 1; i < list.length; i++) {
        ends.push(...list[i - 1], ...list[i]);
        before.push(far);
        how.push(pairs[2 * l], pairs[2 * l + 1], l, (between.has(l) ? 1 : 0) | (low ? 2 : 0));
        far += Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1]);
      }
      if (!low) this.high = before.length;
    }
    this.m = m;
    this.fresh = { ends: new Float32Array(ends), before: new Float32Array(before), how: new Uint16Array(how) };
    for (const s of this.sides) {
      s.full = new Float32Array(m);
      s.fuller = true;
    }
  }
  low(l, between) {
    const w = this.routes[l];
    return !between.has(l) && (!w || w.kv < 400) ? 1 : 0;
  }
  load() {
    const { gl } = this,
      p = this.line_,
      { ends, before, how } = this.fresh;
    this.fresh = null;
    this.count = before.length;
    const fill = (data) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return b;
    };
    if (this.old) {
      this.old.buffers.forEach((b) => gl.deleteBuffer(b));
      gl.deleteVertexArray(this.old.shape);
      for (const s of this.sides) gl.deleteTexture(s.fullT.t);
    }
    const shape = gl.createVertexArray(),
      buffers = [];
    gl.bindVertexArray(shape);
    const point = (name, data, size, each) => {
      buffers.push(fill(data));
      const at = p.at(name);
      gl.enableVertexAttribArray(at);
      if (data instanceof Uint16Array) gl.vertexAttribIPointer(at, size, gl.UNSIGNED_SHORT, 0, 0);
      else gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(at, each);
    };
    point('corner', new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), 2, 0);
    point('ends', ends, 4, 1);
    point('before', before, 1, 1);
    point('how', how, 4, 1);
    gl.bindVertexArray(null);
    this.old = { shape, buffers };
    for (const s of this.sides) {
      s.fullT = this.table(this.m);
      s.fuller = true;
    }
  }

  // ---- what the engine says
  /** One side. The lights follow within a moment, or at once. */
  show(side, served, full, atOnce = false) {
    const s = this.sides[side];
    s.goal.set(served);
    if (atOnce) {
      s.shown.set(served);
      s.late.fill(0);
      s.moved = true;
    }
    if (full && s.full) {
      s.full.set(full);
      s.fuller = true;
    }
  }
  /** The next change on a side runs over the land from one point, like the blackout did: a place waits until the wave is there, flares up once and is dark. */
  wave(side, lon, lat, wait, seconds) {
    const s = this.sides[side],
      most = 16;
    for (let i = 0; i < this.n; i++) {
      const b = this.buses[i],
        far = Math.hypot((b[2] - lon) * KX, b[3] - lat);
      s.late[i] = wait + 1e-3 + (seconds * Math.min(far, most)) / most + 0.12 * ((i * 0.618) % 1);
      s.from[i] = s.shown[i];
    }
  }
  /** What has just lost its power goes dark one place after the other, away from where it began. */
  ripple(side, [lon, lat], seconds) {
    const s = this.sides[side],
      off = [];
    let most = 1;
    for (let i = 0; i < this.n; i++) {
      if (s.shown[i] - s.goal[i] < 0.25 || s.late[i]) continue;
      const b = this.buses[i],
        far = Math.hypot((b[2] - lon) * KX, b[3] - lat);
      off.push([i, far]);
      most = Math.max(most, far);
    }
    for (const [i, far] of off) {
      s.late[i] = 0.02 + (seconds * far) / most;
      s.from[i] = s.shown[i];
    }
  }
  follow(dt) {
    const quick = 1 - Math.exp(-dt / 0.14);
    for (const s of this.sides) {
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
          s.moved = true;
        }
      }
    }
  }

  // ---- the camera
  /** Our own measure of distance: `far` is about twice the height of the picture in degrees of latitude. */
  zoom(far) {
    const { clientWidth: w, clientHeight: h } = this.box,
      { top, right, bottom, left } = this.room,
      W = w - left - right,
      H = h - top - bottom,
      wide = W / H;
    return Math.log2((H * 1.438) / far / (wide < 1 ? Math.min(1.9, 0.62 + 0.38 / wide) : 1));
  }
  /** The part of the page that cards and panels leave free. */
  leave(room) {
    this.room = { top: 0, right: 0, bottom: 0, left: 0, ...room };
  }
  look({ x, y, far, tilt = 0, zoom }, seconds = 0) {
    const to = {
      center: [x, y],
      zoom: zoom ?? this.zoom(far),
      pitch: tilt * 50,
      bearing: 0,
      padding: this.room,
    };
    if (seconds) this.libre.easeTo({ ...to, duration: seconds * 1000, essential: true, easing: (t) => t * t * (3 - 2 * t) });
    else this.libre.jumpTo(to);
  }
  get flying() {
    return this.libre.isMoving();
  }
  /** Longitude and latitude to a point on the page. */
  place(lon, lat) {
    const p = this.libre.project([lon, lat]),
      [u, v] = merc(lon, lat),
      h = this.lift(u, v),
      m = this.seen;
    let here = true;
    if (m && (h || this.ball.bend)) {
      const s = this.stand(u, v, h),
        [x, y, w] = [0, 1, 3].map((k) => m[k] * s.p[0] + m[4 + k] * s.p[1] + m[8 + k] * s.p[2] + m[12 + k]);
      p.x = (x / w / 2 + 0.5) * this.box.clientWidth;
      p.y = (0.5 - y / w / 2) * this.box.clientHeight;
      here = s.here;
    }
    return [p.x, p.y, here && p.x > -400 && p.x < innerWidth + 400 && p.y > -400 && p.y < innerHeight + 400];
  }
  /** The point of the page back to longitude and latitude. */
  under(x, y) {
    const round = this.ball?.bend > 0.5,
      back = (a, b) => {
        const p = (round && this.ground(a, b)) || this.libre.unproject([a, b]);
        return Array.isArray(p) ? p : [p.lng, p.lat];
      };
    let p = back(x, y);
    // on a mountain: look for the place whose lifted point is under the finger
    for (let i = 0, u = x, v = y; i < 5 && (this.up || this.ball?.bend); i++) {
      const [a, b] = this.place(...p);
      if (Math.hypot(a - x, b - y) < 1) break;
      p = back((u += x - a), (v += y - b));
    }
    return p;
  }
  /** Where the line from the eye through a point of the page meets the planet; beside it, the nearest point of its rim. */
  ground(x, y) {
    const { mid, tip, R, cam, rays } = this.ball,
      [a, b] = [(x / this.box.clientWidth) * 2 - 1, 1 - (y / this.box.clientHeight) * 2],
      d = [0, 1, 2].map((k) => rays[0][k] + rays[1][k] * a + rays[2][k] * b),
      long = Math.hypot(...d),
      q = [cam[0] - mid[0], cam[1] - mid[1], cam[2] + R],
      t = q.reduce((s, v, k) => s + (v * d[k]) / long, 0),
      hit = t * t - q.reduce((s, v) => s + v * v, 0) + R * R,
      go = -t - Math.sqrt(Math.max(0, hit)),
      p = q.map((v, k) => v + (d[k] / long) * go),
      r = Math.hypot(...p),
      n = p.map((v) => v / r),
      s = tip[1] * -n[1] + tip[0] * n[2],
      l = Math.atan2(n[0], tip[1] * n[2] + tip[0] * n[1]);
    return [(mid[0] + FROM[0] + l / 2 / Math.PI) * 360 - 180, (Math.asin(Math.max(-0.99, Math.min(0.99, s))) * 180) / Math.PI];
  }
  /** May the visitor move the map now? */
  let(free) {
    if (free === this.free) return;
    this.free = free;
    for (const k of ['dragPan', 'scrollZoom', 'touchZoomRotate', 'doubleClickZoom'])
      this.libre[k][free ? 'enable' : 'disable']();
    if (free) this.libre.touchZoomRotate.disableRotation();
  }

  // ---- every picture
  draw(seconds, dt) {
    this.follow(dt);
    if (this.fade) {
      this.fade = Math.max(0, this.fade - dt * 2);
      if (!this.fade) {
        this.gl.deleteTexture(this.preview);
        this.preview = null;
      }
    }
    this.time = seconds;
    // a weak graphics chip: after a second of slow pictures the map gets coarser, twice at most
    this.slow = dt > 0.034 ? (this.slow ?? 0) + 1 : Math.max(0, (this.slow ?? 0) - 2);
    if (this.slow > 28 && (this.coarser ?? 0) < 2) {
      this.slow = 0;
      this.coarser = (this.coarser ?? 0) + 1;
      this.libre.setPixelRatio(Math.max(0.75, this.libre.getPixelRatio() * 0.7));
    }
    if (this.rising && this.raised < 1) this.raised = Math.min(1, this.raised + dt / 1.6);
    const z = this.libre.getZoom(),
      r = this.raised;
    this.up = TALL * r * r * (3 - 2 * r) * (z < 4.7 ? 1 : z < 6.6 ? 1 - ((z - 4.7) / 1.9) * 0.68 : Math.max(0, 0.32 * ((8.8 - z) / 2.2))); // the nearer, the closer to the truth, and flat under the streets
    this.sky.step(dt, seconds, merc);
    this.libre.redraw();
  }
  /** One of our layers, once for every side, cut at the line between them. */
  paint(gl, matrix, draw) {
    const eye = shift(matrix, FROM),
      W = gl.drawingBufferWidth,
      H = gl.drawingBufferHeight;
    this.seen = eye;
    this.globe(eye);
    if (this.fresh) this.load();
    for (const s of this.sides) {
      if (s.moved) s.servedT.put(s.shown);
      if (s.fuller && s.fullT) s.fullT.put(s.full);
      s.moved = s.fuller = false;
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.SCISSOR_TEST);
    for (const p of this.panes) {
      const a = Math.round(p.x * W),
        b = Math.round((p.x + p.w) * W);
      if (b - a < 1) continue;
      gl.scissor(a, 0, b - a, H);
      draw.call(this, gl, this.eye, this.sides[p.side], W, H);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
  }
  merc(lon, lat) {
    return merc(lon, lat);
  }
  /** Where the planet is in this picture: from far away the map is a ball, close to the ground it is flat. */
  globe(eye) {
    this.eye = new Float32Array(eye);
    const c = this.libre.getCenter(),
      a = (c.lat * Math.PI) / 180,
      z = this.libre.getZoom(),
      back = inverse(eye),
      [, , , w] = back,
      deep = -w[3] / w[2], // the depth at which a point of the screen is a direction
      cam = [0, 1, 2].map((k) => back[k][2] / w[2]);
    let rays = [
      [0, 0, deep, 1],
      [1, 0, 0, 0],
      [0, 1, 0, 0],
    ].map((v) => [0, 1, 2].map((k) => back[k].reduce((s, x, i) => s + x * v[i], 0)));
    this.ball = { mid: merc(c.lng, c.lat), tip: [Math.sin(a), Math.cos(a)], R: 1 / (2 * Math.PI * Math.cos(a)), bend: 1 - soft((z - 6.6) / 1.2), cam, rays };
  }
  tell(gl, u) {
    const { mid, tip, R, bend, cam, rays } = this.ball;
    gl.uniform2f(u.mid, ...mid);
    gl.uniform2f(u.tip, ...tip);
    gl.uniform1f(u.R, R);
    gl.uniform1f(u.bend, bend);
    if (u.cam) gl.uniform3f(u.cam, ...cam);
    if (u.rayA) ['rayA', 'rayB', 'rayC'].forEach((k, i) => gl.uniform3f(u[k], ...rays[i]));
  }
  /** A place of the map in space, the same as in the shaders, and whether it is on our side of the planet. */
  stand(u, v, h) {
    const { mid, tip, R, bend, cam } = this.ball,
      l = (u - mid[0]) * 2 * Math.PI,
      y = (0.5 - v - FROM[1]) * 2 * Math.PI,
      s = Math.tanh(y),
      c = 1 / Math.cosh(y),
      n = [c * Math.sin(l), tip[0] * c * Math.cos(l) - tip[1] * s, tip[0] * s + tip[1] * c * Math.cos(l)],
      p = [mid[0] + n[0] * (R + h), mid[1] + n[1] * (R + h), n[2] * (R + h) - R],
      flat = [u, v, h];
    return { p: p.map((x, k) => flat[k] + (x - flat[k]) * bend), here: bend < 1 || n.reduce((t, x, k) => t + x * (cam[k] - p[k]), 0) > 0.004 };
  }
  use(gl, { p, u }, eye, side, textures) {
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.eye, false, eye);
    this.tell(gl, u);
    gl.uniform1f(u.lift, this.up ?? 0);
    [['heights', this.heights], ...textures].forEach(([name, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(u[name], i);
    });
    return u;
  }
  photo(gl, eye, side, W, H) {
    if (this.ball.bend > 0) {
      const { p, u } = this.earth_;
      gl.useProgram(p);
      this.tell(gl, u);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.earth);
      gl.uniform1i(u.earth, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const z = this.libre.getZoom(),
      u = this.use(gl, this.photo_, eye, side, [
        ['night', this.night],
        ['served', side.servedT.t],
        ['fed', this.fed],
        ['other', this.sides[0].servedT.t],
        ['preview', this.preview ?? this.night],
        ['soil', this.soil],
        ['relief', this.relief],
      ]);
    gl.uniform1f(u.fade, this.fade);
    gl.uniform1f(u.raised, this.raised);
    gl.uniform1f(u.versus, this.compare && side === this.sides[1] ? 1 : 0);
    gl.uniform1f(u.close, Math.min(1, Math.max(0, (z - 5.4) / 2)));
    gl.uniform1f(u.town, Math.min(1, Math.max(0, (z - 5.9) / 1.5))); // the lamps of a large city do not become one white spot
    gl.uniform1f(u.near, Math.min(1, Math.max(0.8, 1 - (z - 11) * 0.1))); // the small streets are in the tiles from 12 on: until then the photo has to light the ground
    gl.uniform1f(u.deep, Math.min(1, Math.max(0, (z - 8.2) / 2.4))); // a street has its own lamps: the glow of the whole city becomes a soft light on the ground
    gl.uniform1f(u.spark, Math.min(1, Math.max(0, (z - 6.3) / 0.9)) * Math.min(1, Math.max(0, (10.7 - z) / 1.5))); // until the streets bring their own lamps
    gl.uniform1f(u.level, z + LAMPS);
    gl.uniform1f(u.planned, side.planned ? 1 : 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.surface.shape);
    gl.drawElements(gl.TRIANGLES, this.surface.count, gl.UNSIGNED_SHORT, 0);
  }
  edge(gl, eye, side, W, H) {
    const z = this.libre.getZoom(),
      u = this.use(gl, this.edge_, eye, side, []),
      ratio = this.libre.getPixelRatio() / 2,
      near = Math.min(1, Math.max(0, (8.3 - z) / 0.6)); // the outline is coarse: beside streets the finer one of the street map takes over
    if (!near) return;
    gl.uniform2f(u.screen, W / 2, H / 2);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    [
      [1, [0.80, 0.88, 1, 0.58 * near], 1.15], // the states
      [0, [0.86, 0.92, 1, 0.80 * near], 1.6], // the country
    ].forEach(([k, color, wide]) => {
      gl.uniform4f(u.color, ...color);
      gl.uniform1f(u.px, ratio * wide * Math.min(1.8, 0.8 + (z - 3) / 6));
      gl.bindVertexArray(this.borders[k].shape);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.borders[k].count);
    });
  }
  dark(gl, eye, side) {
    const z = this.libre.getZoom();
    if (z < 6.6) return;
    const u = this.use(gl, this.dark_, eye, side, [
      ['served', side.servedT.t],
      ['fed', this.fed],
      ['other', this.sides[0].servedT.t],
    ]);
    gl.uniform1f(u.versus, this.compare && side === this.sides[1] ? 1 : 0);
    gl.uniform1f(u.near, Math.min(1, (z - 6.6) / 1.4));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.surface.shape);
    gl.drawElements(gl.TRIANGLES, this.surface.count, gl.UNSIGNED_SHORT, 0);
  }
  power(gl, eye, side, W, H) {
    if (!side.fullT || !this.old) return;
    const z = this.libre.getZoom(),
      u = this.use(gl, this.line_, eye, side, [
        ['served', side.servedT.t],
        ['full', side.fullT.t],
      ]);
    gl.uniform2f(u.screen, W / 2, H / 2);
    gl.uniform1f(u.px, this.libre.getPixelRatio() / 2);
    gl.uniform1f(u.wide, Math.min(2.4, Math.max(0.5, 0.5 + (z - 4.4) * 0.3)));
    gl.uniform1f(u.small, this.busy ? 1 : 0);
    gl.uniform4f(u.storm, ...this.sky.danger);
    gl.uniform1f(u.time, this.time);
    gl.uniform1f(u.beat, 120 / (512 * 2 ** z)); // one bead every 120 px
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.old.shape);
    const many = z > 5.6 ? this.count : this.high;
    gl.uniform1f(u.beam, 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many);
    gl.uniform1f(u.beam, 1); // the lines over their limit, on top
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many);
    gl.uniform1f(u.beam, 2);
    gl.blendEquation(gl.MAX);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many);
    gl.blendEquation(gl.FUNC_ADD);
  }
}
