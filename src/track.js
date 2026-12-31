// The way of a cyclone: where it was, where it goes, a mark every six hours, and one label with what matters: how strong, and when it reaches the coast.
import { phone, side } from './page.js';
const KM = 111.2;
export const inside = (ring, [x, y]) => {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) odd = !odd;
  }
  return odd;
};
const far = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), a[1] - b[1]) * KM;
/** A drawn line as one place an hour, at the speed of the storm in km/h. */
export function hourly(line, speed = 25) {
  const out = [line[0]];
  let rest = speed;
  for (let i = 1; i < line.length; i++) {
    let a = line[i - 1],
      d = far(a, line[i]);
    while (d >= rest && d > 0) {
      const k = rest / d;
      a = [a[0] + (line[i][0] - a[0]) * k, a[1] + (line[i][1] - a[1]) * k];
      out.push(a);
      d -= rest;
      rest = speed;
    }
    rest -= d;
  }
  return out;
}
/** Where the way comes into India: from the sea, or over a border in the north. */
const sea = ([x, y]) => y < 21.8 || (x < 71 && y < 23.7);
export class Track {
  /** path: one place an hour; rings: the shape of India */
  constructor(path, rings, name) {
    this.path = path;
    this.name = name;
    this.signs = [];
    this.land = path.map((p) => rings.some((r) => inside(r, p)));
  }
  /** Hours from the start of the way to where the storm is now. */
  hour(eye) {
    const p = [eye.lon, eye.lat],
      { path } = this;
    let best = 0,
      least = Infinity;
    for (let i = 0; i < path.length; i++) {
      const d = far(path[i], p) + Math.max(0, (this.last ?? 0) - 2 - i) * 40; // a way that crosses itself: never back
      if (d < least) [least, best] = [d, i];
    }
    const next = path[best + 1];
    if (next) best += Math.max(0, Math.min(1, 1 - far(next, p) / Math.max(1, far(next, path[best]))));
    return (this.last = best);
  }
  text(eye, hour) {
    const speed = `${Math.round((eye.wind * 3.6) / 5) * 5} km/h`,
      i = Math.ceil(hour),
      on = this.land[Math.floor(hour)],
      coast = on ? -1 : this.land.indexOf(true, i),
      h = Math.max(1, Math.round(coast - hour));
    return [`${this.name ?? 'Cyclone'}, ${speed}`, on ? 'Over land' : coast > 0 ? `${sea(this.path[coast]) ? 'At the coast' : 'In India'} in ${h} ${h === 1 ? 'hour' : 'hours'}` : sea([eye.lon, eye.lat]) ? 'Over the sea' : 'Outside India'];
  }
  /** The way, once in every pane. */
  paint(c, put, eye, bent, grips = []) {
    const hour = this.hour(eye),
      { path } = this,
      now = [eye.lon, eye.lat],
      go = (list, style, wide) => {
        c.beginPath();
        list.forEach((p, i) => {
          const q = put(p);
          i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]);
        });
        c.strokeStyle = style;
        c.lineWidth = wide;
        c.stroke();
      };
    c.setLineDash([]);
    c.lineCap = c.lineJoin = 'round';
    go([...path.slice(0, Math.floor(hour) + 1), now], 'rgba(214, 226, 255, .20)', 1.5);
    const ahead = bent ?? [now, ...path.slice(Math.ceil(hour + 0.01))];
    go(ahead, 'rgba(5, 9, 24, .55)', 5);
    go(ahead, `rgba(241, 234, 217, ${bent ? 0.95 : 0.8})`, bent ? 3 : 1.75);
    if (bent) return;
    c.font = `600 12px 'Anek Latin Variable', sans-serif`;
    const every = phone.matches ? 24 : 12;
    this.signs = [];
    for (let h = every * Math.ceil((hour + 3) / every); h < path.length; h += every) {
      if (grips.some((g) => Math.abs(g - h) < 4)) continue; // there the way can be taken: a larger ring
      const [x, y] = put(path[h]),
        soon = h - hour,
        q = this.box; // where the label stood in the last picture
      if (q && x > q[0] - 46 && x < q[2] + 6 && y > q[1] - 10 && y < q[3] + 10) continue;
      c.beginPath();
      c.arc(x, y, 3.5, 0, 7);
      c.fillStyle = '#f1ead9';
      c.strokeStyle = 'rgba(5, 9, 24, .8)';
      c.lineWidth = 2;
      c.stroke();
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(5, 9, 24, .75)';
      c.strokeText(`+${Math.round(soon)} h`, x + 9, y + 4);
      c.fillText(`+${Math.round(soon)} h`, x + 9, y + 4);
      this.signs.push([x - 6, y - 9, x + 42, y + 9]);
    }
  }
  /** The label beside the eye; over both panes, never cut by the line between them. */
  label(c, put, eye, signs, cut = 0) {
    const [x, y, ok] = put([eye.lon, eye.lat]);
    if (!ok) return;
    const [a, b] = this.text(eye, this.last ?? 0),
      small = phone.matches,
      font = (w, s) => `${w} ${s}px 'Anek Latin Variable', sans-serif`;
    c.font = font(680, small ? 14 : 16);
    const wide = c.measureText(a).width;
    c.font = font(500, small ? 12 : 13);
    const W = Math.max(wide, c.measureText(b).width) + 24,
      H = small ? 42 : 48,
      px = small ? 44 : 76,
      py = small ? 58 : 84,
      free = cut && x + px < cut + 12 && x + px + W > cut - 12 ? cut + 14 : x + px, // not over the line between the sides
      left = Math.max(side() + 12, Math.min(innerWidth - W - 12, free)),
      top = Math.max(small ? 100 : 124, y - py - H);
    c.setLineDash([]);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x + (left - x) * 0.2, y + (top + H - y) * 0.2);
    c.lineTo(left + 10, top + H);
    c.strokeStyle = 'rgba(241, 234, 217, .85)';
    c.lineWidth = 1.5;
    c.stroke();
    c.beginPath();
    c.roundRect(left, top, W, H, 10);
    c.fillStyle = 'rgba(9, 13, 32, .90)';
    c.fill();
    c.strokeStyle = 'rgba(190, 208, 255, .22)';
    c.lineWidth = 1;
    c.stroke();
    c.textAlign = 'left';
    c.fillStyle = '#f1ead9';
    c.font = font(680, small ? 14 : 16);
    c.fillText(a, left + 12, top + (small ? 18 : 21));
    c.fillStyle = 'rgba(226, 232, 250, .82)';
    c.font = font(500, small ? 12 : 13);
    c.fillText(b, left + 12, top + (small ? 33 : 38));
    signs?.push((this.box = [left - 4, top - 4, left + W + 4, top + H + 4]));
  }
}
