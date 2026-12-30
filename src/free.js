// "Break something": the grid runs on and on, a visitor breaks it, and the AI answers on the right side of the line.
import { accident, breaks, km, REPAIR } from './free-core.js';
import { icon } from './icons.js';
import { $, card, el, row } from './page.js';
import { feel } from './sound.js';
import { cyclone } from './storm.js';
import { count, words } from './story.js';
import { named } from './way.js';

const PACE = 0.5, // seconds for ten minutes of the grid
  FAST = 0.15, // while a cyclone is on its way: it takes one or two days
  LONG = 24, // steps after the last trouble until the page says how it went
  SHOWN = 144; // steps on the curve: one day
const HEAT = 0.2;
export const TOOLS = [
  ['lines', 'Accident', 'Put a finger on the map and pull a circle: six of ten lines in it break. Two fingers move the map.'],
  ['station', 'Power station', 'Tap a power station. It stops at once.'],
  ['heat', 'Heat', 'Put a finger on the map and pull: in the circle everybody turns the fans up, a fifth more power.'],
  ['storm', 'Cyclone', 'Draw its way over India. It is as strong as Fani was at the coast in 2019.'],
];

export class Free {
  /** near(lon, lat): the big town close to a point. frame(run): something new to show. */
  constructor({ grid, map, files, near, results, storms, changed }) {
    Object.assign(this, { grid, map, near, results, storms, changed, kind: 'free', game: 0 });
    this.stations = grid.gens
      .map((g, k) => ({ k, kind: g[1], name: named(g[2]), mw: g[5], at: [grid.buses[g[0]][2], grid.buses[g[0]][3]] }))
      .filter((s) => s.mw >= 250)
      .sort((a, b) => b.mw - a.mw);
    this.worker = new Worker(new URL('./free-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => this.frame(data);
    this.worker.onerror = (e) => console.warn('free play:', e.message);
    this.worker.postMessage({ files, guard: new URL('./guard.wasm', location.href).href });
  }
  /** Everything whole again. */
  start() {
    this.game++;
    Object.assign(this, {
      seed: 1 + Math.floor(Math.random() * 1e6),
      playing: true,
      wait: 0,
      busy: false,
      stopped: false,
      steps: 0,
      hist: [[], []],
      full: [],
      eye: null,
      way: null,
      windy: false, // a cyclone since the last verdict
      log: [],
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
    this.pick('lines');
    card('The grid is running', TOOLS[0][2]);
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
          const on = this.tool !== tool;
          this.pick(on ? tool : null);
          if (on && (this.told || !this.log.length)) card(name, text);
        };
        return b;
      }),
    );
    const r = el('button', undefined, 'repair');
    r.type = 'button';
    r.innerHTML = icon('repair');
    r.append(el('span', 'Repair all'));
    r.onclick = reset;
    box.append(r);
  }

