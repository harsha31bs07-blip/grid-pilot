// "Break something": the grid runs on and on, a visitor breaks it, and the AI answers on the right side of the line.
import { Track, hourly } from './track.js';
import { accident, damage, differs, evening, km, REPAIR, SCENES, sceneEvents } from './free-core.js';
import { icon } from './icons.js';
import { write } from './link.js';
import { $, calm, card, el, phone, row, side, desk } from './page.js';
import { feel } from './sound.js';
import { REAL } from './storm.js';
import { count, words } from './story.js';
import { named } from './way.js';

// seconds for ten minutes of the grid
const PACE = 0.5,
  SLOW = 0.95, // right after something broke
  QUICK = 0.3,
  FAST = 0.07; // a cyclone on its way, and the hours until everything is lit again
const AGAIN = 'The same accident again';
const lengthOf = (way) => way.slice(1).reduce((sum, p, i) => sum + km(way[i], p), 0);

async function copy(button, text) {
  const url = location.origin + location.pathname + '#again=' + text;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const input = el('input');
    input.readOnly = true;
    input.value = url;
    input.setAttribute('aria-label', 'Copy link');
    button.replaceWith(input);
    input.focus();
    input.select();
    input.onblur = () => input.replaceWith(button);
    return;
  }
  button.textContent = 'Copied';
  clearTimeout(button.timer);
  button.timer = setTimeout(() => (button.textContent = 'Copy link'), 2000);
}
export const TOOLS = [
  ['lines', 'Accident', 'Drag to draw a circle. About six in ten power lines in it break. Two fingers move the map.'],
  ['station', 'Power plant', 'Tap a power plant. It stops at once.'],
  ['heat', 'Heat', 'Drag to draw a circle. Everyone in it turns up the fans and uses a fifth more power.'],
  ['storm', 'Cyclone', 'Draw its path across India. It is as strong as Fani was when it reached the coast in 2019.'],
];

