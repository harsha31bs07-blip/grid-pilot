// "Draw your own storm": a line drawn over India becomes a cyclone over today's grid. Both sides are worked out while it moves, ten minutes of the storm at a time.
import { Desk } from './desk.js';
import { count, people, words } from './story.js';

export const REAL = [
  ['Fani', 2019],
  ['Amphan', 2020],
  ['Yaas', 2021],
  ['Michaung', 2023],
];
export const LONG = 2.2; // degrees: shorter lines are a slip of the finger

export class StormRun {
  /** way: { line } or { points }, name: of a real cyclone */
  constructor(E, G, way, name, seed, moved = null) {
    Object.assign(this, {
      E,
      way,
      name,
      seed,
      movedFrom: moved,
      kind: 'storm',
      desk: new Desk(G),
      steps: E.storm(way, seed),
      at: 0,
      done: 0,
      playing: true,
      ended: false,
      stopped: false,
      orders: 0,
      refused: 0,
      moved: 0,
      cut: 0,
      last: null,
      hot: 0,
      frames: [[], []],
      people: [[], []],
    });
    const n = this.steps;
    this.path = Array.from({ length: Math.floor(n / 6) + 1 }, (_, h) => {
      const e = E.eye(h * 60);
      return [e.lon, e.lat];
    });
  }
  /** Ten more minutes on both sides. */
  next() {
    for (const side of [0, 1]) {
      const ask =
        side && !this.stopped
          ? (o, facts) => {
              const r = this.desk.send(facts);
              if (r.sent) {
                this.orders++;
                this.moved += o.moved;
                this.cut += o.cut;
                this.hot = Math.max(this.hot, o.full);
                this.last = { ...o, ms: r.ms, step: this.done };
              } else this.refused++;
              return r.sent;
            }
          : null;
      const r = this.E.step(side, ask);
      this.people[side].push([r.dark, r.own, r.cut]);
      this.frames[side].push({
        served: Uint8Array.from(r.served, (x) => Math.round(x * 250)),
        generation: Float32Array.from(r.generation),
        full: Int16Array.from(r.full, (x) => (x < -9 ? -32768 : Math.round(Math.max(-9, Math.min(9, x)) * 3000))), // fine enough to tell two lines apart that carry almost the same
      });
    }
    this.done++;
  }
  /** One side at a step, as lists of numbers from 0 to 1. */
  /** The strongest wind now, in m/s. */
  get gust() {
    return this.done ? this.E.eye((Math.min(Math.round(this.t), this.done - 1) + 1) * 10).wind : 0;
  }
  frame(side, step) {
    const f = this.frames[side][step];
    return {
      served: Float32Array.from(f.served, (x) => x / 250),
      generation: f.generation,
      full: Float32Array.from(f.full, (x) => (x === -32768 ? -99 : x / 3000)),
    };
  }
  time(step) {
    return `${Math.floor((step + 1) / 6)} h`;
  }
  /** How the day went, counted over all hours: person-hours that the AI spared (million), and the moment that shows it best. */
  verdict() {
    const [L, R] = this.people,
      gap = L.map((p, i) => p[0] - R[i][0]),
      sum = gap.reduce((a, b) => a + b, 0) / 6e6,
      spread = Math.max(...L.map((p) => p[0] - p[1]), ...R.map((p) => p[0] - p[1])),
      at = (f) => gap.reduce((b, _, i) => (f(i) > f(b) ? i : b), 0);
    if (spread < 2e6) return { kind: 'calm', step: at((i) => L[i][0]), sum };
    if (sum > 1 && Math.max(...gap) > 1e6) return { kind: 'better', step: at((i) => gap[i]), sum };
    if (sum < -1 && Math.min(...gap) < -1e6) return { kind: 'worse', step: at((i) => -gap[i]), sum };
    return { kind: 'same', step: at((i) => L[i][0] - L[i][1]), sum };
  }
  /** The last card. */
  end({ kind, step }) {
    const [a, own] = this.people[0][step],
      [b] = this.people[1][step],
      left = Math.max(0, a - own),
      right = Math.max(0, b - own),
      m = (x) => (x < 5e4 ? 'nobody' : words(x)),
      it = this.name
        ? `Cyclone ${this.name}`
        : this.movedFrom
          ? `Cyclone ${this.movedFrom}, on your way,`
          : 'Your storm';
    const title = {
      calm: 'The grid held by itself',
      better: `The AI kept the lights on for ${words(a - b)}`,
      worse: 'This time the AI did worse',
      same: 'The AI could not change much',
    }[kind];
    if (this.stopped)
      return [
        'You took the switch back',
        `${it} itself has cut off ${m(own)} by now, on both sides. On the left ${m(left)} more went dark, on the right ${m(right)}. Until you stopped it the AI had given ${this.orders === 1 ? 'one order' : `${count(this.orders)} orders`}, after that none.`,
        'A few orders at the start can push such a storm either way. Only an AI that may go on until the end does better in most of them.',
      ];
    const act = this.orders
      ? `The AI gave ${count(this.orders)} orders and moved ${count(Math.round(this.moved / 10) * 10)} MW between power plants.`
      : 'The AI had nothing to do.';
    const text =
      kind === 'calm'
        ? `${it} cut off ${m(own)} by itself: poles and wires in towns and villages. No switch helps against that. The big lines held on both sides. ${act}`
        : `${it} itself has cut off ${m(own)} by now, on both sides. With nobody at the switch, overloaded lines failed one after another, and ${m(left)} more went dark. With the AI it is ${m(right)} more. ${act}`;
    const when = {
      better: 'This is the moment with the largest difference. ',
      worse: 'This is the moment with the largest difference. That happens in about one of seventeen drawn storms. ',
      same: '',
      calm: '',
    }[kind];
    return [
      title,
      text,
      `${when}${this.name ? 'The way and the strength of the storm are real, the grid is that of 21 May 2026.' : this.movedFrom ? 'You moved its way, its strength is the real one. The grid is that of 21 May 2026.' : 'Your storm stays as strong as Fani was at the coast in 2019; a real one gets weaker over land.'} Which towers fall is luck, the same on both sides. The left side has only automatic protection; people in a control room would do better.`,
    ];
  }
  note() {
    const o = this.last;
    return (
      o && [
        'The AI at work',
        `Order ${this.orders}: a line was at ${Math.round(o.full * 100)}% of its limit. ${o.moved >= 1 ? `Power plants move ${count(o.moved)} MW${o.cut >= 1 ? `, homes give ${count(o.cut)} MW by turns` : ''}.` : `Homes give ${count(Math.max(1, o.cut))} MW by turns.`} The guard said yes in ${o.ms} ms.`,
      ]
    );
  }
}

