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
  /** past: a day of 2012. */
  open(town, pane, reading, past, only) {
    const box = $('#spot'),
      { side } = pane,
      { way } = this.ways.town(town, this.map.sides[side].goal, reading);
    this.now = { town, side, past, reading, way };
    const b = el('button', 'Show only this town'),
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
  paint(c, seconds, reading) {
    if (reading && reading !== this.now.reading) {
      // the power may take another way by now; without power the last way stays, as the one that is missing
      const { town, side, past } = this.now,
        { lit, way } = this.ways.town(town, this.map.sides[side].goal, reading);
      this.now.reading = reading;
      if (lit) {
        this.now.way = way;
        const text = this.ways.tell(way, past);
        if (text !== this.text.textContent) this.text.textContent = text;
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
    if (way.lines.length || way.station) drawWay(c, at, this.map, way, seconds, power > 3 && this.power('goal') > 0.03);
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
