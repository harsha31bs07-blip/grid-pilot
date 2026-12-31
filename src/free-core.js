// Free play without a page: today's grid, something breaks, and two sides that get the same trouble. Runs in a worker; the tests use it directly.
import { Desk } from './desk.js';

export const LUCK = 0.6, // six of ten lines in the circle of an accident break
  REPAIR = 8; // hours until they are repaired

/** Do six of ten: the same line in the same accident always gives the same answer, so that the page can show it before the finger lets go. */
export const breaks = (line, seed) => {
  let x = Math.imul(line + 1, 0x9e3779b1) ^ Math.imul(seed + 7, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296 < LUCK;
};
export const km = (a, b) =>
  Math.hypot((b[0] - a[0]) * 111.2 * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180), (b[1] - a[1]) * 111.2);
/** The lines with an end inside the circle that break. At least the nearest one does. */
export function accident(grid, at, radius, seed) {
  if (![at[0], at[1], radius].every(Number.isFinite) || radius < 0 || !Number.isSafeInteger(seed) || seed < 0)
    throw new RangeError('Invalid accident');
  let best = 1e9,
    nearest = -1;
  const all = [];
  grid.lines.forEach((l, i) => {
    const d = Math.min(...[l[0], l[1]].map((b) => km(at, [grid.buses[b][2], grid.buses[b][3]])));
    if (d < best && l[2] >= 220) {
      best = d;
      nearest = i;
    }
    if (d <= radius && breaks(i, seed)) all.push(i);
  });
  return all.length || nearest < 0 ? all : [nearest];
}

/** Only the circle and seed travel with an accident. Find the lines on this grid. */
export function damage(grid, event) {
  const { kind, at, radius, seed, station, way } = event;
  if (kind === 'lines') return { lines: accident(grid, at, radius, seed), hours: REPAIR };
  if (kind === 'heat') return { heat: [...at, radius, 0.2] };
  if (kind === 'station') return { station, hours: REPAIR };
  if (kind === 'storm') return { storm: way };
}

export class Core {
  constructor(E, G, seed) {
    this.E = E;
    this.desk = new Desk(G);
    this.steps = 0;
    this.orders = 0;
    this.on = true;
    E.free(seed);
  }
  /** Gives the AI the switch, or takes it back. */
  give(on) {
    this.on = on;
    if (on) this.desk.give();
    else this.desk.stop();
  }
  trouble(what) {
    return this.E.trouble(what);
  }
  /** Ten more minutes on both sides. */
  step() {
    this.E.tick();
    let act = null;
    const sides = [0, 1].map((side) => {
      const r = this.E.step(
        side,
        side && this.on
          ? (o, facts) => {
              const { sent, ms } = this.desk.send(facts);
              if (sent) this.orders++;
              act = { ...o, sent, ms, number: this.orders };
              return sent;
            }
          : null,
      );
      return {
        dark: r.dark,
        own: r.own,
        cut: r.cut,
        served: Float32Array.from(r.served),
        full: Float32Array.from(r.full),
        generation: Float32Array.from(r.generation),
      };
    });
    this.steps++;
    const eye = this.E.eye(this.steps * 10);
    return { step: this.steps, sides, act, eye: eye.wind > 1 ? eye : null };
  }
}

/** Is it a difference at all? Million hours in the dark: more than one million, and more than two in a hundred. */
export const differs = (a, b) => (Math.abs(a - b) > Math.max(1, 0.02 * Math.max(a, b)) ? Math.sign(a - b) : 0);

// ---- situations to begin with. We picked them because they show a lot, also the last one, where the AI does worse. tools/scenes.mjs counts them.
const hot = (at, radius) => ({ step: 1, what: { heat: [...at, radius, 0.2] }, kind: 'heat', at, radius });
const lost = (at, radius) => (grid, seed) => {
  const lines = accident(grid, at, radius, seed);
  return [hot(at, 700), { step: 7, what: { lines, hours: REPAIR }, kind: 'lines', at, radius, lines }];
};
const UP = [
  [82, 14.5],
  [79.5, 18],
  [78, 22],
  [77.5, 26],
  [77, 29],
];
export const SCENES = [
  {
    key: 'lucknow',
    icon: 'lines',
    place: 'Lucknow',
    title: 'Heat wave, then Lucknow loses its lines',
    text: 'A large part of the grid fails, and the power finds other ways.',
    long: 200,
    plan: lost([80.9, 26.8], 100),
  },
  {
    key: 'delhi',
    icon: 'heat',
    place: 'Delhi',
    title: 'Heat wave, then Delhi loses its lines',
    text: 'The busiest corner of the north, on a hot evening.',
    long: 200,
    plan: lost([77.2, 28.6], 90),
  },
  {
    key: 'cyclone',
    icon: 'storm',
    place: 'the way of the cyclone',
    title: 'A cyclone from Chennai up to Delhi',
    text: 'As strong as Fani was at the coast, and it stays that strong. No real one has done that.',
    long: 600, // about 70 hours on the way, then a day for repairs
    plan: () => [{ step: 1, what: { storm: UP }, kind: 'storm', way: UP }],
  },
  {
    key: 'stations',
    icon: 'station',
    fixed: true, // nothing in it is random, so thirty tries are one try
    place: 'the power plants',
    title: 'One where our AI loses',
    text: 'Heat everywhere, then the four largest power plants stop at once.',
    long: 200,
    plan: (grid) => [
      { ...hot([79, 23], 1500) },
      ...grid.gens
        .map((g, k) => ({ k, mw: g[5], at: [grid.buses[g[0]][2], grid.buses[g[0]][3]] }))
        .sort((a, b) => b.mw - a.mw)
        .slice(0, 4)
        .map((g) => ({ step: 7, what: { station: g.k, hours: REPAIR }, kind: 'station', at: g.at, radius: 30, mw: g.mw })),
    ],
  },
];

/** The first tap on the start page: the same accident as with the tool, on a hot evening, when the grid has the least room. */
export const evening = (place, at) => ({ place, plan: lost(at, 120) });

/** Scene steps start at one. A link counts how many steps the worker has finished. */
export function sceneEvents(scene, grid, seed, start) {
  const events = scene.plan(grid, seed).map((p) => {
    const { kind, at, radius } = p,
      step = start + p.step - 1;
    if (kind === 'station') return { step, kind, station: p.what.station };
    if (kind === 'storm') return { step, kind, way: p.way };
    if (kind === 'lines') return { step, kind, at, radius, seed };
    return { step, kind, at, radius };
  });
  // The four plants were always sent with the largest last, together with its card.
  if (scene.key === 'stations') events.push(events.splice(1, 1)[0]);
  return events;
}