export class Free {
  /** near(lon, lat): the big town close to a point. frame(run): something new to show. */
  constructor({ grid, map, files, near, results, storms, scenes, changed }) {
    Object.assign(this, { grid, map, files, near, results, storms, scenes, changed, kind: 'free', game: 0 });
    this.stations = grid.gens
      .map((g, k) => ({ k, kind: g[1], ...this.plant(k) }))
      .filter((s) => s.mw >= 250)
      .sort((a, b) => b.mw - a.mw);
    this.hire();
  }
  /** The second engine. After an error a new one takes its place. */
  hire() {
    this.worker?.terminate();
    this.dead = false;
    this.worker = new Worker(new URL('./free-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => this.frame(data);
    this.worker.onerror = this.worker.onmessageerror = (e) => this.fail(e.message);
    this.worker.postMessage({ files: this.files, guard: new URL('./guard.wasm', location.href).href });
  }
  fail(why) {
    console.warn('free play:', why);
    if (this.dead) return;
    this.dead = true;
    this.playing = false;
    if (document.body.dataset.kind !== 'free') return; // the next start gets a new engine
    this.pick(null);
    this.fresh = null;
    document.body.classList.remove('empty', 'told', 'scene');
    card('The simulation stopped', 'Something went wrong in this browser. Start again with a whole grid.', row(['Start again', () => this.reset(), 'yes']));
    this.changed();
  }
  /** Everything whole again. */
  start(replay) {
    if (this.dead) this.hire();
    this.game++;
    Object.assign(this, {
      seed: replay?.seed ?? 1 + Math.floor(Math.random() * 1e6),
      playing: true,
      wait: 0,
      busy: false,
      stopped: false,
      steps: 0,
      hist: [[], []],
      readings: [],
      eye: null,
      way: null,
      windy: false, // a cyclone since the last verdict
      drawn: false, // a cyclone drawn by itself, without other damage added
      log: [],
      scene: null,
      counted: null, // the situation, as long as nobody added something to it
      plan: replay?.events.slice() ?? [],
      again: !!replay,
      events: [],
      pending: [],
      origin: null, // where the last thing broke
      slow: 0,
      repaired: 0, // the step at which everything is repaired
      quiet: 0,
      flashes: [],
      best: null, // the moments with the largest difference, for and against the AI
      worst: null,
      still: null, // one of them, while the end card is there
      view: null,
      fresh: null,
      shownAt: 0,
      marks: [],
      shocks: [],
      broken: new Set(),
      since: null,
      told: true,
      drag: null,
      count: 0,
      orders: 0,
    });
    this.worker.postMessage({ seed: this.seed, game: this.game });
    this.pick(null);
    if (!replay) return this.menu();
    const trouble = this.plan.filter((p) => p.kind !== 'give'),
      original = write(this.seed, trouble);
    this.scene = this.counted = SCENES.find(
      (s) => write(this.seed, sceneEvents(s, this.grid, this.seed, trouble[0].step)) === original,
    );
    card(AGAIN);
    this.due();
  }
  /** What to begin with. */
  menu() {
    document.body.classList.add('empty');
    const list = el('div', undefined, 'scenes');
    for (const s of SCENES) {
      const b = el('button');
      b.type = 'button';
      b.innerHTML = icon(s.icon);
      b.append(el('b', s.title), el('span', s.text));
      b.onclick = () => this.play(s);
      list.append(b);
    }
    card('What goes wrong today?', '', list, el('p', phone.matches ? 'Or choose a tool and break it yourself.' : 'Or take a tool above the map and break it yourself.', 'dim'));
  }
  /** Straight into the first situation, without the menu. */
  begin() {
    this.play(SCENES[0]);
  }
  /** Somebody tapped the start page there. */
  tapped(at) {
    this.play(evening(this.near(...at), at));
  }
  play(scene) {
    if (this.log.length) this.reset();
    document.body.classList.add('scene');
    this.whole();
    this.scene = this.counted = scene;
    this.plan = sceneEvents(scene, this.grid, this.seed, this.steps + Number(this.busy));
    this.due();
  }
  /** Only one tick can be in flight. Let its result arrive before starting the next story. */
  input(event) {
    if (this.dead) return; // only "Start again" helps now
    if (event.kind === 'give') this.plan = this.plan.filter((p) => p.kind !== 'give'); // from now on the visitor's hand counts, not the one in the link
    else {
      this.counted = null;
      if (this.again) {
        this.again = false;
        this.plan = [];
        this.scene = null;
      }
    }
    if (this.busy) this.pending.push(event);
    else this.apply(event);
  }
  /** late: called by an answer of the engine. What was planned then must not end a pause; what the visitor does may. */
  due(late) {
    if (this.busy) return;
    while (this.pending.length) this.apply(this.pending.shift());
    const on = this.playing;
    while (this.plan[0]?.step <= this.steps) {
      const p = this.plan.shift();
      if (p.kind !== 'station' || this.scene?.key !== 'stations') this.apply(p, this.scene);
      else {
        const group = [p];
        while (this.plan[0]?.kind === 'station' && this.plan[0].step === p.step) group.push(this.plan.shift());
        this.plants(group);
      }
      if (late) this.playing = on;
    }
  }
  leave() {
    this.game++;
    this.tool = null;
    this.drag = null;
  }
  send(what) {
    this.worker.postMessage({ ...what, game: this.game });
  }
  /** Takes a tool, or puts it away. */
  pick(tool) {
    this.tool = tool;
    for (const b of $('#tools').children) b.setAttribute('aria-pressed', b.dataset.tool === tool);
    document.body.classList.toggle('armed', !!tool);
  }
  /** A tool needs something to work on: a cyclone the whole country, a power plant at least three of them in the picture. */
  fit(tool) {
    const { map } = this,
      z = map.libre.getZoom();
    if (tool === 'storm' && z > 6) this.wide();
    if (tool !== 'station' || z < 6) return;
    const c = map.libre.getCenter(),
      seen = this.stations.filter((s) => {
        const [x, y, ok] = map.place(...s.at);
        return ok && x > side() + 20 && x < innerWidth - 20 && y > 90 && y < innerHeight - (phone.matches ? 330 : 60 + desk());
      });
    if (seen.length) return;
    this.all([...this.stations].sort((a, b) => km(a.at, [c.lng, c.lat]) - km(b.at, [c.lng, c.lat])).slice(0, 3).map((s) => s.at).concat([[c.lng, c.lat]]));
  }
  build(reset) {
    const box = $('#tools');
    box.replaceChildren(
      ...TOOLS.map(([tool, name, text]) => {
        const b = el('button');
        b.type = 'button';
        b.dataset.tool = tool;
        b.innerHTML = icon(tool);
        b.append(el('span', name));
        b.onclick = () => {
          if (this.dead) return;
          const on = this.tool !== tool;
          this.pick(on ? tool : null);
          if (on) this.fit(tool);
          if (on && this.still) this.goOn();
          if (on && (this.told || !this.log.length)) card(name, text, ...(tool === 'storm' ? [this.real()] : []));
          else if (!on && !this.log.length) this.again ? card(AGAIN) : this.menu();
        };
        return b;
      }),
    );
    $('#fresh').onclick = reset;
  }

  // ---- the finger
  /** True if the finger belongs to a tool now. at: longitude and latitude; x, y on the page. */
  press(at, x, y) {
    if (!this.tool) return false;
    this.drag = { at, x, y, tool: this.tool, radius: this.size(at, 60, 48), way: [at], seed: this.nextSeed };
    feel('press');
    this.aim();
    return true;
  }
  move(at, x, y) {
    const d = this.drag;
    if (!d) return;
    if (d.tool === 'storm') {
      const q = d.way.at(-1);
      if (km(q, at) > 12) d.way.push(at);
    } else {
      const far = Math.hypot(x - d.x, y - d.y);
      if (far > 8) d.radius = Math.min(d.tool === 'heat' ? 900 : 200, Math.max(this.size(d.at, 20, 10), km(d.at, at)));
    }
    this.aim();
  }
  /** A circle that fits what is seen: so many points of the screen in km, never more than `most`. Heat always reaches at least one substation. */
  size(at, most, points) {
    const seen = (points * 78.27 * Math.cos((at[1] * Math.PI) / 180)) / 2 ** this.map.libre.getZoom(),
      least = this.tool === 'heat' ? Math.min(...this.grid.buses.map((b) => km(at, [b[2], b[3]]))) + 0.5 : 0;
    return Math.max(least, Math.min(most, seen));
  }
  /** What would break if the finger let go now. */
  aim() {
    const d = this.drag;
    if (d.tool === 'lines') {
      const before = d.lines?.length;
      d.lines = accident(this.grid, d.at, d.radius, d.seed);
      const ends = d.lines.length === 1 ? this.grid.lines[d.lines[0]].slice(0, 2).map((b) => km(d.at, [this.grid.buses[b][2], this.grid.buses[b][3]])) : [0];
      d.off = Math.min(...ends) > d.radius ? Math.min(...ends) : 0; // no line ends in the circle: the nearest one breaks
      if (before !== undefined && d.lines.length !== before) feel('tick');
    } else if (d.tool === 'station') d.station = this.station(d.x, d.y);
  }
  station(x, y, reach = 34) {
    let best = null,
      least = reach;
    for (const s of this.stations) {
      const [u, v, ok] = this.map.place(...s.at);
      if (!ok) continue;
      const far = Math.hypot(u - x, v - y) - Math.sqrt(s.mw) / 6;
      if (far < least) {
        least = far;
        best = s;
      }
    }
    return best;
  }
  drop(ok) {
    const d = this.drag;
    this.drag = null;
    if (!d || !ok) return;
    const { tool: kind, at, radius, seed, station } = d;
    if (kind === 'lines') this.accident(at, radius, seed);
    else if (kind === 'station') {
      if (!station) return card('No power plant there', 'Tap one of the bright rings.');
      this.stop(station);
    } else if (kind === 'heat') this.input({ kind, at, radius });
    else {
      const way = d.way.map((p) => p.map((v) => Math.round(v * 100) / 100));
      if (lengthOf(way) < 200) return card('Too short for a cyclone', 'Draw a longer line, right across the country.', this.real());
      this.input({ kind, way });
    }
  }
  get nextSeed() {
    return this.seed + this.count + this.pending.filter((e) => e.kind !== 'give').length;
  }
  accident(at, radius, seed = this.nextSeed) {
    this.input({ kind: 'lines', at, radius, seed });
  }
  stop(s) {
    this.input({ kind: 'station', station: s.k });
  }
  /** The camera goes back until all these places are in the picture: the whole line that broke, or the next power plants. */
  all(all) {
    const [xs, ys] = [0, 1].map((k) => all.map((p) => p[k])),
      [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // a moment later: the end of a touch stops every flight of the map
    const game = this.game;
    setTimeout(() => game === this.game && this.go_to({ x: (w + e) / 2, y: (s + n) / 2, far: Math.min(66, Math.max(1.2, Math.max(e - w, n - s) * 3 + 0.4)) }), 140);
  }
  give(on) {
    this.input({ kind: 'give', on });
  }
  plant(k) {
    const g = this.grid.gens[k],
      bus = this.grid.buses[g[0]];
    return { name: named(g[2]), mw: g[5], at: [bus[2], bus[3]] };
  }
  plants(group) {
    let mw = 0;
    for (const p of group) {
      const s = this.plant(p.station);
      this.events.push({ ...p, step: this.steps });
      this.shocks.push({ at: s.at, radius: 40, t: 0 });
      this.origin = s.at;
      mw += s.mw;
      if (p !== group.at(-1)) this.send({ trouble: damage(this.grid, p) });
    }
    feel('trip');
    this.trouble(
      damage(this.grid, group.at(-1)),
      'station',
      `The ${group.length} largest power plants stop`,
      `${count(mw)} MW are missing at once.`,
    );
  }
  apply(p, scene) {
    this.events.push({ ...p, step: this.steps });
    if (p.kind === 'give') return this.switchTo(p.on);
    const { kind, at, radius, way } = p,
      what = damage(this.grid, p);
    if (kind === 'lines') {
      const { lines } = what;
      lines.forEach((l) => this.broken.add(l));
      this.shocks.push({ at, radius, t: 0 });
      this.origin = at;
      if (!scene && radius < 12) this.all(lines.flatMap((l) => this.map.way(l)).concat([at]));
      feel('trip');
      this.trouble(
        what,
        kind,
        lines.length === 1
          ? `A line breaks near ${this.near(...at)}`
          : `${lines.length} lines break around ${this.near(...at)}`,
        `${scene ? 'In a heat wave. ' : ''}Repaired after ${REPAIR} hours.`,
      );
    } else if (kind === 'station') {
      const s = this.plant(p.station);
      this.shocks.push({ at: s.at, radius: 30, t: 0 });
      this.origin = s.at;
      feel('trip');
      this.trouble(what, kind, `${s.name} stops`, `${count(s.mw)} MW are missing at once.`);
    } else if (kind === 'heat') {
      if (scene)
        this.trouble(
          what,
          kind,
          radius > 1000 ? 'Heat everywhere' : `A heat wave around ${scene.place}`,
          'Everybody turns the fans up: a fifth more power.',
        );
      else
        this.trouble(
          what,
          kind,
          `Heat around ${this.near(...at)}`,
          `A fifth more power, up to ${Math.round(radius)} km away.`,
        );
    } else {
      this.way = way;
      this.track = new Track(hourly(way), this.map.land.india);
      this.windy = true;
      this.trouble(
        what,
        kind,
        'A cyclone is coming',
        scene
          ? 'It follows the light line at 25 km/h.'
          : `It follows your line, ${count(lengthOf(way))} km at 25 km/h.`,
      );
    }
  }
  trouble(what, kind, title, text) {
    if (this.still) this.goOn();
    if (kind === 'lines' || kind === 'station') {
      this.hit(this.origin); // the line between the sides goes there: half of it without the AI, half with it
      this.slow = 6;
      this.repaired = this.steps + REPAIR * 6 + 1;
    }
    this.send({ trouble: what });
    this.count++;
    document.body.classList.remove('empty', 'told');
    this.log.unshift({ kind, title, text, step: this.steps });
    if (this.since === null || this.told) {
      this.since = this.steps;
      this.first = this.orders;
      this.best = this.worst = null;
    }
    this.last = this.steps;
    this.quiet = 0;
    this.drawn = this.told && kind === 'storm' && (this.tool === 'storm' || (this.again && !this.scene));
    this.told = false;
    this.playing = true;
    this.tell();
    this.changed();
  }
  get gust() {
    return this.eye?.wind ?? 0;
  }
  hit() {}
  switchTo(on) {
    this.stopped = !on;
    this.switched(on);
    this.send({ give: on });
    this.log.unshift({
      kind: 'check',
      title: on ? 'The AI is at the switch again' : 'You took the switch back',
      text: on ? 'The guard checks every order.' : 'From now on the AI only watches.',
      step: this.steps,
    });
    this.tell();
  }

  // ---- every picture, and every answer of the engine
  tick(dt) {
    for (const name of ['marks', 'shocks', 'flashes']) this[name] = this[name].filter((m) => (m.t += dt) < 2.4);
    if ((this.shownAt += dt) > 1.5 && this.fresh) this.answer();
    if (!this.playing || this.dead) return;
    if (this.counted?.key === 'cyclone' && this.windy) {
      const pace = 0.045;
      this.wait = Math.min(this.wait + dt, pace * 2);
      if (this.busy || this.wait < pace) return;
      this.wait -= pace;
    } else {
      if (this.busy) return;
      this.wait += dt;
      if (this.wait < this.pace) return;
      this.wait = 0;
    }
    this.busy = true;
    this.send({ step: true });
  }
  get pace() {
    if (this.told) return PACE;
    if (this.slow) return SLOW;
    if (this.windy) return FAST;
    return this.plan.length || this.steps - this.last < 30 ? QUICK : FAST;
  }
  /** The lines that opened just now, to be seen one after the other. */
  trips(k, full) {
    const old = this.readings[k]?.full;
    if (!old) return;
    const gone = [];
    for (let l = 0; l < full.length; l++) if (full[l] < -9 && old[l] >= -9) gone.push(l);
    const from = this.origin ?? (this.eye ? [this.eye.lon, this.eye.lat] : null);
    if (!gone.length || !from) return;
    const wait = this.pace * 0.9,
      far = gone.map((l) => {
        const w = this.map.way(l);
        return km(from, w[w.length >> 1]);
      }),
      most = Math.max(200, ...far);
    gone.forEach((l, i) => {
      if (i < 90 && !calm.matches) this.flashes.push({ k, l, t: (-wait * far[i]) / most });
    });
    this.map.ripple(k, from, wait);
    if (!k && gone.length > 5) feel('tick');
  }
  frame(r) {
    if (r.error) return r.game === undefined || r.game === this.game ? this.fail(r.error) : undefined;
    if (r.game !== this.game || this.dead) return;
    this.busy = false;
    this.steps = r.step;
    if (this.slow) this.slow--;
    this.eye = r.eye;
    if (!r.eye && this.way && r.step - this.last > 12) this.way = null;
    r.sides.forEach((s, k) => {
      this.map.show(k, s.served, s.full);
      this.map.sides[k].planned = false;
      this.trips(k, s.full);
      this.readings[k] = s;
      this.hist[k].push([s.dark, s.own, s.cut]);
    });
    if (r.act?.sent) this.act(r.act);
    let finished = false;
    if (!this.told) {
      const gap = r.sides[0].dark - r.sides[1].dark,
        now = { gap, sides: r.sides, step: r.step, index: this.hist[0].length };
      if (gap > (this.best?.gap ?? 0)) this.best = now;
      if (gap < (this.worst?.gap ?? 0)) this.worst = now;
      // over when everything is repaired and lit again; what a storm tore down in the towns takes days, on both sides
      const lit =
        !r.eye && r.step > this.repaired && r.step - this.last >= 18 && r.sides.every((s) => s.dark - s.own < 3e5);
      this.quiet = lit ? this.quiet + 1 : 0;
      finished = this.quiet > 3 || (!r.eye && r.step - this.last > 400);
    }
    // A link can include earlier rounds followed by Keep going. Count each round separately.
    if (finished && [...this.plan, ...this.pending].some((p) => p.kind !== 'give')) {
      this.told = true;
      this.windy = false;
      this.fresh = null;
      finished = false;
    }
    this.due(true);
    if (finished && !this.plan.length) this.verdict();
    this.changed();
  }
  act(o) {
    this.orders = o.number;
    const [a, b] = this.grid.lines[o.line].slice(0, 2).map((i) => this.town(i)),
      line = a === b ? `A line at ${a}` : `${a} to ${b}`,
      parts = [];
    if (o.moved >= 1) parts.push(`${count(o.moved)} MW go to other power plants`);
    if (o.cut >= 1) parts.push(`homes use ${count(o.cut)} MW less, by turns`);
    const did = (parts.join(', ') || 'A small correction').replace(/^./, (c) => c.toUpperCase());
    this.log.unshift({ kind: 'ai', title: `${line}: ${Math.round(o.full * 100)}% full`, text: `${did}. Guard: yes, ${o.ms}\u00a0ms.`, step: this.steps });
    this.fresh = [`Order ${o.number - this.first}`, `${line} ${phone.matches ? 'at' : 'is at'} ${Math.round(o.full * 100)}%${phone.matches ? '' : ' of its limit'}.`, `${did}.`, `Guard: yes, ${o.ms}\u00a0ms`];
    for (const [k, mw] of o.turn.slice(0, 7)) {
      const g = this.grid.gens[k],
        bus = this.grid.buses[g[0]];
      this.marks.push({ at: [bus[2], bus[3]], mw, t: 0 });
    }
    if (this.shownAt > 1.5) this.answer();
  }
  town(i) {
    const b = this.grid.buses[i];
    return this.near(b[2], b[3], true);
  }
  /** What broke, and under it what the AI answers. */
  tell() {
    const first = this.log.find((x) => x.kind !== 'ai'),
      box = el('div', undefined, 'answer');
    this.view = null;
    if (this.again) card(AGAIN, first.title, box);
    else card(first.title, first.text, box);
    if (this.log[0].kind !== 'ai' && !this.fresh) return box.remove();
    this.view = box;
    this.answer();
  }
  /** One order at a time, long enough to be read. */
  answer() {
    if (this.told || !this.fresh) return;
    if (!this.view?.isConnected) {
      this.view = el('div', undefined, 'answer');
      $('#card').append(this.view);
    }
    this.shownAt = 0;
    const [who, sees, does, guard] = this.fresh;
    this.fresh = null;
    if (!this.view.children.length) {
      const dl = el('dl');
      for (const t of ['Sees', 'Does']) dl.append(el('dt', t), el('dd'));
      this.view.append(el('b'), el('span'), dl);
    }
    this.view.children[0].textContent = `The AI, ${who.toLowerCase()}`;
    this.view.children[1].textContent = guard;
    [sees, does].forEach((t, i) => (this.view.querySelectorAll('dd')[i].textContent = t));
    const before = this.log.filter((x) => x.kind === 'ai').slice(1, 7),
      list = el('ol', undefined, 'before');
    this.view.parentNode.querySelector('.before')?.remove();
    if (!before.length) return;
    list.append(el('li', 'Earlier orders'));
    for (const x of before) {
      const li = el('li');
      li.append(el('time', `${Math.floor(x.step / 6)}:${String((x.step % 6) * 10).padStart(2, '0')}`), el('span', x.text.replace(/ Guard: .*/, '')));
      list.append(li);
    }
    this.view.after(list);
  }
  /** When all is lit again: what the AI was good for. Counted like the 300 accidents, by all the hours that people spend in the dark.
      The map goes back to the moment with the largest difference. */
  verdict() {
    this.told = true;
    this.again = false;
    this.fresh = null;
    document.body.classList.remove('scene');
    this.windy = false;
    const [A, B] = [0, 1].map((k) => this.hist[k].slice(this.since).map((p) => p[0])),
      [a, b] = [A, B].map((l) => Math.max(...l)),
      [dark, light] = [A, B].map((l) => l.reduce((s, x) => s + x / 6e6, 0)), // million hours
      orders = this.orders - this.first,
      n = orders === 1 ? 'one order' : `${count(orders)} orders`,
      quiet = a < 2e5 && b < 2e5,
      hours = (x) => (x < 10 ? x.toFixed(1) : count(x)),
      better = differs(dark, light) > 0,
      worse = differs(dark, light) < 0;
    const title = this.stopped
      ? 'You had the switch'
      : quiet
        ? 'The grid took it'
        : better
          ? a - b > a * 0.2
            ? `At worst ${words(b)} in the dark, instead of ${words(a)}`
            : `${hours(dark - light)} million hours less in the dark`
          : worse
            ? this.counted
              ? 'Here the AI does worse'
              : 'You got it: the AI did worse'
            : Math.abs(a - b) > 0.2 * Math.max(a, b)
              ? `As many hours in the dark, but a ${b > a ? 'higher' : 'lower'} peak with the AI`
              : 'No real difference';
    const alone = this.events.some((e) => e.kind === 'give'), // the visitor had the switch for a while
      table = el('table', undefined, 'versus');
    for (const x of [
      ['All India', 'Without the AI', alone ? 'Your run' : 'With the AI'],
      ['Worst moment', words(a), words(b)],
      ['Hours in the dark', `${hours(dark)} million`, `${hours(light)} million`],
    ]) {
      const tr = table.appendChild(el('tr'));
      x.forEach((t, i) => tr.append(el(i && x[0] ? 'td' : 'th', t)));
    }
    const picked = this.counted && this.scenes[this.counted.key],
      r = this.results,
      proof = picked
        ? `Our pick. ${alone ? 'With the AI at the switch all the time: ' : ''}${this.counted.fixed ? (alone ? 'worse, every time.' : 'Nothing in it is random, so the AI does worse every time.') : `${alone ? '' : 'AI '}better in ${picked.better} of ${picked.tries} tries, worse in ${picked.worse}.`}| In ${r.cases} random accidents: better in ${r.better}, worse in ${r.worse}. In the rest, no real difference.`
        : `${r.cases} random accidents: AI better in ${r.better}, worse in ${r.worse}.| Counted once. In the rest, no real difference. Where the lines themselves are gone, no switch helps.`,
      did = orders ? `The AI gave ${n}. The guard checked ${orders === 1 ? 'it' : 'every one'}.` : alone ? 'You took the switch, and the AI gave no order.' : 'No line got too full, so the AI only watched.';
    const [short, long] = proof.split('|'),
      proofs = el('p', short, 'dim');
    if (long) proofs.append(el('span', long, 'long'));
    const moments = el('div', undefined, 'moments');
    if (this.best?.gap > 1e6 && this.worst?.gap < -1e6)
      for (const [name, m] of [
        ['AI helped most', this.best],
        ['AI hurt most', this.worst],
      ]) {
        const b = el('button', name);
        b.type = 'button';
        b.onclick = () => this.see(m);
        b.at_ = m;
        moments.append(b);
      }
    this.moments = moments;
    if (better || worse) feel(better ? 'yes' : 'no');
    const link = write(this.seed, this.events),
      actions = row(['Try another', () => this.reset(), 'yes'], ['Keep going', () => this.goOn()]);
    if (link) {
      const b = el('button', 'Copy link', 'copy');
      b.type = 'button';
      b.onclick = () => copy(b, link);
      actions.append(b);
    }
    card(title, quiet ? did : '', ...(quiet ? [] : [table, el('p', did, 'dim long')]), proofs, actions);
    if (moments.children.length) $('#card').prepend(moments);
    const most = (this.best?.gap ?? 0) >= -(this.worst?.gap ?? 0) ? this.best : this.worst,
      m = quiet ? null : better ? this.best : worse ? this.worst : most; // no real difference: the largest one there was
    if (m) return this.see(m, better || worse);
    this.pick(null); // nothing to show on the map; the answer needs the room of the tools all the same
    document.body.classList.add('told');
    this.changed();
  }
  /** One moment of the past: the clock, the numbers, the curve and the map go there. */
  see(m, compare = true) {
    this.still = m;
    this.playing = false;
    this.pick(null); // a tap on this picture asks, it breaks nothing
    this.readings = m.sides.slice();
    for (const b of this.moments.children) b.setAttribute('aria-pressed', b.at_ === m);
    this.still.sides.forEach((s, k) => this.map.show(k, s.served, s.full));
    document.body.classList.add('told');
    this.reveal(m.sides, m === this.worst, compare);
    this.changed();
  }
  /** Four real cyclones. They have their own screen, where the way can be bent. */
  real() {
    const box = el('div', undefined, 'real');
    box.append(el('p', 'Or send a real one:', 'dim'));
    for (const [name, year] of REAL) {
      const b = el('button', `${name} ${year}`);
      b.type = 'button';
      b.onclick = () => this.send_real(name, year);
      box.append(b);
    }
    return box;
  }
  name_of(m) {
    return !this.moments.children.length ? 'largest difference' : m === this.best ? 'AI helped most' : 'AI hurt most';
  }
  reveal() {}
  back() {}
  /** From the moment on the end card back to now. */
  goOn() {
    this.still = null;
    this.readings = []; // until the next picture
    document.body.classList.remove('told');
    this.back();
    this.playing = true;
    card('The grid is running again', 'Take a tool and break something else, or drag the map.');
    this.changed();
  }
  get time() {
    const now = this.still?.step ?? this.steps,
      h = Math.floor(now / 6),
      m = (now % 6) * 10;
    return `${h}:${String(m).padStart(2, '0')}`;
  }
  /** The hours under the curve, for the same stretch of time as the curve. */
  hours() {
    const from = Math.max(0, (this.since ?? this.hist[0].length - 72) - 6),
      shown = Math.max(72, this.hist[0].length - from),
      each = shown <= 100 ? 12 : shown <= 220 ? 36 : 72,
      marks = [];
    for (let s = Math.ceil(from / each) * each; s < from + shown * 0.97; s += each) marks.push([(s - from) / shown, `${s / 6} h`]);
    return marks;
  }
  curves() {
    const from = Math.max(0, (this.since ?? this.hist[0].length - 72) - 6),
      A = this.hist[0].slice(from),
      B = this.hist[1].slice(from),
      SHOWN = Math.max(72, A.length), // half a day at least
      now = this.still ? this.still.index - from : A.length,
      top = Math.max(4e6, ...A.map((p) => p[0]), ...B.map((p) => p[0])),
      x = (k) => ((k / SHOWN) * 1000).toFixed(1),
      path = (l) => 'M0,58' + l.map((p, k) => `L${x(k + 1)},${(58 - (52 * p[0]) / top).toFixed(1)}`).join('');
    return `<path class="mark" d="M0,58H1000"/><path class="a" d="${path(A)}L${x(A.length)},58"/><path class="b" d="${path(B)}"/><path class="now" d="M${x(now)},6V58"/>`;
  }

  // ---- on top of the map
  paint(c, seconds) {
    const { map, drag } = this,
      put = (p) => map.place(p[0], p[1]),
      [, right] = map.panes,
      half = (pane, go) => {
        c.save();
        c.beginPath();
        c.rect(pane.x * innerWidth, 0, pane.w * innerWidth, innerHeight);
        c.clip();
        go();
        c.restore();
      },
      ring = (at, radius, style, wide, dash = []) => {
        const [x, y] = put(at),
          [, y2] = put([at[0], at[1] + radius / 111.2]);
        c.beginPath();
        c.arc(x, y, Math.max(6, Math.abs(y - y2)), 0, 7);
        c.setLineDash(dash);
        c.lineWidth = wide;
        c.strokeStyle = style;
        c.stroke();
        return [x, y, Math.max(6, Math.abs(y - y2))];
      },
      say = (text, x, y, color, size = 17) => {
        c.font = `680 ${size}px 'Anek Latin Variable', sans-serif`;
        c.textAlign = 'center';
        c.lineJoin = 'round';
        c.lineWidth = 5;
        c.setLineDash([]);
        c.strokeStyle = 'rgba(5, 9, 8, .9)';
        c.strokeText(text, x, y);
        c.fillStyle = color;
        c.fillText(text, x, y);
        c.textAlign = 'left';
      };
    if (this.tool === 'station' || drag?.tool === 'station') {
      const on = drag?.station;
      for (const s of this.stations) {
        const [x, y, ok] = put(s.at);
        if (!ok) continue;
        c.beginPath();
        c.arc(x, y, 2.5 + Math.sqrt(s.mw) / 7, 0, 7);
        c.setLineDash([]);
        c.lineWidth = s === on ? 3 : 1.5;
        c.strokeStyle = s === on ? '#ff7a4a' : 'rgba(241, 234, 217, .75)';
        c.fillStyle = 'rgba(5, 9, 8, .45)';
        c.fill();
        c.stroke();
      }
      if (on) {
        const [x, y] = put(on.at);
        say(`${on.name}, ${count(on.mw)} MW`, x, y - 26, '#ffb08c');
      }
    }
    c.lineCap = c.lineJoin = 'round';
    c.setLineDash([]);
    for (const pane of map.panes)
      half(pane, () => {
        for (const f of this.flashes) {
          // a line that opens: white for a moment, then it burns out
          if (f.k !== pane.side || f.t < 0 || f.t > 1.1) continue;
          const all = map.way(f.l),
            jump = Math.max(1, Math.floor(all.length / 14)),
            a = 1 - f.t / 1.1;
          c.beginPath();
          all.forEach((p, i) => {
            if (i % jump && i < all.length - 1) return;
            const [u, v] = put(p);
            i ? c.lineTo(u, v) : c.moveTo(u, v);
          });
          c.strokeStyle = f.t < 0.16 ? 'rgba(255, 246, 230, .8)' : `rgba(255, 122, 74, ${0.9 * a})`;
          c.lineWidth = 1 + (phone.matches ? 0.8 : 1.3) * a * a;
          c.stroke();
        }
      });
    for (const s of this.shocks) {
      const k = Math.min(1, s.t / 0.9);
      ring(s.at, s.radius * (calm.matches ? 1 : 0.25 + 1.1 * k), `rgba(255, 122, 74, ${0.9 * (1 - k)})`, 3);
    }
    if (this.way) {
      const { eye, track } = this;
      if (eye) {
        for (const pane of map.panes) half(pane, () => track.paint(c, (p) => map.place(p[0], p[1], pane), eye));
        map.sky.say(eye);
      }
    }
    if (drag && drag.tool !== 'station') {
      if (drag.tool === 'storm') {
        c.beginPath();
        drag.way.map(put).forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
        c.setLineDash([]);
        c.lineCap = c.lineJoin = 'round';
        c.lineWidth = 4;
        c.strokeStyle = 'rgba(241, 234, 217, .95)';
        c.stroke();
      } else {
        const hot = drag.tool === 'heat',
          [x, y, R] = ring(drag.at, drag.radius, hot ? 'rgba(255, 190, 90, .95)' : 'rgba(255, 122, 74, .95)', 2.5, hot ? [] : [7, 6]);
        const g = c.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, hot ? `rgba(255, 170, 60, ${R > 700 ? 0.16 : 0.34})` : 'rgba(255, 90, 40, .20)');
        g.addColorStop(1, hot ? 'rgba(255, 170, 60, .06)' : 'rgba(255, 90, 40, .05)');
        c.fillStyle = g;
        c.fill();
        if (!hot) {
          c.beginPath();
          for (const l of drag.lines)
            map.way(l).forEach((p, i, all) => {
              if (i % 3 && i < all.length - 1) return;
              const [u, v] = put(p);
              i ? c.lineTo(u, v) : c.moveTo(u, v);
            });
          c.setLineDash([]);
          c.lineWidth = 2.5;
          c.strokeStyle = 'rgba(255, 140, 90, .9)';
          c.stroke();
        }
        say(
          hot ? (R > 700 ? `+20%, ${Math.round(drag.radius)} km around` : '+20%') : drag.off ? `Nearest line, ${Math.max(1, Math.round(drag.off))} km away` : drag.lines.length === 1 ? '1 line' : `${drag.lines.length} lines`,
          x,
          Math.max(30, y - R - 14),
          hot ? '#ffd08a' : '#ffb08c',
          20,
        );
      }
    }
    this.signs = [];
    if (this.way && this.eye?.wind > 8) this.signs.push(...this.track.signs), this.track.label(c, put, this.eye, this.signs, right ? right.x * innerWidth : 0);
    // where the arrows stand, so that no name of a town is written over them
    if (right)
      half(right, () => {
        const drawn = this.signs;
        for (const m of this.marks) {
          // where the AI moves power: up or down, and how much
          const [x, y] = put(m.at);
          if (x < right.x * innerWidth + 18) continue; // under the line between the sides
          const text = `${m.mw > 0 ? '+' : '−'}${count(Math.abs(m.mw))} MW`,
            half = text.length * 4.2 + 8,
            from = right.x * innerWidth,
            tx = Math.min(from + right.w * innerWidth - half, Math.max(from + half, x)),
            ty = y + (m.mw > 0 ? -20 : 31),
            box = [Math.min(x - 15, tx - half), Math.min(y - 15, ty - 14), Math.max(x + 15, tx + half), Math.max(y + 15, ty + 5)];
          if (drawn.some((b) => b[0] < box[2] + 4 && b[2] > box[0] - 4 && b[1] < box[3] + 4 && b[3] > box[1] - 4)) continue; // never one over the other
          drawn.push(box);
          const k = Math.min(1, m.t / 0.25) * Math.min(1, (2.4 - m.t) / 0.7),
            up = m.mw > 0 ? -1 : 1;
          c.globalAlpha = k;
          c.beginPath();
          c.arc(x, y, 13, 0, 7);
          c.fillStyle = 'rgba(6, 20, 13, .85)';
          c.fill();
          c.setLineDash([]);
          c.lineWidth = 2;
          c.strokeStyle = '#92e6b4';
          c.stroke();
          c.beginPath();
          c.moveTo(x - 5, y - 2 * up + up * 2);
          c.lineTo(x, y + 5 * up);
          c.lineTo(x + 5, y - 2 * up + up * 2);
          c.lineWidth = 2.4;
          c.lineCap = c.lineJoin = 'round';
          c.stroke();
          say(text, tx, ty, '#b9f3cf', 14);
          c.globalAlpha = 1;
        }
      });
  }
}
