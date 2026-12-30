// The page: two sides of the same day. Left what happened, right the same grid with the AI. The engine is asked again for every picture.
import { engine } from './engine.js';
import { Desk, guard } from './desk.js';
import { guardPage } from './guard-page.js';
import { NightMap } from './map.js';
import { forecast, report, rings, spots } from './now.js';
import { LONG, REAL, StormRun, paint, split as shares } from './storm.js';
import { DAYS, clock, count, people, say, words } from './story.js';

const $ = (q) => document.querySelector(q), el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const phone = matchMedia('(max-width: 760px)'), calm = matchMedia('(prefers-reduced-motion: reduce)'), HOME = { x: 74.6, y: 22.9, far: 60, tilt: 0.28 }, STEP = 10;
const file = async (f, how) => { const r = await fetch(`./${f}`); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r[how](); };
let E, G, map, grid, towns, run = null, share = 0.5, focus = null, line = null, storms = null, wind = null;

// ---- one day
function open(d, mode) {
  const day = E.day(d);
  E.clear(0); E.clear(1); line = null;
  run = { d, mode, day, t: day.start, far: day.start, playing: true, ended: false, hold: 0, orders: [], next: 0, desk: new Desk(G, mode === 'switch' ? 2 : 1), no: false, declined: false, stopped: false, dirty: true };
  run.events = [...DAYS[d].news.map(([t, title, text]) => ({ t, go: () => card(title, text) })), { t: day.first, go: first }, { t: day.last, go: last }, { t: day.trip, go: trip }];
  document.body.dataset.state = 'run'; document.body.classList.remove('ended', 'lost');
  $('#title').textContent = `Blackout, ${DAYS[d].name}`; $('.left strong').textContent = 'What happened'; $('#clock span').textContent = 'Indian time'; $('.right strong').textContent = mode === 'switch' ? 'AI at the switch' : 'AI as adviser'; $('#stop').hidden = mode !== 'switch'; $('#stop').disabled = false; $('#find').value = ''; focus = null;
  map.lines(day.lines, day.ties.map((t) => t.line)); card(); curves(); split(phone.matches ? 0.42 : 0.5); fly(calm.matches ? 0 : 2.4); button(); labels(true);
}
// ---- a storm of your own
/** Today's lines on the map instead of those of 2012. */
function today() { const pairs = E.today(); map.lines(pairs, pairs.filter((_, i) => i % 2).map((_, i) => i)); return pairs.length / 2; }
function empty() { // today's grid, whole
  run = null; focus = null; line = null; wind = null; document.body.dataset.state = 'draw'; document.body.classList.remove('ended', 'lost'); $('#title').textContent = 'The grid of 21 May 2026';
  const all = { served: new Float32Array(map.n).fill(1), full: new Float32Array(today()).fill(0.3) }; for (const s of [0, 1]) { map.show(s, all.served, all.full); map.sides[s].planned = false; }
  split(0); map.look(phone.matches ? { x: 82.3, y: 17, far: 80, tilt: 0.15 } : { x: 84.5, y: 22.4, far: 56, tilt: 0.2 }, calm.matches ? 0 : 1.6);
}
async function now() {
  empty(); const row = el('div', undefined, 'row'), back = el('button', 'Back to the start'), again = el('button', 'Draw your own storm', 'yes'), list = spots(towns), mine = (wind = { list }); back.onclick = home; again.onclick = drawing; row.append(again, back);
  card('India now', 'Asking for the wind forecast.', row);
  try { mine.f = await forecast(list); const w = E.wind(list.map((t, i) => [t[2], t[3], mine.f.gusts[i]])); if (wind !== mine) return; const [title, text, dim] = report(list, mine.f, w); card(title, text, el('p', dim, 'dim'), row); }
  catch (e) { console.warn(e); if (wind === mine) card('No forecast at the moment', 'The weather service does not answer. Everything else works without it.', row); }
}
function drawing() {
  empty(); line = []; labels(true);
  const row = el('div', undefined, 'real'), back = el('button', 'Back'); storms ??= file('storms.json', 'json');
  const mine = line; // a slow answer must not replace what was opened in the meantime
  for (const [name, year] of REAL) { const b = el('button', `${name} ${year}`); b.onclick = async () => { const s = (await storms.catch(() => { storms = null; return []; })).find((x) => x.name === name && x.year === year); if (s && line === mine) storm({ points: s.points }, name); }; row.append(b); }
  back.onclick = home; row.append(back);
  card('Draw a line across India', 'A cyclone will follow it: as strong as Fani was at the coast in 2019, and it does not get weaker over land. Or take a real one:', row);
}
function storm(way, name = null) {
  line = null; wind = null; focus = null; today(); run = new StormRun(E, G, way, name, 1 + Math.floor(Math.random() * 1e6)); if (!run.steps) return drawing();
  run.t = 0; run.dirty = true; run.served = [];
  document.body.dataset.state = 'run'; document.body.classList.remove('ended', 'lost'); $('#title').textContent = name ? `Cyclone ${name}, today’s grid` : 'Your storm, today’s grid'; $('.left strong').textContent = 'Nobody at the switch'; $('.right strong').textContent = 'AI at the switch'; $('#clock span').textContent = 'after the start'; $('#stop').hidden = false; $('#stop').disabled = false; $('#find').value = '';
  card(); $('#line').innerHTML = '<path class="mark" d="M0,58H1000"/><path class="a"/><path class="b"/><path class="now"/>'; split(phone.matches ? 0.42 : 0.46); fly(calm.matches ? 0 : 1.2); button();
}
function stormStep(dt) {
  const before = Math.floor(run.t); if (run.playing) { run.t = Math.min(run.steps - 1, run.t + dt * (run.steps / 32)); for (let k = 0; k < 4 && run.done <= run.t; k++) run.next(); run.t = Math.min(run.t, run.done - 0.01); } // a slow phone gets a slower storm, not a wrong one
  const at = Math.max(0, Math.min(run.done - 1, Math.floor(run.t))); if (run.done && (run.dirty || at !== before || at === 0)) stormShow(at);
  if (run.playing && run.done >= run.steps && run.t >= run.steps - 1.02) stormEnd();
}
function stormShow(at) {
  run.dirty = false; run.at = at; $('#clock b').textContent = run.time(at);
  [$('.left'), $('.right')].forEach((box, s) => {
    const f = run.frame(s, at); map.show(s, f.served, f.full); map.sides[s].planned = false; run.served[s] = f.served;
    const [n, unit, own] = focus ? people(inPlace(f.served)) : shares(run.people[s][at]); box.children[1].textContent = n; box.children[2].textContent = own ? `${unit}\n${own}` : unit;
  });
  const top = Math.max(5e6, ...run.people[0].map((p) => p[0]), ...run.people[1].map((p) => p[0])), x = (k) => (((k + 1) / run.steps) * 1000).toFixed(1), path = (s) => 'M0,58' + run.people[s].map((p, k) => (k % 2 ? '' : `L${x(k)},${(58 - (54 * p[0]) / top).toFixed(1)}`)).join('');
  $('#line .a').setAttribute('d', path(0)); $('#line .b').setAttribute('d', path(1)); $('#line .now').setAttribute('d', `M${x(at)},2V58`);
  if (!run.ended && run.playing && run.last && at - (run.noted ?? -99) >= 14 && run.last.step !== run.told) { run.noted = at; run.told = run.last.step; card(...run.note()); }
}
function stormEnd() {
  run.ended = true; run.playing = false; const how = run.verdict(), at = how.step, small = phone.matches, [title, text, dim] = run.end(how), row = el('div', undefined, 'row'), add = (t, go, cls) => { const b = el('button', t, cls); b.onclick = go; row.append(b); };
  document.body.classList.add('ended'); $('#stop').hidden = true; add('Draw another', drawing, 'yes'); add('Back to the start', home);
  if (small) { const more = el('details'); more.append(el('summary', 'What this shows, and what it leaves out'), el('p', text), el('p', dim, 'dim')); card(title, undefined, row, more); } else card(title, undefined, el('p', text), el('p', dim, 'dim'), row);
  run.t = at; stormShow(at); button();
}
function home() {
  run = null; focus = null; line = null; wind = null; document.body.dataset.state = 'intro'; document.body.classList.remove('ended', 'lost');
  map.sides[1].full = null; map.sides[1].planned = false; map.show(1, new Float64Array(map.n).fill(1)); split(0); fly(calm.matches ? 0 : 2);
}
function fly(seconds) {
  const small = phone.matches;
  if (run?.kind === 'storm' && !focus) { const xs = run.path.map((p) => p[0]), ys = run.path.map((p) => p[1]), mid = (a) => (Math.min(...a) + Math.max(...a)) / 2; return map.look({ x: cap(mid(xs), 76, 86), y: cap(mid(ys), 16, 26), far: small ? 50 : 46, tilt: 0.3 }, seconds); }
  if (!run) return map.look(small ? { x: 82.3, y: 9.5, far: 92, tilt: 0.2 } : HOME, seconds);
  const v = focus ? { x: focus.x, y: focus.y, far: focus.far, tilt: 0.55 } : DAYS[run.d].view;
  map.look(v, seconds);
}

