// "Your turn": 31 July 2012, 12:57. Three minutes before the line from Bina trips, a visitor pulls power off the states of the north by hand.
// Every move goes through the engine and the guard, so the answer follows the finger.
import { feel } from './sound.js';
import { hold } from './press.js';
import { count, words } from './story.js';
import { CAP, VERDICT } from './guard.js';
import { Desk } from './desk.js';

export const PLACE = 0.2; // no place gives more than a fifth, the same rule as for the AI
const PULL = 96; // px of cord for that fifth
const DAY = 1,
  HAND = 3,
  ALONE = 2;
const SECONDS = 90,
  MINUTES = 3; // the clock of the grid runs at double speed
/** Where the cord of each state hangs: longitude, latitude. */
const HANG = {
  'Jammu & Kashmir': [75.4, 34.3],
  'Himachal Pradesh': [77.9, 32.4],
  Punjab: [74.7, 31.6],
  Uttarakhand: [80.2, 30.6],
  Haryana: [75.7, 29.5],
  Delhi: [78.2, 29.0],
  Rajasthan: [73.3, 27.2],
  'Uttar Pradesh': [81.2, 27.4],
};
const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const place = (line) => `the line from ${line.replace(/ \d+$/, '').replace('-', ' to ')}`;
const inside = (ring, [x, y]) => {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) odd = !odd;
  }
  return odd;
};

/** The fullest line, worked out from the guard's own numbers: { full, line, lost } with lost = -1 if nothing has to fail for it. */
export function tight({ flow, limit, after, effect, loss, order }) {
  const n = flow.length,
    k = order.length,
    now = Array.from(flow, (f, l) => {
      let v = f;
      for (let j = 0; j < k; j++) v += effect[l * k + j] * order[j];
      return v;
    });
  let worst = { full: 0, line: 0, lost: -1 };
  for (let l = 0; l < n; l++) {
    if (Math.abs(now[l]) / limit[l] > worst.full) worst = { full: Math.abs(now[l]) / limit[l], line: l, lost: -1 };
    for (let o = 0; o < n; o++) {
      const full = Math.abs(now[l] + loss[l * n + o] * now[o]) / after[l];
      if (o !== l && loss[l * n + o] && full > worst.full) worst = { full, line: l, lost: o };
    }
  }
  return worst;
}

export class Turn {
  /** done({ order, seconds }) when the switches open, or done(null) when the time is over. */
  constructor({ E, G, map, land, day, buses, box, done, leave }) {
    Object.assign(this, {
      E,
      G,
      map,
      land,
      day,
      buses,
      box,
      done,
      left: SECONDS,
      going: false,
      clocked: true,
      dirty: true,
      over: false,
      hot: null,
      held: null,
    });
    this.states = E.states(DAY)
      .filter((s) => HANG[s[0]])
      .map(([name, mw]) => ({ name, mw, share: 0, at: HANG[name] }));
    E.clear(1);
    E.send(1, HAND, day.last, 0);
    this.ai = E.plan(DAY, ALONE);
    this.build(leave);
  }