/** The drawing on top of the map: the line, the way behind the storm, and the storm itself. */
export function paint(canvas, map, panes, { line, run, step, seconds, bent }) {
  const ratio = Math.min(devicePixelRatio, 2),
    W = canvas.clientWidth,
    H = canvas.clientHeight,
    c = canvas.getContext('2d');
  if (canvas.width !== Math.round(W * ratio) || canvas.height !== Math.round(H * ratio)) {
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
  }
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, W, H);
  if (!line && !run) return;
  const eye = run && run.E.eye((step + 1) * 10);
  for (const pane of panes) {
    c.save();
    c.beginPath();
    c.rect(pane.x * W, pane.y * H, pane.w * W, pane.h * H);
    c.clip();
    c.lineCap = c.lineJoin = 'round';
    const at = ([x, y]) => map.place(x, y, pane),
      draw = (list, style, wide, dash = []) => {
        c.strokeStyle = style;
        c.lineWidth = wide;
        c.setLineDash(dash);
        c.beginPath();
        list.forEach((p, i) => {
          const [x, y] = at(p);
          i ? c.lineTo(x, y) : c.moveTo(x, y);
        });
        c.stroke();
      };
    if (line) draw(line, 'rgba(241, 234, 217, .9)', 3);
    if (run) {
      const h = (step + 1) / 6,
        i = Math.min(run.path.length - 1, Math.floor(h));
      draw(run.path, 'rgba(241, 234, 217, .6)', 2, [2, 7]);
      if (bent) draw(bent, 'rgba(241, 234, 217, .95)', 3);
      else
        for (const q of [0.5, 0.75]) {
          const [u, v] = at(run.path[Math.floor((run.path.length - 1) * q)]);
          c.setLineDash([]);
          c.beginPath();
          c.arc(u, v, 6, 0, 7);
          c.fillStyle = 'rgba(5, 9, 8, .7)';
          c.fill();
          c.strokeStyle = 'rgba(241, 234, 217, .8)';
          c.lineWidth = 2;
          c.stroke();
        } // here the way can be taken and bent
      draw([...run.path.slice(0, i + 1), [eye.lon, eye.lat]], 'rgba(241, 234, 217, .55)', 1.5);
      cyclone(c, at, eye, seconds);
    }
    c.restore();
  }
}
/** The storm itself: five arms that turn against the clock, as north of the equator. at: a place to a point of the page. */
export function cyclone(c, at, eye, seconds) {
  const [x, y] = at([eye.lon, eye.lat]),
    [x2] = at([eye.lon + eye.reach / 102, eye.lat]),
    R = Math.max(14, x2 - x),
    power = Math.min(1, eye.wind / 40);
  if (eye.wind <= 8) return;
  c.setLineDash([]);
  c.lineCap = c.lineJoin = 'round';
  const g = c.createRadialGradient(x, y, 0, x, y, R);
  g.addColorStop(0, `rgba(241, 234, 217, ${0.18 * power})`);
  g.addColorStop(1, 'rgba(241, 234, 217, 0)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, R, 0, 7);
  c.fill();
  for (let arm = 0; arm < 5; arm++) {
    c.beginPath();
    for (let k = 0; k <= 26; k++) {
      const q = k / 26,
        r = R * (0.1 + 0.9 * q),
        w = (arm / 5) * 2 * Math.PI + 3.4 * (1 - q) ** 1.3 * -1 - seconds * 1.5,
        px = x + r * Math.cos(w),
        py = y + r * Math.sin(w) * 0.93;
      k ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.strokeStyle = `rgba(241, 234, 217, ${0.42 * power})`;
    c.lineWidth = Math.max(1.25, R * 0.018);
    c.stroke();
  }
}
/** What the big numbers show: everybody without power, and how many of them the storm itself cut off. */
export const split = ([all, own]) => {
  const [n, u] = people(all);
  return [n, u, own < 5e4 || all < 5e4 ? '' : `${words(own)} by the\u00a0storm`];
};