function first() {
  const { d, day, mode } = run, p = (run.first = E.plan(d, 0));
  if (mode === 'advice') ask(0, p, say.ask(p, day)); else order(0, p, say.own(p, day));
}
/** The adviser: a human says yes, then the guard checks it as well, and then somebody has to make the phone calls. */
function ask(k, p, text) {
  const { d, day, desk } = run, row = el('div', undefined, 'row'), yes = el('button', 'Approve', 'yes'), no = el('button', 'Do nothing'), on = () => { run.asking = false; run.playing = true; card(); curves(); button(); };
  yes.onclick = () => { const r = desk.send(E.facts(d, k, p), true); if (r.sent) { E.send(1, k, k ? day.last : day.first, 30); run.orders.push(k); } on(); if (!r.sent) card(...say.refused(false)); else if (k) { card(...say.phone(day)); wait(3); } };
  no.onclick = () => { if (k) run.declined = true; else run.no = true; on(); };
  row.append(yes, no); run.asking = true; run.playing = false; card(...text, cuts(p), row); button(); yes.focus({ preventScroll: true });
}
function last() {
  const { d, day, mode, orders } = run; if (!orders.includes(0)) { if (run.stopped) card(...say.refused(true)); return; }
  const p = E.plan(d, 1); if (Math.max(...p.before) <= 1) return; // the first cut is still enough
  run.last = p;
  if (mode === 'advice') ask(1, p, say.late(p, day)); else order(1, p, say.more(p, day));
}
/** The AI's own order: the guard works it out again, and only its yes opens the switches. */
function order(k, p, text) {
  const { d, day, desk, orders } = run, r = desk.send(E.facts(d, k, p));
  if (!r.sent) { card(...say.refused(run.stopped)); return; }
  E.send(1, k, k ? day.last : day.first, 0); orders.push(k); curves();
  const list = el('ul', undefined, 'checks');
  for (const line of ['Readings are fresh', 'You gave the AI the switch', 'Every line between the regions stays inside its limit, also if any other one fails', `${r.off}% is off in all, the most it may do is 10%`]) list.append(el('li', line));
  card(...text, cuts(p), list, el('p', `The guard said yes in ${r.ms} ms.`, 'ms')); wait(5);
}
function trip() { const ok = E.holds(run.d, 1); run.ok = ok; run.seen = E.seen(run.d, 1); card(...say.trip(ok, run.seen, run.day, run.d, run.mode)); }
function end() {
  const { d, day, mode, ok, no, declined, stopped } = run, small = phone.matches, [a, b] = run.peaks = [0, 1].map((s) => Math.max(...run.curve[s])), where = focus ? ` in ${focus.name}` : '';
  run.ended = true; run.playing = false; run.far = day.start + day.hours * 60; run.t = day.start + STEP * (run.curve[0].indexOf(a) + 1); run.dirty = true; $('#stop').hidden = true;
  document.body.classList.add('ended'); document.body.classList.toggle('lost', !ok && b > a / 2);
  const title = no ? 'You did nothing' : declined && !ok ? 'You said no' : stopped && !ok ? 'You took the switch back' : !ok ? 'The advice came too late' : a < 5e4 ? `The lights stayed on${where}` : `${words(b)} without power${where}, instead of ${words(a)}`;
  const about = say.end({ ...run, small }).map((t, i) => el('p', t, i ? 'dim' : undefined)), row = el('div', undefined, 'row'), add = (text, go, cls) => { const b = el('button', text, cls); b.onclick = go; row.append(b); };
  if (d === 0) add('The next day', () => open(1, 'advice'), 'yes'); else if (!ok) add('Give the AI the switch', () => open(1, 'switch'), 'yes'); else add('Can you trick the guard?', trick, 'yes');
  add('Back to the start', home);
  if (small) { const more = el('details'); more.append(el('summary', 'What this shows, and what it leaves out'), ...about); card(title, undefined, row, more); } else card(title, undefined, ...about, row);
  fly(small ? 1.2 : 0); button();
}

