// The names of the towns on the map: the biggest that fit, never over each other or under a card.
import { $, el, phone } from './page.js';
const pool = [],
  IN_THE_WAY = 'header, #clock, .score, #card, #play, #lever, #spot, .panel, .cord';
let looked = 0;

export function labels(map, towns, { now = false, focus = null, hide = false } = {}) {
  if (hide) {
    for (const p of pool) p.hidden = true;
    return;
  }
  if (!now && performance.now() - looked < (map.from ? 0 : 120)) return;
  looked = performance.now();
  const most = phone.matches ? 6 : 13,
    W = innerWidth,
    H = innerHeight;
  const taken = [...document.querySelectorAll(IN_THE_WAY)]
    .map((e) => {
      const r = e.getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom];
    })
    .filter((r) => r[2] > r[0]);
  let k = 0;
  for (const pane of map.panes) {
    const lit = map.sides[pane.side].shown;
    let shown = 0;
    for (const t of focus?.town ? [focus.town, ...towns] : towns) {
      if (shown >= most) break;
      const [x, y, ok] = map.place(t[2], t[3], pane),
        wide = t[0].length * 8 + 14;
      if (
        !ok ||
        x < pane.x * W + 6 ||
        x + wide > (pane.x + pane.w) * W ||
        y < pane.y * H + 10 ||
        y > (pane.y + pane.h) * H - 8
      )
        continue;
      const box = [x, y - 11, x + wide, y + 11];
      if (taken.some((b) => b[0] < box[2] + 14 && b[2] > box[0] - 14 && b[1] < box[3] + 7 && b[3] > box[1] - 7))
        continue;
      const span = (pool[k] ??= $('#labels').appendChild(el('span'))),
        power = t[5].reduce((s, [i, q]) => s + q * lit[i], 0);
      k++;
      shown++;
      taken.push(box);
      span.hidden = false;
      if (span.textContent !== t[0]) span.textContent = t[0];
      span.style.transform = `translate(${x + 8}px, ${y - 12}px)`;
      span.className = power < 0.5 ? 'off' : t === focus?.town ? 'you' : '';
    }
  }
  for (; k < pool.length; k++) pool[k].hidden = true;
}
