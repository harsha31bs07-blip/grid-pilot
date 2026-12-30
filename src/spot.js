// A tap on the map: does this place have power, and which way does its power come?
import { $, el } from './page.js';
import { count } from './story.js';
import { drawWay } from './way.js';

export class Spot {
  constructor(map, towns, ways) {
    Object.assign(this, { map, towns, ways, now: null });
  }
  /** The town nearest to the finger; big ones win when two are close. */
  find(x, y, pane) {
    let best = null,
      least = 34;
    for (const t of this.towns) {
      const [u, v, ok] = this.map.place(t[2], t[3], pane);
      if (!ok) continue;
      const far = Math.hypot(u - x, v - y) - Math.min(9, t[4] / 8e5);
      if (far < least) {
        least = far;
        best = t;
      }
    }
    return best;
  }
  /** past: a day of 2012. full: how full every line is, with its sign. */
  open(town, pane, full, past, only) {
    const box = $('#spot'),
      [main] = [...town[5]].sort((a, b) => b[1] - a[1])[0];
    this.now = { town, side: pane.side, main, past, way: null, power: null };
    const lit = this.power('goal') > 0.03;
    this.now.way = lit ? this.ways.back(main, full, past) : { places: [main], lines: [], station: null };
    const b = el('button', 'Count only this place'),
      off = el('button', 'Close');
    b.type = off.type = 'button';
    b.onclick = () => {
      this.close();
      only(town);
    };
    off.onclick = () => this.close();
    const both = el('dl');
    this.lines = [0, 1].map((k) => {
      const d = el('dd');
      both.append(el('dt', document.querySelectorAll('.score strong')[k].textContent), d);
      return d;
    });
    this.told = [null, null];
    const row = el('div', undefined, 'row');
    row.append(b, off);
    box.replaceChildren(
      el('h3', town[0]),
      el('small', `${town[1]}, ${count(Math.round(town[4] / 1000) * 1000)} people`),
      both,
      (this.text = el('p', this.ways.tell(this.now.way, past), 'dim')),
      row,
    );
    box.hidden = false;
  }
  close() {
    this.now = null;
    $('#spot').hidden = true;
  }
  /** The share of the homes with power: as the lights are now, or as they will be when they have stopped fading. */
  power(which = 'shown', side = this.now.side) {
    const { town } = this.now,
      lit = this.map.sides[side][which];
    return town[5].reduce((s, [i, k]) => s + k * lit[i], 0);
  }
  /** Every picture: the box stays beside its town. */
  paint(c, seconds, full) {
    if (full && full !== this.now.full && this.power('goal') > 0.03) {
      // the power may take another way by now; without power the last way stays, as the one that is missing
      const { main, past } = this.now,
        way = this.ways.back(main, full, past);
      this.now.full = full;
      if ((way.lines.length || way.station) && way.places.join() !== this.now.way.places.join()) {
        this.now.way = way;
        this.text.textContent = this.ways.tell(way, past);
      }
    }
    const { side, way } = this.now,
      pane = this.map.panes.find((p) => p.side === side);
    if (!pane) return this.close();
    const power = Math.round(this.power() * 100),
      at = (p) => this.map.place(p[0], p[1], pane),
      W = innerWidth,
      H = innerHeight;
    c.save();
    c.beginPath();
    c.rect(pane.x * W, pane.y * H, pane.w * W, pane.h * H);
    c.clip();
    drawWay(c, at, this.map, way, seconds, power > 3);
    c.restore();
    this.lines.forEach((line, k) => {
      const v = Math.round(this.power('shown', k) * 100);
      if (v === this.told[k]) return;
      this.told[k] = v;
      line.textContent = v > 99 ? 'The lights are on' : v > 3 ? `${v}% of the homes have power` : 'No power';
      line.className = v > 99 ? 'yes' : v > 3 ? 'part' : 'no';
    });
  }
}