function card(title, text, ...rest) { const c = $('#card'); c.replaceChildren(); if (title) { c.append(el('h2', title)); if (text) c.append(el('p', text)); c.append(...rest); } }
function cuts(p) { const ul = el('ul', undefined, 'cuts'); for (const [state, mw] of p.states.filter((s) => s[1] > 20).slice(0, 4)) { const li = el('li'); li.append(el('b', count(mw)), `MW in ${state}`); ul.append(li); } return ul; }
/** Stop for a moment, so that the card can be read. A tap or Play goes on at once. */
function wait(seconds) { run.hold = seconds; button(); }
const button = () => { $('#play').textContent = run.ended ? 'Again' : run.playing && !run.hold ? 'Pause' : 'Play'; };

// ---- people
/** People without power on one side, in the place that is looked at. */
function dark(side, minute) {
  const m = E.moment(run.d, side, minute); return focus ? inPlace(m.served) : m.dark;
}
function inPlace(served) {
  return focus.town ? focus.people * (1 - focus.fed.reduce((s, [i, k]) => s + k * served[i], 0)) : grid.buses.reduce((s, b, i) => (b[4] === focus.name ? s + b[5] * (1 - served[i]) : s), 0);
}
function curves() {
  const { day } = run, n = (day.hours * 60) / STEP; run.curve = [0, 1].map((s) => Array.from({ length: n }, (_, k) => dark(s, day.start + STEP * (k + 1)))); run.dirty = true;
  const top = Math.max(1, ...run.curve[0], ...run.curve[1]), path = (c) => 'M0,58' + c.map((v, k) => `L${((k + 1) / n) * 1000},${(58 - (54 * v) / top).toFixed(1)}`).join(''), mark = (t) => { const x = ((t - day.start) / (day.hours * 60)) * 1000; return `<path class="mark" d="M${x},14V58"/>`; };
  $('#line').innerHTML = `<clipPath id="until"><rect x="0" y="-4" height="70" width="0"/></clipPath><path class="mark" d="M0,58H1000"/>${mark(day.first)}${mark(day.trip)}<g clip-path="url(#until)"><path class="a" d="${path(run.curve[0])}"/><path class="b" d="${path(run.curve[1])}"/></g><path class="now" d="M0,2V58"/>`;
}

