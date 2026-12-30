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
      };
    });
    this.steps++;
    const eye = this.E.eye(this.steps * 10);
    return { step: this.steps, sides, act, eye: eye.wind > 1 ? eye : null };
  }
}
