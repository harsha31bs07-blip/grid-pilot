// The names of the towns on the map: the biggest that fit, never over each other or under a card.
import { $, el, phone } from './page.js';
const pool = [],
  IN_THE_WAY = 'header, #panel, #rail, #desk, #tools button, #search, #zoom, #sides span, #divider i, #credit, #legend, .cord';
let looked = 0;

export function labels(map, towns, { now = false, focus = null, hide = false, signs = [] } = {}) {
  if (hide) {
    for (const p of pool) p.hidden = true;
    return;
  }
  if (!now && performance.now() - looked < (map.flying ? 0 : 120)) return;
  looked = performance.now();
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
    .concat((map.plants ?? []).filter((p) => looked - p.at < 250).map((p) => p.box));
  let k = 0;
  if (focus?.town) {
    // the town that was looked for: over its middle, whatever else is there
    const t = focus.town,
      [x, y, ok] = map.place(t[2], t[3]),
      half = t[0].length * 5 + 8,
      span = (pool[k] ??= $('#labels').appendChild(el('span')));
    span.hidden = !ok;
    span.textContent = t[0];
    span.className = 'you';
    span.style.transform = `translate(${x}px, ${y - 46}px) translateX(-50%)`;
    taken.push([x - half, y - 48, x + half, y - 18]);
    k++;
  }
  const past = []; // a town that finds no room keeps its small neighbours from standing for it
  const whole = document.body.classList.contains('empty') ? [{ ...map.panes[0], x: 0, w: 1 }] : map.panes; // no line between the sides yet: one map
  for (const pane of whole) {
    const lit = map.sides[pane.side].shown;
    let shown = 0;
    for (const t of towns) {
      if (shown >= most) break;
      if (t === focus?.town) continue;
      const [x, y, ok] = map.place(t[2], t[3], pane),
        wide = t[0].length * 8 + 14;
      if (
        !ok ||
        x < pane.x * W + 6 ||
        x > (pane.x + pane.w) * W ||
        y < pane.y * H + 10 ||
        y > (pane.y + pane.h) * H - 8
      )
        continue;
      const power = t[5].reduce((s, [i, q]) => s + q * lit[i], 0);
      if (power >= 0.5 && map.sky.over(t[2], t[3])) continue; // on the cloud only the towns that it hit
      if (past.some(([u, v]) => Math.hypot(u - x, v - y) < 26)) continue;
      past.push([x, y]);
      const free = (b) =>
          b[0] > pane.x * W + 4 &&
          b[2] < (pane.x + pane.w) * W &&
          !taken.some((t) => t[0] < b[2] + 14 && t[2] > b[0] - 14 && t[1] < b[3] + 7 && t[3] > b[1] - 7),
        box = [[x, y - 11, x + wide, y + 11], [x - wide, y - 11, x, y + 11]].find(free); // right of the town, or left of it
      if (!box) continue;
      const span = (pool[k] ??= $('#labels').appendChild(el('span')));
      k++;
      shown++;
      taken.push(box);
      span.hidden = false;
      if (span.textContent !== t[0]) span.textContent = t[0];
      span.style.transform = box[0] < x ? `translate(${x - 8}px, ${y - 12}px) translateX(-100%)` : `translate(${x + 8}px, ${y - 12}px)`;
      span.className = power < 0.5 ? 'off' : '';
    }
  }
  for (; k < pool.length; k++) pool[k].hidden = true;
}