// ---- every picture
function step(dt) {
  const { day } = run, stop = day.start + day.hours * 60;
  if (run.hold) { run.hold = Math.max(0, run.hold - dt); if (!run.hold) button(); }
  else if (run.playing) {
    const t = run.t, speed = t < day.first - 20 ? (day.first - day.start) / 5 : t < day.trip ? 9 : t < day.trip + 25 ? 12 : 130, to = Math.min(stop, t + speed * dt), e = run.events[run.next];
    if (e && e.t <= to) { run.t = e.t; run.next++; run.far = Math.max(run.far, run.t); e.go(); } else run.t = to; // one event at a time, also after a long pause of the browser
    run.far = Math.max(run.far, run.t); run.dirty = true; if (run.t >= stop) end();
  }
  if (!run.dirty) return; run.dirty = false;
  $('#clock b').textContent = clock(run.t);
  [$('.left'), $('.right')].forEach((box, s) => {
    const m = E.moment(run.d, s, run.t); map.show(s, m.served, m.full); map.sides[s].planned = s === 1 && (run.ok || run.t < day.trip); run.served ??= []; run.served[s] = m.served.slice();
    const [n, unit] = people(run.ended ? run.peaks[s] : dark(s, run.t)); box.children[1].textContent = n; box.children[2].textContent = run.ended ? unit.replace('without power', 'at the worst moment') : unit;
  });
  const x = ((run.t - day.start) / (day.hours * 60)) * 1000; $('#until rect').setAttribute('width', run.ended ? 1000 : x); $('#line .now').setAttribute('d', `M${x},2V58`);
}
const pool = [];
let looked = 0;
function labels(now) {
  if (wind) { for (const p of pool) p.hidden = true; return; }
  if ((!run && !line) || (!now && performance.now() - looked < (map.from ? 0 : 120))) return; looked = performance.now();
  const taken = [...document.querySelectorAll('header, #clock, .score, #card, #play, #stop')].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }).filter((r) => r[2] > r[0]), most = phone.matches ? 6 : 13; let k = 0;
  for (const pane of map.panes) {
    let shown = 0; const list = focus?.town ? [focus.town, ...towns] : towns;
    for (const t of list) {
      if (shown >= most) break;
      const [x, y, ok] = map.place(t[2], t[3], pane), W = innerWidth, H = innerHeight, wide = t[0].length * 8 + 14; if (!ok || x < pane.x * W + 6 || x + wide > (pane.x + pane.w) * W || y < pane.y * H + 10 || y > (pane.y + pane.h) * H - 8) continue;
      const box = [x, y - 11, x + wide, y + 11]; if (taken.some((b) => b[0] < box[2] + 14 && b[2] > box[0] - 14 && b[1] < box[3] + 7 && b[3] > box[1] - 7)) continue;
      const span = (pool[k] ??= $('#labels').appendChild(el('span'))), power = run?.served?.[pane.side] ? t[5].reduce((s, [i, q]) => s + q * run.served[pane.side][i], 0) : 1; k++; shown++; taken.push(box);
      span.hidden = false; if (span.textContent !== t[0]) span.textContent = t[0]; span.style.transform = `translate(${x + 8}px, ${y - 12}px)`; span.className = power < 0.5 ? 'off' : t === focus?.town ? 'you' : '';
    }
  }
  for (; k < pool.length; k++) pool[k].hidden = true;
}
let before = performance.now(), drawn = false;
function loop(now) {
  const dt = Math.min(0.1, (now - before) / 1000); before = now;
  if (run) run.kind === 'storm' ? stormStep(dt) : step(dt);
  map.draw(calm.matches ? 0 : now / 1000, dt); const windy = run?.kind === 'storm' && run.done; if (wind?.f) { rings($('#over'), map, map.panes[0], wind.list, wind.f); drawn = true; } else if (windy || line || drawn) { paint($('#over'), map, map.panes, { line, run: windy ? run : null, step: Math.min(run?.t ?? 0, (run?.done ?? 1) - 1), seconds: calm.matches ? 0 : now / 1000 }); drawn = windy || line; } labels(); requestAnimationFrame(loop);
}

