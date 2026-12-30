// The town from the search field: which power plant stands at the other end of its strongest line, on each of the two sides.
import { $ } from './page.js';
import { drawWay } from './way.js';

export class Feed {
  /** go(): the camera moves, because the visitor wants to see the whole way or the town again. */
  constructor(map, ways, go) {
    Object.assign(this, { map, ways, go, on: null, wide: false });
    $('#feed button').onclick = () => {
      this.wide = !this.wide;
      this.name();
      this.go();
    };
  }
  /** past: a day of 2012. */
  set(town, past = false) {
    this.wide = false;
    this.on = town && { town, past, main: town[5].reduce((a, b) => (b[1] > a[1] ? b : a))[0], way: [null, null], lit: [true, true], full: [] };
    $('#feed').hidden = true;
  }
  name() {
    $('#feed button').textContent = this.wide ? 'Back to the town' : 'Show the way';
  }
  /** New readings: the power may take another way by now. Without power the last way stays, as the one that is missing. */
  read(k, full) {
    const { on } = this,
      lit = on.town[5].reduce((s, [i, q]) => s + q * this.map.sides[k].goal[i], 0) > 0.03;
    on.full[k] = full;
    on.lit[k] = lit;
    if (lit || !on.way[k]) {
      const way = this.ways.back(on.main, full, on.past);
      if (way.station || way.lines.length) on.way[k] = way;
    }
    if (!k || !on.way[1]) return;
    $('#feed p').textContent = this.ways.short(on.way[1], on.past, lit);
    $('#feed button').hidden = !on.way[1].lines.length || (on.past && this.ways.south(on.main));
    $('#feed').hidden = false;
    this.name();
  }
  /** Where the camera has to be to see all of it. */
  get view() {
    const places = this.on.way.flatMap((w) => w?.places ?? []).map((p) => this.map.buses[p]),
      [x, y] = [2, 3].map((k) => places.map((b) => b[k])),
      [w, e, s, n] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    return { x: (w + e) / 2, y: (s + n) / 2, far: Math.min(40, Math.max(3, Math.max(e - w, n - s) * 3.3 + 1)), tilt: 0 };
  }
  paint(c, seconds, full) {
    if (!this.on) return;
    for (const k of [0, 1]) if (full?.[k] && full[k] !== this.on.full[k]) this.read(k, full[k]);
    if ($('#feed button').hidden) return;
    for (const pane of this.map.panes) {
      const way = this.on.way[pane.side];
      if (!way) continue;
      c.save();
      c.beginPath();
      c.rect(pane.x * innerWidth, pane.y * innerHeight, pane.w * innerWidth, pane.h * innerHeight);
      c.clip();
      drawWay(c, (p) => this.map.place(p[0], p[1], pane), this.map, way, seconds, this.on.lit[pane.side]);
      c.restore();
    }
  }
}
