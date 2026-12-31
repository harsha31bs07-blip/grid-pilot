// The town from the search field: which power plant stands at the other end of its strongest line, on each of the two sides.
import { $ } from './page.js';
import { drawWay } from './way.js';

export class Feed {
  /** go(): the camera moves, because the visitor wants to see the whole way or the town again. names(): what the two sides are called now. */
  constructor(map, ways, go, names) {
    Object.assign(this, { map, ways, go, names, on: null, wide: false });
    $('#feed button').onclick = () => {
      this.wide = !this.wide;
      this.name();
      this.go();
    };
  }
  /** past: a day of 2012. */
  set(town, past = false) {
    this.wide = false;
    this.on = town && { town, past, way: [null, null], lit: [], readings: [] };
    $('#feed').hidden = true;
  }
  name() {
    $('#feed button').textContent = this.wide ? 'Back to the town' : 'Show the way';
  }
  /** New readings: the power may take another way by now. Without power the last way stays, as the one that is missing. */
  read(readings) {
    const { on } = this,
      routes = readings.map((r, k) => this.ways.town(on.town, this.map.sides[k].goal, r));
    routes.forEach(({ lit, way }, k) => {
      on.readings[k] = readings[k];
      on.lit[k] = lit;
      if (lit) on.way[k] = way.station || way.lines.length ? way : null;
    });
    const [left, right] = on.way,
      south = on.past && this.ways.south(routes[1].way.places[0]),
      same = left && right && this.ways.short(left, on.past, true) === this.ways.short(right, on.past, true);
    let text = '';
    if (south) text = this.ways.short(routes[1].way, true, on.lit[1]);
    else if (on.lit.every(Boolean) && same) text = this.ways.short(right, on.past, true);
    else if (!on.lit.some(Boolean) && (right || left)) text = this.ways.short(right || left, on.past, false);
    else if (left || right)
      text = this.names()
        .map((side, i) => (on.lit[i] && !on.way[i] ? '' : this.ways.short(on.way[i], on.past, on.lit[i], side)))
        .filter(Boolean)
        .join('\n');
    $('#feed p').textContent = text;
    $('#feed button').hidden = south || !on.way.some((w) => w?.lines.length);
    $('#feed').hidden = !text;
    if ($('#feed button').hidden && this.wide) {
      this.wide = false;
      this.go();
    }
    this.name();
  }
  /** Where the camera has to be to see all of it. */
  get view() {
    const places = this.on.way.flatMap((w) => w?.places ?? []).map((p) => this.map.buses[p]),
      [x, y] = [2, 3].map((k) => places.map((b) => b[k])),
      [w, e, s, n] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    return { x: (w + e) / 2, y: (s + n) / 2, far: Math.min(40, Math.max(3, Math.max(e - w, n - s) * 3.3 + 1)), tilt: 0.35 };
  }
  paint(c, seconds, readings) {
    if (!this.on || !readings?.[0] || !readings[1]) return;
    if (readings.some((r, k) => r !== this.on.readings[k])) this.read(readings);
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