// ---- controls
function split(v) {
  share = v; const small = phone.matches, d = $('#divider');
  map.panes = !run ? [{ side: 1, x: 0, y: 0, w: 1, h: 1 }] : small ? [{ side: 0, x: 0, y: 0, w: 1, h: v, up: -0.2 }, { side: 1, x: 0, y: v, w: 1, h: 1 - v, up: 0.24 }] : [{ side: 0, x: 0, y: 0, w: v, h: 1 }, { side: 1, x: v, y: 0, w: 1 - v, h: 1, aside: run.kind === 'storm' && innerWidth > 1000 ? -0.3 : 0 }];
  d.style.left = small ? '' : `${v * 100}%`; d.style.top = small ? `${v * 100}%` : ''; d.setAttribute('aria-valuenow', Math.round(v * 100));
}
const drag = (node, go) => { node.addEventListener('pointerdown', (e) => { node.setPointerCapture(e.pointerId); go(e); }); node.addEventListener('pointermove', (e) => { if (node.hasPointerCapture(e.pointerId)) go(e); }); };
const cap = (v, a, b) => Math.min(b, Math.max(a, v));
drag($('#divider'), (e) => split(cap(phone.matches ? e.clientY / innerHeight : e.clientX / innerWidth, 0.12, 0.88)));
$('#divider').addEventListener('keydown', (e) => { const k = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (k) { e.preventDefault(); split(cap(share + k * 0.04, 0.12, 0.88)); } });
/** Back in time, or anywhere once the day is over. What has not happened yet cannot be skipped. */
function seek(t) {
  if (run.kind === 'storm') { run.t = cap(t, 0, run.done - 1); run.playing = false; run.dirty = true; return button(); }
  if (run.asking) return; run.t = cap(t, run.day.start, run.far); run.hold = 0; run.dirty = true; button(); }