  // ---- the finger
  /** True if the finger belongs to a tool now. at: longitude and latitude; x, y on the page. */
  press(at, x, y) {
    if (!this.tool) return false;
    this.drag = { at, x, y, tool: this.tool, radius: 60, way: [at], seed: this.seed + this.count };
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
      if (far > 8) d.radius = Math.min(d.tool === 'heat' ? 900 : 200, Math.max(20, km(d.at, at)));
    }
    this.aim();
  }
  /** What would break if the finger let go now. */
  aim() {
    const d = this.drag;
    if (d.tool === 'lines') {
      const before = d.lines?.length;
      d.lines = accident(this.grid, d.at, d.radius, d.seed);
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
    const where = this.near(...d.at);
    if (d.tool === 'lines') this.accident(d.at, d.radius, d.lines);
    else if (d.tool === 'station') {
      if (!d.station) return card('No power station there', 'Tap one of the bright rings.');
      this.stop(d.station);
    } else if (d.tool === 'heat') {
      this.trouble({ heat: [...d.at, d.radius, HEAT] }, 'heat', `Heat around ${where}`, `A fifth more power, up to ${Math.round(d.radius)} km away.`);
    } else {
      let long = 0;
      for (let i = 1; i < d.way.length; i++) long += km(d.way[i - 1], d.way[i]);
      if (long < 200) return card('Too short for a cyclone', 'Draw a longer line, right across the country.');
      this.way = d.way;
      this.windy = true;
      this.trouble({ storm: d.way }, 'storm', 'A cyclone is coming', `It follows your line, ${count(long)} km at 25 km/h.`);
    }
  }
  accident(at, radius, lines = accident(this.grid, at, radius, this.seed + this.count)) {
    lines.forEach((l) => this.broken.add(l));
    this.shocks.push({ at, radius, t: 0 });
    feel('trip');
    this.trouble(
      { lines, hours: REPAIR },
      'lines',
      lines.length === 1 ? `A line breaks near ${this.near(...at)}` : `${lines.length} lines break around ${this.near(...at)}`,
      `Repaired after ${REPAIR} hours.`,
    );
  }
  stop(s) {
    this.shocks.push({ at: s.at, radius: 30, t: 0 });
    feel('trip');
    this.trouble({ station: s.k, hours: REPAIR }, 'station', `${s.name} stops`, `${count(s.mw)} MW are missing at once.`);
  }
  trouble(what, kind, title, text) {
    this.hit(this.shocks.at(-1)?.at); // the line between the sides goes there: half of it without the AI, half with it
    this.send({ trouble: what });
    this.count++;
    this.log.unshift({ kind, title, text, step: this.steps });
    if (this.since === null || this.told) {
      this.since = this.steps;
      this.first = this.orders;
    }
    this.last = this.steps;
    this.told = false;
    this.playing = true;
    this.tell();
    this.changed();
  }
  hit() {}
  give(on) {
    this.stopped = !on;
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
    for (const list of [this.marks, this.shocks])
      for (const m of [...list]) if ((m.t += dt) > 2.4) list.splice(list.indexOf(m), 1);
    if (!this.playing || this.busy) return;
    this.wait += dt;
    if (this.wait < (this.windy && !this.told ? FAST : PACE)) return;
    this.wait = 0;
    this.busy = true;
    this.send({ step: true });
  }
  frame(r) {
    if (r.error) return console.warn('free play:', r.error);
    if (r.game !== this.game) return;
    this.busy = false;
    this.steps = r.step;
    this.eye = r.eye;
    if (!r.eye && this.way && r.step - this.last > 12) this.way = null;
    r.sides.forEach((s, k) => {
      this.map.show(k, s.served, s.full);
      this.map.sides[k].planned = false;
      this.full[k] = s.full;
      this.hist[k].push([s.dark, s.own, s.cut]);
    });
    if (r.act?.sent) this.act(r.act);
    if (!this.told && r.step - this.last >= LONG && !r.eye) this.verdict();
    this.changed();
  }
  act(o) {
    this.orders = o.number;
    const [a, b] = this.grid.lines[o.line].slice(0, 2).map((i) => this.town(i)),
      line = a === b ? `A line at ${a}` : `${a} to ${b}`,
      parts = [];
    if (o.moved >= 1) parts.push(`${count(o.moved)} MW move to other power stations`);
    if (o.cut >= 1) parts.push(`homes give ${count(o.cut)} MW by turns`);
    this.log.unshift({
      kind: 'ai',
      title: `${line}: ${Math.round(o.full * 100)}% full`,
      text: `${parts.join(', ') || 'A small correction'}. Guard: yes, ${o.ms}\u00a0ms.`.replace(/^./, (c) => c.toUpperCase()),
      step: this.steps,
    });
    for (const [k, mw] of o.turn.slice(0, 7)) {
      const g = this.grid.gens[k],
        bus = this.grid.buses[g[0]];
      this.marks.push({ at: [bus[2], bus[3]], mw, t: 0 });
    }
    if (!this.told) this.tell();
  }
  town(i) {
    const b = this.grid.buses[i];
    return this.near(b[2], b[3], true);
  }
  tell() {
    const [first] = this.log.filter((x) => x.kind !== 'ai'),
      list = el('ol', undefined, 'log');
    for (const x of this.log.filter((x) => x !== first).slice(0, 5)) {
      const li = el('li', undefined, x.kind);
      li.append(el('b', x.title), el('span', x.text));
      list.append(li);
    }
    card(first.title, first.text, list);
  }
  /** Four hours after the last trouble: what the AI was good for. Counted like the 300 accidents: by all the hours that people spend in the dark. */
  verdict() {
    const windy = this.windy;
    this.told = true;
    this.windy = false;
    const [A, B] = [0, 1].map((k) => this.hist[k].slice(this.since).map((p) => p[0])),
      [a, b] = [A, B].map((l) => Math.max(...l)),
      [dark, light] = [A, B].map((l) => l.reduce((s, x) => s + x / 6e6, 0)), // million hours
      orders = this.orders - this.first,
      n = orders === 1 ? 'one order' : `${count(orders)} orders`,
      quiet = a < 2e5 && b < 2e5,
      hours = (x) => (x < 10 ? x.toFixed(1) : count(x));
    const title = this.stopped
      ? 'You had the switch'
      : quiet
        ? 'The grid took it'
        : dark - light > 1
          ? a - b > 5e5
            ? `With the AI ${words(a - b)} fewer in the dark`
            : `The AI saved ${hours(dark - light)} million hours in the dark`
          : light - dark > 1
            ? 'You got it: the AI did worse'
            : 'The AI could not change much';
    const r = this.results,
      text = quiet
        ? orders
          ? `Hardly anybody noticed. The AI gave ${n}, and the guard checked every one.`
          : 'No line got too full. The AI had nothing to do but watch.'
        : `The AI gave ${n}, and the guard checked every one.`,
      table = el('table', undefined, 'versus');
    for (const x of [
      ['', 'Nobody', 'AI'],
      ['Dark at the worst moment', words(a), words(b)],
      ['Hours in the dark, all people', `${hours(dark)} million`, `${hours(light)} million`],
    ]) {
      const tr = table.appendChild(el('tr'));
      x.forEach((t, i) => tr.append(el(i && x[0] ? 'td' : 'th', t)));
    }
    card(
      title,
      quiet ? text : '',
      ...(quiet ? [] : [table, el('p', text, 'dim')]),
      el(
        'p',
        windy
          ? `In ${this.storms.runs} random drawn cyclones, counted once, the AI did better in ${this.storms.better} and worse in ${this.storms.worse}. In the real ones since 1999 it changed hardly anything: big lines mostly hold.`
          : `In ${r.cases} random accidents, counted once, the AI did better in ${r.better} and worse in ${r.worse}. Close to the accident itself no switch helps: there the lines are gone.`,
        'dim',
      ),
      row(['Repair all', () => this.reset()], ['Break more', () => this.pick(this.tool ?? 'lines'), 'yes']),
    );
  }
  get time() {
    const h = Math.floor(this.steps / 6),
      m = (this.steps % 6) * 10;
    return `${h}:${String(m).padStart(2, '0')}`;
  }
  curves() {
    const from = Math.max(0, this.hist[0].length - SHOWN),
      A = this.hist[0].slice(from),
      B = this.hist[1].slice(from),
      top = Math.max(4e6, ...A.map((p) => p[0]), ...B.map((p) => p[0])),
      x = (k) => ((k / SHOWN) * 1000).toFixed(1),
      path = (l) => 'M0,58' + l.map((p, k) => `L${x(k + 1)},${(58 - (52 * p[0]) / top).toFixed(1)}`).join('');
    return `<path class="mark" d="M0,58H1000"/><path class="a" d="${path(A)}L${x(A.length)},58"/><path class="b" d="${path(B)}"/><path class="now" d="M${x(A.length)},6V58"/>`;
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
    for (const s of this.shocks) {
      const k = Math.min(1, s.t / 0.9);
      ring(s.at, s.radius * (0.25 + 1.1 * k), `rgba(255, 122, 74, ${0.9 * (1 - k)})`, 3);
    }
    if (this.way) {
      const eye = this.eye,
        line = this.way.map(put);
      c.beginPath();
      line.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      c.setLineDash([2, 7]);
      c.lineCap = 'round';
      c.lineWidth = 2;
      c.strokeStyle = 'rgba(200, 228, 232, .55)';
      c.stroke();
      if (eye) cyclone(c, put, eye, seconds);
    }
    if (drag && drag.tool !== 'station') {
      if (drag.tool === 'storm') {
        c.beginPath();
        drag.way.map(put).forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
        c.setLineDash([]);
        c.lineCap = c.lineJoin = 'round';
        c.lineWidth = 4;
        c.strokeStyle = 'rgba(212, 236, 240, .95)';
        c.stroke();
      } else {
        const hot = drag.tool === 'heat',
          [x, y, R] = ring(drag.at, drag.radius, hot ? 'rgba(255, 190, 90, .95)' : 'rgba(255, 122, 74, .95)', 2.5, hot ? [] : [7, 6]);
        const g = c.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, hot ? 'rgba(255, 170, 60, .34)' : 'rgba(255, 90, 40, .20)');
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
          hot ? '+20%' : drag.lines.length === 1 ? '1 line' : `${drag.lines.length} lines`,
          x,
          Math.max(30, y - R - 14),
          hot ? '#ffd08a' : '#ffb08c',
          20,
        );
      }
    }
    if (right)
      half(right, () => {
        const drawn = [];
        for (const m of this.marks) {
          // where the AI moves power: up or down, and how much
          const [x, y] = put(m.at);
          if (drawn.some(([u, v]) => Math.hypot(u - x, v - y) < 48)) continue; // one arrow for each part of the map
          drawn.push([x, y]);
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
          say(`${m.mw > 0 ? '+' : '−'}${count(Math.abs(m.mw))}`, x, y + (up < 0 ? -20 : 31), '#b9f3cf', 14);
          c.globalAlpha = 1;
        }
      });
  }
}
export { breaks };