  build(leave) {
    const { box } = this;
    this.cords = el('div', undefined, 'cords');
    for (const s of this.states) {
      const c = (s.cord = el('div', undefined, 'cord'));
      c.tabIndex = 0;
      c.dataset.name = s.name;
      c.setAttribute('role', 'slider');
      c.setAttribute('aria-label', `Power taken off ${s.name}`);
      c.setAttribute('aria-valuemin', 0);
      c.setAttribute('aria-valuemax', 20);
      s.text = el('b', s.name);
      s.sub = el('small', '');
      s.rope = el('i');
      s.knob = el('em');
      const label = el('span');
      label.append(s.text, s.sub);
      c.append(label, s.rope, s.knob);
      this.cords.append(c);
      c.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        c.setPointerCapture(e.pointerId);
        this.grab(s, e.clientY, e.pointerId);
      });
      c.addEventListener('pointermove', (e) => this.pull(e.clientY, e.pointerId));
      c.addEventListener('pointerup', (e) => this.drop(e.pointerId));
      c.addEventListener('pointercancel', (e) => this.drop(e.pointerId));
      c.addEventListener('pointerenter', () => {
        this.hover = s;
      });
      c.addEventListener('pointerleave', () => {
        this.hover = null;
      });
      c.addEventListener('keydown', (e) => {
        const step = {
          ArrowDown: 0.01,
          ArrowRight: 0.01,
          ArrowUp: -0.01,
          ArrowLeft: -0.01,
          PageDown: 0.05,
          PageUp: -0.05,
        }[e.key];
        if (step === undefined && e.key !== 'Home' && e.key !== 'End') return;
        e.preventDefault();
        this.start();
        this.give(s, e.key === 'Home' ? 0 : e.key === 'End' ? PLACE : s.share + step);
      });
    }
    this.panel = el('div', undefined, 'panel');
    this.gauge = el('div', undefined, 'gauge');
    this.gauge.setAttribute('aria-hidden', 'true');
    this.fill = el('i');
    this.gauge.append(this.fill, el('span', '100%'));
    this.verdict = el('p', '', 'verdict');
    this.verdict.setAttribute('role', 'status');
    this.sum = el('p', '', 'dim');
    this.open = hold('Hold to open the switches', () => this.finish(true));
    this.open.disabled = true;
    const quit = el('button', 'Leave');
    quit.type = 'button';
    quit.onclick = () => {
      this.over = true;
      leave();
    };
    const row = el('div', undefined, 'row');
    row.append(this.open, quit);
    this.panel.append(this.verdict, this.gauge, this.sum, row);
    this.panel.hidden = true;
    box.replaceChildren(this.cords, this.panel);
  }

  /** The visitor has read the card. */
  ready() {
    document.querySelector('#card').replaceChildren(); // whoever pulls at once has understood it
    if (this.panel.hidden) this.cords.querySelector('.cord')?.focus({ preventScroll: true });
    this.panel.hidden = false;
  }
  /** The clock begins with the first pull. */
  start() {
    this.ready();
    if (!this.going) {
      this.going = true;
      this.begun = performance.now();
    }
  }
  /** One finger, one state: a second finger has to wait. */
  grab(s, y, finger) {
    if (this.over || this.held) return;
    this.start();
    this.held = { s, y, finger, share: s.share, tick: 0 };
    s.cord.classList.add('held');
    feel('press');
  }
  pull(y, finger) {
    const h = this.held;
    if (!h || h.finger !== finger) return;
    const want = h.share + ((y - h.y) / PULL) * PLACE;
    h.s.slack = want > PLACE ? Math.min(16, ((want - PLACE) / PLACE) * PULL * 0.2) : 0; // the end of the cord
    this.give(h.s, want);
    const tick = Math.round(h.s.share * 100);
    if (tick !== h.tick) {
      h.tick = tick;
      feel('tick');
    }
  }
  drop(finger) {
    const h = this.held;
    if (!h || h.finger !== finger) return;
    this.held = null;
    h.s.slack = 0;
    h.s.cord.classList.remove('held');
    this.dirty = true;
  }
  give(s, share) {
    const to = Math.min(PLACE, Math.max(0, share));
    if (Math.abs(to - s.share) < 1e-4 && !s.slack) return;
    s.share = to;
    this.dirty = true;
  }
  /** The state under a point of the map, for a finger that lands beside a cord. */
  under(point) {
    return this.states.find((s) => (this.land[s.name] ?? []).some((ring) => inside(ring, point))) ?? null;
  }

  think() {
    const { E, G, states } = this;
    this.dirty = false;
    const plan = (this.plan = E.hand(
        DAY,
        states.map((s) => [s.name, s.share]),
      )),
      facts = (this.facts = E.facts(DAY, HAND, plan)),
      verdict = G.check(facts),
      worst = (this.worst = tight(facts));
    const was = this.ok;
    this.ok = verdict[0] === VERDICT.ok && new Desk(G).send(facts).sent;
    /* the desk counts whole percents, as it does for the AI */ if (this.ok && !was && this.going) feel('yes');
    this.moment = E.moment(DAY, 1, this.day.last);
    this.map.show(1, this.moment.served, this.moment.full);
    this.map.sides[1].planned = true;
    const line = place(plan.lines[worst.line]),
      lost = worst.lost >= 0 ? place(plan.lines[worst.lost]) : '',
      full = Math.round(worst.full * 100),
      same = lost === line;
    this.hot =
      worst.full <= 1.0005
        ? null
        : {
            line: this.day.ties[plan.ties[worst.line]].line,
            lost: worst.lost >= 0 ? this.day.ties[plan.ties[worst.lost]].line : -1,
            text: `${full}%`,
          };
    this.verdict.textContent =
      verdict[0] === VERDICT.cap || (verdict[0] === VERDICT.ok && !this.ok)
        ? `The guard says no: more than ${CAP}% of the north would be off.`
        : this.ok
          ? 'The guard says yes. The grid holds, whichever one line fails.'
          : `The guard says no: ${line} would be at ${full}%${lost ? ` if ${same ? 'its twin' : lost} fails` : ''}.`;
    this.verdict.className = `verdict ${this.ok ? 'yes' : 'no'}`;
    this.fill.style.transform = `scaleX(${Math.min(1, worst.full / 2.2)})`;
    this.gauge.className = `gauge ${worst.full <= 1.0005 ? 'yes' : 'no'}`;
    this.sum.textContent =
      plan.mw < 1
        ? 'Nothing is off yet.'
        : `${count(plan.mw)} MW off, ${(plan.share * 100).toFixed(1)}% of the north. ${words(this.moment.dark)} people in the dark by turns.`;
    this.open.disabled = !this.ok;
    for (const s of states) {
      const mw = count(s.share * s.mw),
        pct = Math.round(s.share * 100);
      s.sub.textContent = s.share ? `${mw} MW` : `uses ${count(s.mw)} MW`;
      s.cord.setAttribute('aria-valuenow', pct);
      s.cord.setAttribute('aria-valuetext', `${pct}%, ${mw} megawatts`);
      s.cord.classList.toggle('on', s.share > 0);
    }
  }
  /** Every picture. Returns the text of the clock. */
  step(dt, pane) {
    if (this.over) return '';
    if (this.going && this.clocked) {
      this.left -= dt;
      if (this.left <= 0) {
        this.finish(false);
        return '';
      }
    }
    if (this.dirty) this.think();
    for (const s of this.states) {
      const [x, y] = this.map.place(s.at[0], s.at[1], pane),
        pulled = (s.share / PLACE) * PULL + (s.slack ?? 0);
      s.cord.style.transform = `translate(${Math.min(innerWidth - 58, Math.max(58, x))}px, ${y}px)`;
      s.rope.style.height = `${10 + pulled}px`;
      s.knob.style.transform = `translateY(${pulled}px)`;
    }
    if (!this.clocked) return 'no clock';
    const left = Math.ceil((this.left / SECONDS) * MINUTES * 60);
    return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  }
  finish(ok) {
    if (this.over) return;
    this.over = true;
    if (ok) {
      if (this.dirty) this.think();
      if (!this.ok) {
        this.over = false;
        return;
      }
    }
    this.done(
      ok
        ? {
            plan: this.plan,
            ai: this.ai,
            seconds: Math.max(1, Math.round((performance.now() - this.begun) / 1000)),
            clocked: this.clocked,
          }
        : { plan: this.plan, ai: this.ai, late: true },
    );
  }
  /** On top of the map: the state under the finger, the line that would fail, the one that has to be lost for that. */
  paint(c, at, seconds) {
    const s = this.held?.s ?? this.hover;
    if (s) {
      c.beginPath();
      for (const ring of this.land[s.name] ?? [])
        ring.forEach((p, i) => {
          const [x, y] = at(p);
          i ? c.lineTo(x, y) : c.moveTo(x, y);
        });
      c.fillStyle = 'rgba(146, 230, 180, .07)';
      c.fill();
      c.strokeStyle = 'rgba(146, 230, 180, .7)';
      c.lineWidth = 1.5;
      c.setLineDash([]);
      c.stroke();
    }
    if (!this.hot) return;
    const draw = (l, style, wide, dash) => {
        const way = this.map.way(l).map(at);
        c.strokeStyle = style;
        c.lineWidth = wide;
        c.setLineDash(dash);
        c.beginPath();
        way.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
        c.stroke();
        return way[way.length >> 1];
      };
    c.lineCap = 'round';
    if (this.hot.lost >= 0 && this.hot.lost !== this.hot.line) {
      const [x, y] = draw(this.hot.lost, 'rgba(241, 234, 217, .75)', 2, [4, 6]);
      c.setLineDash([]);
      c.beginPath();
      c.moveTo(x - 6, y - 6);
      c.lineTo(x + 6, y + 6);
      c.moveTo(x + 6, y - 6);
      c.lineTo(x - 6, y + 6);
      c.stroke();
    }
    const [x, y] = draw(this.hot.line, `rgba(255, 110, 60, ${0.75 + 0.25 * Math.sin(seconds * 4)})`, 5, []);
    c.font = '700 17px "Anek Latin Variable", sans-serif';
    c.lineWidth = 5;
    c.strokeStyle = 'rgba(8, 12, 10, .9)';
    c.strokeText(this.hot.text, x + 10, y + 5);
    c.fillStyle = '#ff9a76';
    c.fillText(this.hot.text, x + 10, y + 5);
  }
}