drag($('#line'), (e) => { const r = $('#line').getBoundingClientRect(); const q = (e.clientX - r.left) / r.width; seek(run.kind === 'storm' ? q * run.steps : run.day.start + q * run.day.hours * 60); });
$('#line').addEventListener('keydown', (e) => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); seek(run.t + k * (run.kind === 'storm' ? 2 : 20)); } });
function play() { if (run.asking) return; if (run.ended) return run.kind === 'storm' ? storm(run.way, run.name) : open(run.d, run.mode); if (run.hold) { run.hold = 0; run.playing = true; } else run.playing = !run.playing; button(); }
$('#play').onclick = play;
$('#card').addEventListener('click', (e) => { if (run?.hold && !e.target.closest('button')) play(); });
addEventListener('keydown', (e) => { if (e.key === ' ' && run && !e.target.closest('button, input, dialog')) { e.preventDefault(); play(); } });
$('#stop').onclick = () => { run.desk.stop(); run.stopped = true; $('#stop').disabled = true; if (run.kind === 'storm') card('You took the switch back', 'From now on the AI only watches.'); else if (run.hold) play(); };
function trick() { E.plan(1, 0); const p = E.plan(1, 1); if (run?.kind !== 'storm' && run?.d === 1 && run.mode === 'advice') curves(); guardPage($('#guard'), { ...G, facts: { ...E.facts(1, 1, p), lines: p.lines, mw: p.mw } }); }
$('#trick').onclick = trick; $('#draw').onclick = drawing; $('#now').onclick = now;
{ // the finger on the map
  const c = $('#map'), at = (e) => map.under(e.clientX, e.clientY, map.panes[0]); let on = false;
  c.addEventListener('pointerdown', (e) => { if (document.body.dataset.state !== 'draw' || !line) return; on = true; c.setPointerCapture(e.pointerId); line = [at(e)]; });
  c.addEventListener('pointermove', (e) => { if (!on) return; const p = at(e), q = line.at(-1); if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.12) line.push(p); });
  c.addEventListener('pointerup', () => { if (!on) return; on = false; let far = 0; for (let i = 1; i < line.length; i++) far += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); if (far > LONG) storm({ line }); else line = []; });
  c.addEventListener('pointercancel', () => { on = false; if (line) line = []; });
}
$("#how").onclick = async () => (await import("./about.js")).about($("#about"));
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
for (const b of document.querySelectorAll('[data-day]')) b.onclick = () => { if (E) open(+b.dataset.day, 'advice'); };
$('#find').addEventListener('change', () => {
  const want = $('#find').value.trim().toLowerCase(), t = towns.find((x) => `${x[0]}, ${x[1]}`.toLowerCase() === want) ?? towns.find((x) => x[0].toLowerCase() === want), state = [...new Set(grid.buses.map((b) => b[4]))].find((s) => s.toLowerCase() === want);
  if (state) { const at = grid.buses.filter((b) => b[4] === state), mid = (k) => (Math.min(...at.map((b) => b[k])) + Math.max(...at.map((b) => b[k]))) / 2, size = Math.max(...[2, 3].map((k) => Math.max(...at.map((b) => b[k])) - Math.min(...at.map((b) => b[k])))); focus = { name: state, x: mid(2), y: mid(3) - 0.2, far: cap(size * 2.6, 6, 30) }; }
  else focus = t ? { name: t[0], town: t, people: t[4], fed: t[5], x: t[2], y: t[3] - 0.1, far: 5 } : null;
  fly(calm.matches ? 0 : 1.6); if (run.kind === 'storm') run.dirty = true; else { curves(); if (run.ended) end(); } if (t || state) $('#find').blur();
});
let small = phone.matches;
addEventListener('resize', () => { if (!map) return; if (small !== phone.matches) { small = phone.matches; split(run ? (small ? 0.42 : 0.5) : 0); if (run?.ended) run.kind === 'storm' ? stormEnd() : end(); } fly(0); labels(true); });

