// The names of the towns on the map: the biggest that fit, never over each other or under a card.
// While the map moves the names that are there go with it, each on its side of its town, and new ones come in now and then;
// when it stands still, the biggest take their places again. Names fade, they never jump.
import { $, el, phone } from './page.js';
const names = new Map(), // town -> { span, on, left, since }
  IN_THE_WAY = 'header, #panel, #rail, #desk, #tools button, #search, #zoom, #sides span, #divider i, #credit, #legend, .cord',
  FADE = 260;
let looked = 0,
  asked = 0,
  seen = '',
  you;

// On a map that moves the names glide with it: the turn is too small to see, but without it the browser moves letters from
// pixel to pixel, and they tremble. On a map that stands still they stand on whole pixels, where letters are sharpest.
const place = (x, y, more, still) => {
  const whole = (v) => (still ? Math.round(v * devicePixelRatio) / devicePixelRatio : v);
  return `translate(${whole(x)}px, ${whole(y)}px)${more}${still ? '' : ' rotate(0.01deg)'}`;
};
const put = (span, x, y, left, still) => {
  span.style.transform = left ? place(x - 8, y - 12, ' translateX(-100%)', still) : place(x + 8, y - 12, '', still);
};

export function labels(map, towns, { now = false, focus = null, hide = false, signs = [] } = {}) {
  const t0 = performance.now();
  if (hide) {
    if (you) you.hidden = true;
    for (const n of names.values()) if (n.on) [n.on, n.since, n.span.hidden] = [false, 0, true];
    return;
  }
  const view = String(map.seen), // the camera of the last picture: the names stand where the map was really drawn
    moves = view !== seen;
  if (!now && !moves && t0 - looked < 120) return;
  seen = view;
  looked = t0;
  const rest = now || !moves,
    more = rest || t0 - asked > 450;
  if (more) asked = t0;
  const most = phone.matches ? 4 : 8,
    W = innerWidth,
    H = innerHeight;
  const taken = [...document.querySelectorAll(IN_THE_WAY)]
    .map((e) => {
      const r = e.getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom];
    })
    .filter((r) => r[2] > r[0])
    .concat(signs)
    .concat((map.plants ?? []).filter((p) => t0 - p.at < 250).map((p) => p.box));
  if (you) you.hidden = true;
  if (focus?.town) {
    // the town that was looked for: over its middle, whatever else is there
    const t = focus.town,
      [x, y, ok] = map.place(t[2], t[3]),
      half = t[0].length * 5 + 8;
    you ??= $('#labels').appendChild(el('span', undefined, 'you'));
    you.hidden = !ok;
    you.textContent = t[0];
    you.style.transform = place(x, y - 46, ' translateX(-50%)', !moves);
    taken.push([x - half, y - 48, x + half, y - 18]);
  }
  const past = [], // a town that finds no room keeps its small neighbours from standing for it
    stay = new Set(),
    whole = document.body.classList.contains('empty') ? [{ ...map.panes[0], x: 0, w: 1 }] : map.panes; // no line between the sides yet: one map
  for (const pane of whole) {
    const lit = map.sides[pane.side].shown,
      [x0, x1, y0, y1] = [pane.x * W, (pane.x + pane.w) * W, pane.y * H, (pane.y + pane.h) * H];
    let shown = 0;
    const stand = (t) => {
      if (shown >= most || t === focus?.town || stay.has(t)) return;
      const n = names.get(t),
        [x, y, ok] = map.place(t[2], t[3], pane),
        wide = t[0].length * 8 + 14;
      if (!ok || x < x0 + 6 || x > x1 || y < y0 + 10 || y > y1 - 8) return;
      const power = t[5].reduce((s, [i, q]) => s + q * lit[i], 0);
      if (power >= 0.5 && map.sky.over(t[2], t[3])) return; // on the cloud only the towns that it hit
      if (past.some(([u, v]) => Math.hypot(u - x, v - y) < 26)) return;
      past.push([x, y]);
      const [room, high] = n?.on ? [4, 1] : [14, 7], // a name that is there may come closer to the others before it goes
        free = (left) => {
          const [a, b] = left ? [x - wide, x] : [x, x + wide];
          return a > x0 + 4 && b < x1 && !taken.some((r) => r[0] < b + room && r[2] > a - room && r[1] < y + 11 + high && r[3] > y - 11 - high);
        };
      let left;
      if (n?.on) {
        left = n.left;
        if (!free(left)) return;
      } else {
        if (n && !now && t0 - n.since < 900) return; // gone a moment ago: do not blink
        left = !free(false); // right of the town, or left of it
        if (left && !free(true)) return;
      }
      shown++;
      stay.add(t);
      taken.push(left ? [x - wide, y - 11, x, y + 11] : [x, y - 11, x + wide, y + 11]);
      const name = n ?? { span: $('#labels').appendChild(el('span', t[0])), on: false };
      if (!n) {
        name.span.hidden = true;
        name.span.offsetWidth; // so that the first time fades in too
        names.set(t, name);
      }
      name.on = true;
      name.left = left;
      name.span.hidden = false;
      name.span.classList.toggle('off', power < 0.5);
      put(name.span, x, y, left, !moves);
    };
    if (!rest) for (const t of towns) if (names.get(t)?.on) stand(t);
    if (more) for (const t of towns) stand(t);
  }
  for (const [t, n] of names) {
    if (stay.has(t)) continue;
    if (n.on) [n.on, n.since, n.span.hidden] = [false, t0, true];
    if (t0 - n.since < FADE) put(n.span, ...map.place(t[2], t[3]).slice(0, 2), n.left, !moves); // it goes with the map until it has faded
    else if (names.size > 120) {
      n.span.remove();
      names.delete(t);
    }
  }
}
