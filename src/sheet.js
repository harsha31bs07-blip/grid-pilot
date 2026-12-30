// The order as a sheet of paper: which state gives how much, where, by when, and what the guard checked. For the control room, or to print and save.
import { $, el } from './page.js';
import { clock, count } from './story.js';

const line = (name) => name.replace(/ (\d+)$/, ', line $1').replace('-', ' to ');
/** What the guard worked out: every line between the regions before and after the order, and at its worst when any other line is lost. */
export function lines({ names, flow, limit, after, effect, loss, order }) {
  const n = flow.length,
    k = order.length;
  const now = Array.from(flow, (f, l) => {
    let v = f;
    for (let j = 0; j < k; j++) v += effect[l * k + j] * order[j];
    return v;
  });
  return names
    .map((name, l) => {
      let worst = Math.abs(now[l]);
      for (let o = 0; o < n; o++) if (o !== l) worst = Math.max(worst, Math.abs(now[l] + loss[l * n + o] * now[o]));
      return {
        name: line(name),
        before: Math.abs(flow[l]),
        now: Math.abs(now[l]),
        limit: limit[l],
        worst,
        after: after[l],
      };
    })
    .sort((a, b) => b.before / b.limit - a.before / a.limit);
}
const table = (head, rows) => {
  const t = el('table'),
    tr = (cells, tag) => {
      const r = el('tr');
      r.append(...cells.map((c) => el(tag, String(c))));
      return r;
    };
  t.append(tr(head, 'th'), ...rows.map((r) => tr(r, 'td')));
  return t;
};
const cell = (x) => (/[",\n]/.test(x) ? `"${String(x).replaceAll('"', '""')}"` : x);

/** orders: [{ plan, facts, minute, takes, who }]; use: MW of every state; place(i): what people call a substation. */
export function sheet({ date, orders, use, place }) {
  const box = $('#sheet'),
    body = box.querySelector('.text'),
    csv = [['Order', 'State', 'MW to take off', 'Percent of its use', 'Done by']];
  body.replaceChildren(
    el(
      'p',
      `${date}, northern region. Power is taken off by turns, never more than a fifth in one place, for up to six hours.`,
    ),
  );
  orders.forEach(({ plan, facts, minute, takes, who }, i) => {
    const by = clock(minute + takes),
      start = `Order ${i + 1}: ${count(plan.mw)} MW, done by ${by}`;
    const rows = plan.states.map(([s, mw]) => {
      const biggest = plan.places.filter(([p]) => place(p).state === s).sort((a, b) => b[1] - a[1]),
        names = [];
      for (const [p] of biggest) {
        const name = place(p).name;
        if (name && !names.includes(name)) names.push(name);
        if (names.length === 3) break;
      }
      csv.push([i + 1, s, mw, ((100 * mw) / use[s]).toFixed(1), by]);
      return [s, count(mw), `${((100 * mw) / use[s]).toFixed(1)}%`, names.join(', ')];
    });
    body.append(el('h3', start), el('p', who), table(['State', 'MW off', 'Of its use', 'Most of it around'], rows));
    const checked = lines({ ...facts, names: plan.lines }).slice(0, 6);
    body.append(
      el(
        'p',
        'What the guard worked out again, for the six fullest of the lines between the regions. MW now, after the order, and when the worst other line fails on top:',
      ),
    );
    body.append(
      table(
        ['Line', 'Now', 'After', 'One more fails', 'Allowed then'],
        checked.map((l) => [l.name, count(l.before), count(l.now), count(l.worst), count(l.after)]),
      ),
    );
  });
  body.append(
    el(
      'p',
      'From a simulation built on public data. The limits are our estimates. Not for running a real grid.',
      'dim',
    ),
  );
  box.querySelector('.print').onclick = () => print();
  box.querySelector('.save').onclick = () => {
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([csv.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = `order-${date.replaceAll(' ', '-')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  box.showModal();
}