// ---- start
try {
  $('#wait').textContent = 'Loading the grid';
  const [code, india, july, land, lights, places, g] = await Promise.all([file('engine.wasm', 'arrayBuffer'), file('india.json', 'arrayBuffer'), file('july.json', 'arrayBuffer'), file('map/land.json', 'json'), file('map/lights.bin', 'arrayBuffer'), file('map/places.json', 'json'), guard(fetch('./guard.wasm'))]);
  grid = JSON.parse(new TextDecoder().decode(new Uint8Array(india))); G = g; towns = places.map((t) => { const all = t[5].reduce((s, [, k]) => s + k, 0); return [...t.slice(0, 5), t[5].map(([i, k]) => [i, k / all])]; }); // the shares of the places that feed a town, together one
  map = new NightMap($('#map'), { lights: new Uint8Array(lights), land, buses: grid.buses }); E = await engine([code, india, july]);
  $('#towns').append(...[...new Set(grid.buses.map((b) => b[4]))].sort().map((s) => new Option(s)), ...towns.slice(0, 600).map((t) => new Option(`${t[0]}, ${t[1]}`)));
  split(0); fly(0); requestAnimationFrame(loop); $('#wait').textContent = '';
  // for tests and for the film: open a day, or go straight to its end
  window.hand = { open, storm, get run() { return run; }, skip() { while (run && !run.ended && !run.asking) { if (run.kind === 'storm') { while (run.done < run.steps) run.next(); run.t = run.steps - 1; stormEnd(); break; } run.hold = 0; run.playing = true; step(0.05); } } };
} catch (e) { console.error(e); $('#wait').textContent = `This page could not start: ${e.message}`; }
