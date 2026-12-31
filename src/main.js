// The page: two sides of the same day. Left what happened, right the same grid with the AI. The engine is asked again for every picture.
import { engine } from './engine.js';
import { Desk, guard } from './desk.js';
import { get } from './get.js';
import { guardPage } from './guard-page.js';
import { labels } from './labels.js';
import { NightMap } from './map.js';
import { Free } from './free.js';
import { read } from './link.js';
import { draw, icon } from './icons.js';
import { forecast, report, Breeze, rings, spots } from './now.js';
import { Opening } from './opening.js';
import { $, calm, cap, card, el, overlay, phone, row, side, desk } from './page.js';
import { Lever, hold } from './press.js';
import { sheet } from './sheet.js';
import { feel, sound } from './sound.js';
import { Feed } from './feed.js';
import { Spot } from './spot.js';
import { LONG, REAL, StormRun, paint, split as shares } from './storm.js';
import { DAYS, clock, count, people, say, words } from './story.js';
import { Turn } from './turn.js';
import { Ways } from './way.js';

const HOME = { x: 82.6, y: 22.4, far: 70 },
  HOME_PHONE = { x: 82.3, y: 21.4, far: 78 },
  WHOLE = { x: 82.6, y: 22.4, far: 70 },
  STEP = 10; // minutes from one point of the curve to the next
const LATER = 1,
  ALONE = 2,
  HAND = 3; // the orders the engine keeps: 0 the first, then these
const file = (f, how) => get(`./${f}`, how);
let E,
  G,
  map,
  grid,
  land,
  towns,
  ways,
  spot,
  lever,
  big = null; // what is loaded once
let play_ = null, // free play, made at its first use
  slide = null; // the line between the sides, when it moves by itself
let run = null,
  turn = null,
  opening = null,
  share = 0.5,
  feed = null, // the way of the power to that town
  focus = null,
  line = null,
  bent = null,
  wind = null,
  storms = null,
  free = false,
  start = null,
  townAt = null,
  taken = false,
  let_go = 0,
  files = null; // the engine's files once more, for free play
let visit = 0, // counts up with every screen, so that a slow answer never replaces a newer choice
  touched = 0, // counts the times somebody took the line between the sides
  loading = null,
  began = '', // the screen on which the finger went down
  quiet = 0;
addEventListener('pointerdown', () => (began = document.body.dataset.state), true);
/** One line on the start page, for a moment. */
function hint(text = '', seconds = 0) {
  clearTimeout(quiet);
  $('#wait').textContent = text;
  if (seconds) quiet = setTimeout(hint, seconds * 1000);
}
/** Hours under the curve: [place from 0 to 1, text]. Only the desk of a computer shows them. */
const axis = (marks) => {
  const key = marks.join();
  if (axis.key === key) return;
  axis.key = key;
  $('#axis').replaceChildren(
    ...marks.map(([q, text]) => {
      const s = el('span', text);
      s.style.left = `${q * 100}%`;
      return s;
    }),
  );
};
/** The bar on the left shows where you are. */
const mark = (at = run?.mode === 'you' ? '#mine' : run ? (run.kind ? '#break' : '[data-day]') : document.body.dataset.state === 'intro' ? '#home' : '#now') => {
  for (const b of document.querySelectorAll('#rail button')) b.dataset.go === at ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
};
const state = (name) => {
  visit++;
  slide = null;
  document.body.dataset.state = name;
  document.body.dataset.kind = run?.kind ?? 'july';
  document.body.classList.remove('ended', 'lost', 'low', 'empty', 'told', 'scene', 'asking');
  if (run?.kind !== 'free') play_?.leave();
  if (run?.kind !== 'free') document.body.classList.remove('armed');
  spot?.close();
  feed?.set(focus?.town, !run?.kind);
  mark();
  if (lever) lever.at();
  versus(name === 'intro');
  $('#legend .kept').hidden = $('#legend .lost').hidden = true;
  $('#legend .kept').textContent = run?.kind === 'free' ? 'Lit thanks to the AI' : 'Lit in our simulation with the AI';
  document.body.classList.remove('local');
  // in free play the curve is a picture, elsewhere it moves the time
  $('#line').setAttribute('role', run?.kind === 'free' ? 'img' : 'slider');
  $('#line').setAttribute('aria-label', run?.kind === 'free' ? 'People without power over time, without and with the AI' : 'Time of the day');
  $('#line').tabIndex = run?.kind === 'free' ? -1 : 0;
};
/** Green where only the AI's side is lit, orange where only that side is dark. */
function versus(on) {
  if (map) map.compare = on;
  document.body.classList.toggle('versus', on);
}
/** The names of the two sides, on the map and over the numbers. */
const sides = (a, b) => {
  $('.left strong').textContent = $('#sides span:first-child').textContent = a;
  $('.right strong').textContent = $('#sides span:last-child').textContent = b;
};
/** The part of the page that belongs to the map: the panel and the start text cover the rest. */
function room() {
  const small = phone.matches,
    p = $('#panel').getBoundingClientRect(),
    intro = document.body.dataset.state === 'intro';
  if (document.body.dataset.state === 'opening') return {};
  if (intro) {
    const top = $('h1').getBoundingClientRect().top;
    document.body.style.setProperty('--start', `${top}px`);
    if (small) return { bottom: innerHeight - top + 10, top: 52 };
  }
  if (intro) return small ? {} : { left: side() + Math.min(620, innerWidth * 0.4) };
  return small ? { bottom: p.height, top: 56 } : { left: side(), top: 64, bottom: desk() + 24 };
}
/** How many pixels of the page the map has for itself. */
const wide = () => (run ? innerWidth - side() : innerWidth);

// ---- one day of July 2012
function begin(d, mode, day) {
  run = {
    d,
    mode,
    day,
    t: day.start,
    far: day.start,
    playing: true,
    ended: false,
    asking: null,
    hold: 0,
    orders: [],
    sent: [],
    next: 0,
    later: [],
    desk: new Desk(G, mode === 'switch' ? 2 : 1),
    no: false,
    declined: false,
    stopped: false,
    dirty: true,
    first: true,
    readings: [],
  };
  turn = null;
  line = null;
  wind = null;
  focus = null;
  free = false;
  spot.close();
  $('#turn').replaceChildren();
  state('run');
  $('#title').textContent = `Blackout, ${DAYS[d].name}`;
  $('#clock span').textContent = 'Indian time';
  $('#find').value = '';
  sides('What happened', { switch: 'AI at the switch', advice: 'AI as adviser', you: 'You at the switch' }[mode]);
  $('#lever').hidden = mode === 'you';
  lever.set(mode === 'switch');
  map.lines(
    day.lines,
    day.ties.map((t) => t.line),
  );
  map.busy = false;
  ways.lines(day.lines, day.limits);
}
function open(d, mode) {
  const day = E.day(d);
  E.clear(0);
  E.clear(1);
  begin(d, mode, day);
  run.events = [
    ...DAYS[d].news.map(([t, title, text]) => ({ t, go: () => card(title, text) })),
    { t: day.first, go: first },
    { t: day.last, go: last },
    { t: day.trip, go: trip },
  ];
  card();
  curves();
  split(0.5);
  fly(calm.matches ? 0 : 1.5);
  button();
  names(true);
}
/** The adviser asks at the first reading, the AI at the switch acts. */
function first() {
  const { d, day, mode } = run,
    p = E.plan(d, 0);
  if (mode === 'advice') ask(0, p, say.ask(p, day));
  else order(0, p, say.own(p, day));
}
/** At the last reading the load has grown. */
function last() {
  const { d, day, mode, orders, stopped } = run;
  if (!orders.includes(0)) {
    // nothing was done before
    if (stopped) card(...say.refused(true));
    else if (mode === 'switch') {
      const p = E.plan(d, ALONE);
      order(ALONE, p, say.own(p, day));
    }
    return;
  }
  const p = E.plan(d, LATER);
  if (Math.max(...p.before) <= 1) return; // the first cut is still enough
  run.last = p;
  if (mode === 'advice') ask(LATER, p, say.late(p, day));
  else order(LATER, p, say.more(p, day));
}
/** When an order goes out: at the reading that it is made from, or later if the switch came later. */
const minute = (k) => Math.max(k ? run.day.last : run.day.first, k ? run.far : 0);
function go(k, p, takes, who) {
  E.send(1, k, minute(k), takes);
  run.orders.push(k);
  run.sent.push({ plan: p, facts: E.facts(run.d, k, p), minute: minute(k), takes, who });
  run.no = false;
}
/** The adviser: a human holds the button, the guard checks it as well, and then somebody has to make the phone calls. */
function ask(k, p, text) {
  const { d, day, desk } = run,
    on = () => {
      run.asking = null;
      run.playing = true;
      card();
      curves();
      button();
    };
  const yes = hold('Hold to approve', () => {
    const r = desk.send(E.facts(d, k, p), true);
    if (r.sent)
      go(
        k,
        p,
        30,
        `Proposed by the AI at ${clock(minute(k))}, approved by a human, checked by the guard in ${r.ms} ms, carried out by phone.`,
      );
    on();
    if (!r.sent) card(...say.refused(false));
    else if (k) {
      card(...say.phone(day));
      wait(3);
    }
  });
  const buttons = row([
    'Do nothing',
    () => {
      if (k) run.declined = true;
      else run.no = true;
      on();
    },
  ]);
  buttons.prepend(yes);
  run.asking = { k, p };
  spot.close(); // nothing may cover the question
  document.body.classList.remove('low');
  run.playing = false;
  card(...text, cuts(p), buttons);
  button();
  yes.focus({ preventScroll: true });
}
/** The AI's own order: the guard works it out again, and only its yes opens the switches. */
function order(k, p, text) {
  const { d, desk } = run,
    r = desk.send(E.facts(d, k, p));
  if (!r.sent) {
    card(...say.refused(run.stopped));
    return;
  }
  go(k, p, 0, `Given by the AI at ${clock(minute(k))}, checked by the guard in ${r.ms} ms, carried out at once.`);
  curves();
  const list = el('ul', undefined, 'checks');
  for (const x of [
    'Readings are fresh',
    'You gave the AI the switch',
    'Every line between the regions stays inside its limit, also if any other one fails',
    `${r.off}% is off in all, the most it may do is 10%`,
  ])
    list.append(el('li', x));
  card(...text, cuts(p), list, el('p', `The guard said yes in ${r.ms} ms.`, 'ms'));
  wait(5);
}
/** The line from Bina trips. The camera goes there, the blackout runs over the land, the camera comes back. */
function trip() {
  const { d, day, mode } = run,
    ok = E.holds(d, 1),
    bina = day.ties.find((t) => t.name.startsWith('Bina-Gwalior')).line,
    [a, b] = [day.lines[2 * bina], day.lines[2 * bina + 1]].map((i) => grid.buses[i]);
  run.ok = ok;
  run.gone = run.stopped;
  run.seen = E.seen(d, 1);
  card(...say.trip(ok, run.seen, day, d, mode));
  feel('trip');
  const lon = (a[2] + b[2]) / 2,
    lat = (a[3] + b[3]) / 2,
    move = !calm.matches,
    begin = move && !free ? 1 : 0.1;
  run.spark = { way: map.way(bina), at: [lon, lat], t: -begin, ok };
  wait(begin + 3.2);
  if (!move) return;
  map.wave(0, lon, lat, begin, 1.6);
  if (!ok) map.wave(1, lon, lat, begin, 1.6);
  if (!free && !focus) {
    map.look({ x: lon, y: lat + 0.4, far: 17 }, 0.9);
    run.later.push({ in: begin + 0.35, go: () => fly(1.7, true) });
  }
}
function end() {
  const { d, day, mode, ok, no, declined, sent } = run,
    stopped = run.stopped || run.gone,
    small = phone.matches,
    [a, b] = (run.peaks = [0, 1].map((s) => Math.max(...run.curve[s]))),
    where = focus ? ` in ${focus.name}` : '';
  run.ended = true;
  run.playing = false;
  run.hold = 0;
  run.later = [];
  run.spark = null;
  run.far = day.start + day.hours * 60;
  run.t = day.start + STEP * (run.curve[0].indexOf(a) + 1);
  run.dirty = true;
  $('#lever').hidden = true;
  document.body.classList.add('ended');
  document.body.classList.toggle('lost', !ok && b > a / 2);
  const kept = a < 5e4 ? `The lights stayed on${where}` : `${words(b)} without power${where}, instead of ${words(a)}`;
  const title = ok
    ? kept
    : mode === 'you'
      ? 'The time was over'
      : no
        ? 'You did nothing'
        : declined
          ? 'You said no'
          : stopped
            ? 'You took the switch back'
            : 'The advice came too late';
  const paper = [
      'The sheet',
      () => sheet({ date: DAYS[d].name, orders: sent, use: Object.fromEntries(E.states(d)), place: placeOf }),
    ],
    back = ['Start page', home],
    buttons = [];
  let about = say
      .end({ ...run, late: run.gone && !run.stopped, small })
      .map((t, i) => el('p', t, i ? 'dim' : undefined)),
    pull = null;
  if (mode === 'you') {
    about = [compare(run.you), ...about];
    buttons.push(
      ok ? ['Trick the guard', trick, 'yes'] : ['Try again', () => yours(), 'yes'],
      ...(ok ? [paper] : [['Without the clock', () => yours(false)]]),
      ok ? ['Again', () => yours()] : back,
    );
  } else if (d === 0)
    buttons.push(['The next day', () => open(1, 'advice'), 'yes'], ...(sent.length ? [paper] : []), back);
  else if (!ok) {
    pull = bigLever();
    buttons.push(back);
  } else buttons.push(['Your turn', () => yours(), 'yes'], ...(sent.length ? [paper] : []), back);
  const rest = row(...buttons);
  if (small || mode === 'you') {
    const more = el('details');
    more.append(el('summary', 'What this shows, and what it leaves out'), ...about.slice(mode === 'you' ? 1 : 0));
    card(title, undefined, ...(mode === 'you' ? [about[0]] : []), ...(pull ? [pull] : []), rest, more);
  } else card(title, undefined, ...about.slice(0, 1), ...(pull ? [pull] : []), ...about.slice(1), rest);
  if (pull) big.at();
  if (ok && a - b > 1e7) {
    versus(true);
    $('#legend .kept').hidden = false;
    $('#legend .lost').hidden = true;
  }
  fly(calm.matches ? 0 : small ? 1.6 : 1.8, true);
  button();
  glide([0.86, 0.9], [0.86, 0.75], [0.14, 1.5], [0.14, 0.85], [0.5, 0.8]); // first all of one side, then all of the other
}
/** The line between the sides moves by itself, until somebody takes it: [where, seconds], one after the other. */
function glide(...way) {
  slide = calm.matches ? null : { way, t: 0, from: share };
}
function gliding(dt) {
  const [to, seconds] = slide.way[0];
  slide.t = Math.min(1, slide.t + dt / seconds);
  split(slide.from + (to - slide.from) * slide.t * slide.t * (3 - 2 * slide.t));
  if (slide.t < 1) return;
  slide.way.shift();
  slide.from = to;
  slide.t = 0;
  if (!slide.way.length) slide = null;
}
/** The switch itself, big, on the card: pull it over and the day begins again with the AI at it. */
function bigLever() {
  const box = el('div', undefined, 'pull'),
    b = el('button', undefined, 'lever');
  b.type = 'button';
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-label', 'Give the AI the switch');
  b.append(el('span', 'You'), el('i'), el('span', 'AI'));
  box.append(el('p', 'Pull the switch over to the AI.'), b);
  let soon = 0;
  big = new Lever(b, (ai) => {
    clearTimeout(soon);
    if (ai) soon = setTimeout(() => b.isConnected && run?.ended && open(1, 'switch'), 420);
  });
  return box;
}
/** Somebody pulled the switch while a day or a storm is running. */
function turned(ai) {
  if (!run || run.ended) return;
  if (run.kind === 'free') return run.give(ai);
  run.stopped = !ai;
  if (ai) run.desk.give();
  else run.desk.stop();
  if (run.kind === 'storm')
    return card(
      ...(ai
        ? ['The AI is at the switch again', 'The guard checks every order.']
        : ['You took the switch back', 'From now on the AI only watches.']),
    );
  let rest = false;
  if (ai && run.ok === undefined) {
    // once the line has tripped, no switch changes what happened
    sides('What happened', 'AI at the switch');
    run.handed ||= run.mode === 'advice';
    run.mode = 'switch';
    E.hurry(1, run.far); // what the phone has not reached yet, the switch does at once
    for (const s of run.sent)
      if (s.minute + s.takes > run.far) {
        rest = true;
        s.takes = Math.max(0, run.far - s.minute);
        s.who += ` The switch did the rest at ${clock(run.far)}.`;
      }
    curves();
  }
  if (ai && run.asking) {
    const { k, p } = run.asking;
    run.asking = null;
    run.playing = true;
    order(k, p, k ? say.more(p, run.day) : say.own(p, run.day));
  } else if (
    ai &&
    run.ok === undefined &&
    run.next > 0 &&
    run.events[run.next]?.go === trip &&
    !run.orders.some((k) => k !== 0)
  )
    last(); // the last reading is already in
  else if (rest) {
    card('The switch does the rest', 'What the phone had not reached yet goes off now.');
    wait(3);
  } else if (!ai && run.hold && !run.spark) play();
}

// ---- your turn
function yours(clocked = true) {
  const d = 1,
    day = E.day(d);
  E.clear(0);
  E.clear(1);
  begin(d, 'you', day);
  state('turn');
  run.playing = false;
  run.t = day.last;
  const m = E.moment(d, 0, day.last);
  map.show(0, m.served, m.full, true);
  map.show(1, m.served, m.full, true);
  $('#title').textContent = 'Your turn, 31 July 2012';
  $('#clock span').textContent = 'until the line from Bina trips';
  $('#lever').hidden = true;
  split(0);
  turn = new Turn({
    E,
    G,
    map,
    land,
    day,
    buses: grid.buses,
    box: $('#turn'),
    leave: home,
    done: (you) => finish(d, day, you),
  });
  turn.clocked = clocked;
  card(
    clocked ? 'You have 90 seconds.' : 'Take your time.',
    `Put a finger on a state and pull down: its homes go off by turns. Take off as little as you can, until the guard says yes.${clocked ? ' In 2012 it was three minutes; our clock runs twice as fast and starts with your first pull.' : ''}`,
    row([
      'I am ready',
      () => {
        card();
        turn.ready();
      },
      'yes',
    ]),
  );
  const see = () => {
    map.leave(room());
    map.look({ x: 78.2, y: 30.2, far: phone.matches ? 24 : 26 }, calm.matches ? 0 : 1.4);
  };
  see();
}
function finish(d, day, you) {
  const { ai } = you;
  turn = null;
  const ok = !you.late;
  E.clear(1);
  begin(d, 'you', day);
  run.you = you;
  run.t = run.far = day.last;
  run.events = [{ t: day.trip, go: trip }];
  if (ok) {
    E.send(1, HAND, day.last, 0);
    run.orders.push(HAND);
    run.sent.push({
      plan: you.plan,
      facts: E.facts(d, HAND, you.plan),
      minute: day.last,
      takes: 0,
      who: `Put together by you in ${you.seconds} seconds, checked by the guard. The AI would have taken ${count(ai.mw)} MW.`,
    });
  }
  card(ok ? 'The switches open' : '13:00', ok ? `${count(you.plan.mw)} MW go off, by turns.` : 'No order went out.');
  curves();
  split(0.5);
  fly(calm.matches ? 0 : 1.2);
  wait(1.6);
}
/** You against the AI, state by state. */
function compare({ plan, ai, seconds, late, clocked }) {
  const box = el('div'),
    t = el('table', undefined, 'versus'),
    all = [...new Set([...plan.states, ...ai.states].map((s) => s[0]))],
    mw = (p, s) => p.states.find((x) => x[0] === s)?.[1] ?? 0,
    line = (cells, tag = 'td') => {
      const r = el('tr');
      r.append(...cells.map((c) => el(tag, c)));
      t.append(r);
    };
  const quick =
      ai.ms < 1000
        ? `${Math.max(1, Math.round(ai.ms))} thousandths of a second`
        : `${(ai.ms / 1000).toFixed(1)} seconds`,
    more = Math.round((plan.mw / ai.mw - 1) * 100);
  box.append(
    el(
      'p',
      late
        ? `The AI needs ${quick} for its order: ${count(ai.mw)} MW. That is why it wants the switch, and why a guard has to watch it.`
        : `You took off ${count(plan.mw)} MW${clocked ? ` after ${seconds} seconds` : ''}. The AI takes ${count(ai.mw)} MW after ${quick}${more >= 1 ? `, you ${more}% more` : more <= -1 ? `, you ${-more}% less. It stays 5% below every limit, in case a reading is wrong` : ', about the same'}.`,
    ),
  );
  line(['MW off', 'You', 'AI'], 'th');
  for (const s of all.sort((x, y) => mw(ai, y) - mw(ai, x)).filter((s) => Math.max(mw(plan, s), mw(ai, s)) >= 1))
    line([s, late ? '–' : count(mw(plan, s)), count(mw(ai, s))]);
  box.append(t);
  return box;
}

// ---- today's grid: a storm of your own, and the wind of this minute
function today() {
  const pairs = E.today();
  map.lines(pairs, []);
  map.busy = true;
  ways.lines(
    pairs,
    grid.lines.map((l) => l[6]),
  );
  return pairs.length / 2;
}
function empty() {
  // today's grid, whole
  run = null;
  focus = null;
  line = null;
  wind = null;
  free = false;
  spot.close();
  state('draw');
  $('#title').textContent = 'The grid of 21 May 2026';
  $('#find').value = '';
  const all = { served: new Float32Array(map.n).fill(1), full: new Float32Array(today()).fill(0.3) };
  for (const s of [0, 1]) {
    map.show(s, all.served, all.full, true);
    map.sides[s].planned = false;
  }
  split(0);
  map.leave(room());
  map.look(WHOLE, calm.matches ? 0 : 1.6);
}
async function now() {
  empty();
  const list = spots(towns),
    mine = (wind = { list }),
    buttons = row(['Draw your own storm', drawing, 'yes'], ['Start page', home]);
  card('India now', 'Asking for the wind forecast.', buttons);
  try {
    const f = await forecast(list);
    mine.breeze = new Breeze(list, f);
    mine.f = f;
    const w = E.wind(list.map((t, i) => [t[2], t[3], mine.f.gusts[i]]));
    if (wind !== mine) return;
    const [title, text, dim] = report(list, mine.f, w);
    card(title, text, el('p', dim, 'dim'), buttons);
  } catch (e) {
    console.warn(e);
    if (wind === mine)
      card(
        'No forecast at the moment',
        'The weather service does not answer. Everything else works without it.',
        buttons,
      );
  }
}
/** The cyclone tool of "Break something", ready in the hand. */
async function drawing() {
  if (await freely()) $('#tools [data-tool="storm"]').click();
}
async function real(name, year) {
  const { game, count } = play_;
  storms ??= file('storms.json', 'json');
  const s = (
    await storms.catch(() => {
      storms = null;
      return [];
    })
  ).find((x) => x.name === name && x.year === year);
  if (s && run === play_ && game === play_.game && count === play_.count) storm({ points: s.points }, name); // a slow answer must not replace what was opened in the meantime
}
/** bend: { seed, from } when the way of a running storm was bent; the same luck, another way. */
function storm(way, name = null, bend = null) {
  line = null;
  wind = null;
  focus = null;
  free = false;
  bent = null;
  spot.close();
  today();
  const next = new StormRun(E, G, way, name, bend?.seed ?? 1 + Math.floor(Math.random() * 1e6), bend?.from);
  if (!next.steps) return drawing();
  run = next;
  run.t = 0;
  run.dirty = true;
  state('run');
  lever.set(!bend?.stopped);
  if (bend?.stopped) {
    run.stopped = true;
    run.desk.stop();
  }
  $('#lever').hidden = false;
  $('#title').textContent = name
    ? `${name}, on the grid of May 2026`
    : bend?.from
      ? `Cyclone ${bend.from}, moved by you`
      : 'Your storm, grid of May 2026';
  sides('Nobody at the switch', 'AI at the switch');
  $('#clock span').textContent = 'after the start';
  $('#find').value = '';
  if (bend) card('The storm takes your way', 'Everything else is the same as before, also the luck.');
  else card('Bend its way', 'Take the light line by a ring and pull it somewhere else. The storm starts again and follows.');
  axis([0, 0.25, 0.5, 0.75].map((q) => [q, run.time(Math.floor(q * (run.steps - 1)))]));
  $('#line').innerHTML = '<path class="mark" d="M0,58H1000"/><path class="a"/><path class="b"/><path class="now"/>';
  split(0.5);
  fly(calm.matches ? 0 : 1.2);
  button();
}
function stormStep(dt) {
  const before = Math.floor(run.t);
  if (run.playing) {
    run.t = Math.min(run.steps - 1, run.t + dt * (run.steps / 32));
    for (let k = 0; k < 4 && run.done <= run.t; k++) run.next();
    run.t = Math.min(run.t, run.done - 0.01);
  } // a slow phone gets a slower storm, not a wrong one
  const at = cap(Math.floor(run.t), 0, run.done - 1);
  if (run.done && (run.dirty || at !== before || at === 0)) stormShow(at);
  if (run.playing && run.done >= run.steps && run.t >= run.steps - 1.02) stormEnd();
}
function stormShow(at) {
  run.dirty = false;
  run.at = at;
  $('#clock b').textContent = run.time(at);
  run.readings = [];
  const [p, q] = [0, 1].map((s) => run.people[s][at][0]),
    fine = run.ended && !focus && Math.min(p, q) > 9.95e6 && Math.abs(p - q) > 5e4 && Math.abs(p - q) < 1e7; // close together: one more digit, so that the difference adds up
  [$('.left'), $('.right')].forEach((box, s) => {
    const f = run.frame(s, at);
    map.show(s, f.served, f.full);
    map.sides[s].planned = false;
    run.readings[s] = f;
    const [n, unit, own] = focus ? people(inPlace(f.served), 1e3) : shares(run.people[s][at]);
    box.children[1].textContent = fine ? (run.people[s][at][0] / 1e6).toFixed(1) : n;
    box.children[2].textContent = own ? `${unit}\n${own}` : focus ? `${unit} in ${focus.name}` : unit;
  });
  const top = Math.max(5e6, ...run.people[0].map((p) => p[0]), ...run.people[1].map((p) => p[0])),
    x = (k) => (((k + 1) / run.steps) * 1000).toFixed(1),
    path = (s) =>
      'M0,58' + run.people[s].map((p, k) => (k % 2 ? '' : `L${x(k)},${(58 - (54 * p[0]) / top).toFixed(1)}`)).join('');
  $('#line .a').setAttribute('d', `${path(0)}V58`); // down again, so that the colour under it ends straight
  $('#line .b').setAttribute('d', path(1));
  $('#line .now').setAttribute('d', `M${x(at)},2V58`);
  if (run.ended && map.compare) legend(1e6);
  if (!run.ended && run.playing && run.last && at - (run.noted ?? -99) >= 14 && run.last.step !== run.told) {
    run.noted = at;
    run.told = run.last.step;
    card(...run.note());
  }
}
function stormEnd() {
  run.ended = true;
  run.playing = false;
  bent = null;
  const how = run.verdict(),
    at = how.step,
    [title, text, dim] = run.end(how),
    buttons = row(['Draw another', drawing, 'yes'], ['Start page', home]);
  document.body.classList.add('ended');
  $('#lever').hidden = true;
  if (phone.matches) {
    const more = el('details');
    more.append(el('summary', 'What this shows, and what it leaves out'), el('p', text), el('p', dim, 'dim'));
    card(title, undefined, buttons, more);
  } else card(title, undefined, el('p', text), el('p', dim, 'dim'), buttons);
  stormCompare(how.kind === 'better' || how.kind === 'worse');
  run.t = at;
  stormShow(at);
  button();
}
function stormCompare(on) {
  versus(on);
  if (on && !free && !focus) glide([0.82, 0.8], [0.82, 0.5], [0.18, 1.2], [0.5, 0.8]);
}

// ---- break something: today's grid that runs on and on
/** True when it is there; false when it could not load or something else was opened in the meantime. */
async function freely(replay) {
  if (!play_) {
    const me = ++visit,
      slow = setTimeout(() => me === visit && hint('Loading'), 300);
    loading ??= Promise.all(['free-results.json', 'storm-results.json', 'scenes.json'].map((f) => file(f, 'json')));
    let got;
    try {
      got = await loading;
    } catch {
      loading = null;
    }
    clearTimeout(slow);
    if (me !== visit) return false;
    hint();
    if (!got) {
      if (run) card('This part did not load', 'Check the connection and try again.', row(['Try again', freely, 'yes'], ['Start page', home]));
      else {
        if (replay?.events) home();
        hint('This part did not load. Check the connection and try again.', 6);
      }
      return false;
    }
    const [results, storms, scenes] = got;
    play_ = new Free({ grid, map, files, near: nearTown, results, storms: storms.drawn, scenes, changed: freeShow });
    play_.build(freely);
    play_.reset = freely;
    play_.send_real = real;
    // a ready-made situation is about the whole country, not about the town that somebody looked for before
    play_.whole = () => {
      if (!focus) return;
      $('#find').value = '';
      look();
    };
    play_.switched = (ai) => {
      lever.set(ai);
      sides('Nobody at the switch', ai ? 'AI at the switch' : 'You took it back');
    };
    play_.hit = (at, game = play_.game, was = touched) => {
      if (!at || game !== play_.game || was !== touched) return; // gone, or somebody moved the line
      if (map.flying) return void setTimeout(() => run === play_ && !play_.told && play_.hit(at, game, was), 300); // first the map has to be where it stays
      const x = (map.place(...at)[0] - side()) / wide();
      if (x > 0.08 && x < 0.92) calm.matches ? split(x) : glide([x, 0.7]);
    };
    /** The camera goes to where the two sides differ most, then the line sweeps over it: all without the AI, all with it. */
    play_.reveal = ([a, b], worse, compare) => {
      play_.near_by = null;
      if (play_.drawn) return stormCompare(compare);
      const list = grid.buses
        .map((x, i) => ({ x: x[2], y: x[3], n: x[5] * Math.max(0, (b.served[i] - a.served[i]) * (worse ? -1 : 1)) }))
        .filter((q) => q.n > 0);
      const all = list.reduce((s, q) => s + q.n, 0),
        ends = (k) => {
          const l = [...list].sort((p, q) => p[k] - q[k]);
          let sum = 0;
          const at = (part) => {
            sum = 0;
            return l.find((q) => (sum += q.n) >= part * all)?.[k] ?? 0;
          };
          return [at(0.06), at(0.94)];
        };
      if (all > 3e5 && !free) {
        const [w, e] = ends('x'),
          [s, n] = ends('y');
        play_.look = { x: (w + e) / 2, y: (s + n) / 2, far: cap(Math.max(e - w, n - s) * 2.6 + 12, 26, 66) };
        fly(calm.matches ? 0 : 1.4, true);
      }
      calm.matches ? split(0.4) : glide([0.94, 1.4], [0.94, 0.9], [0.06, 1.7], [0.06, 1.2], [0.4, 0.9]);
    };
    // for a tool: the camera goes where it can work, also away from the town that somebody looked for
    play_.go_to = (view) => {
      play_.near_by = view;
      fly(calm.matches ? 0 : 1.6);
    };
    play_.wide = () => {
      play_.near_by = null;
      if (focus) play_.whole();
      else fly(calm.matches ? 0 : 1.2);
    };
    play_.back = () => {
      if (play_.drawn) slide = null;
      play_.look = null;
      fly(calm.matches ? 0 : 1.2, true);
    };
  }
  turn = line = wind = focus = play_.look = play_.near_by = null;
  free = false;
  $('#turn').replaceChildren();
  card();
  today();
  const whole = new Float32Array(map.n).fill(1),
    full = new Float32Array(grid.lines.length).fill(0.3);
  for (const s of [0, 1]) {
    map.show(s, whole, full, true);
    map.sides[s].planned = false;
  }
  run = play_;
  state('run');
  run.start(replay?.events ? replay : null);
  $('#title').textContent = 'Break something';
  $('#clock span').textContent = 'hours';
  $('#find').value = '';
  $('#lever').hidden = false;
  run.switched(!run.stopped);
  split(0.5);
  freeShow();
  fly(calm.matches ? 0 : 1.4);
  names(true);
  button();
  return true;
}
function freeShow() {
  if (run !== play_) return;
  button();
  $('#clock b').textContent = run.time;
  $('#clock span').textContent = run.still ? run.name_of(run.still) : 'hours';
  if (run.count && !run.still && !map.compare) versus(true);
  if (map.compare) legend(run.drawn && run.still ? 1e6 : 1.5e6);
  $('#line').innerHTML = run.curves();
  axis(run.hours());
}
function legend(minimum) {
  const [a, b] = map.sides.map((s) => s.goal);
  let kept = 0,
    lost = 0;
  grid.buses.forEach((x, i) => {
    kept += x[5] * Math.max(0, b[i] - a[i]);
    lost += x[5] * Math.max(0, a[i] - b[i]);
  });
  if (focus) {
    // what the map shows here, not what is green somewhere else in the country
    const gap = inPlace(a) - inPlace(b);
    [kept, lost, minimum] = [Math.max(0, gap), Math.max(0, -gap), 2e4];
  }
  $('#legend .kept').hidden = kept < minimum;
  $('#legend .lost').hidden = lost < minimum;
}
function freeStep(dt) {
  run.tick(dt);
  numbers();
}
/** A big town close to a point: the nearer and the bigger, the better. */
function nearTown(lon, lat) {
  let best = towns[0],
    least = 1e9;
  for (const t of towns) {
    const far = Math.hypot((t[2] - lon) * 0.93, t[3] - lat) * 111.2,
      k = far + 18 * Math.max(0, 6.3 - Math.log10(Math.max(1, t[4]))) ** 2;
    if (k < least) {
      least = k;
      best = t;
    }
  }
  return best[0];
}

// ---- the start page: the evening of 31 July 2012 twice, with a line between them that can be moved
function evening() {
  const day = E.day(1),
    copy = (m) => ({ served: Float32Array.from(m.served), full: Float32Array.from(m.full) });
  E.clear(0);
  E.clear(1);
  E.plan(1, 0);
  E.plan(1, LATER);
  E.send(1, 0, day.first, 0);
  E.send(1, LATER, day.last, 0);
  const at = (side, t) => copy(E.moment(1, side, t));
  return { day, before: at(0, day.start), happened: at(0, day.trip + 5), saved: at(1, day.trip + 5) };
}
function stage() {
  visit++;
  slide = null;
  start ??= evening();
  const { day } = start;
  run = null;
  turn = null;
  focus = null;
  line = null;
  wind = null;
  free = false;
  spot.close();
  $('#turn').replaceChildren();
  card();
  map.lines(
    day.lines,
    day.ties.map((t) => t.line),
  );
  map.busy = false;
  for (const s of map.sides) s.planned = false;
}
const rest = () => (phone.matches ? 0.5 : 0.68);
function home() {
  focus = null;
  stage();
  state('intro');
  sides('31 July 2012', 'With our AI, simulated');
  map.show(0, start.happened.served, start.happened.full);
  map.show(1, start.saved.served, start.saved.full);
  split(rest());
  fly(calm.matches ? 0 : 1.6);
}
function play8() {
  if (calm.matches) return home();
  stage();
  map.leave({});
  map.look({ x: 82.3, y: phone.matches ? 19 : 22.4, far: 70 });
  versus(true);
  opening = new Opening({
    map,
    ...start,
    rest: rest(),
    goes: split,
    people: (s) => inPlace(map.sides[s].shown),
    done: () => {
      opening = null;
      state('intro');
      sides('31 July 2012', 'With our AI, simulated');
      split(rest());
      fly(calm.matches ? 0 : 1.2);
    },
  });
}

// ---- camera
/** auto: the page moves the camera by itself; not when the visitor holds it. */
function fly(seconds, auto = false) {
  document.body.classList.toggle('local', !!focus && !!run?.kind); // the number is about the town, the curve about the country
  if (auto && free) return;
  free = false;
  map.leave(room());
  if (!seconds && !auto) for (const e of ['#map', '#over']) $(e).animate([{ opacity: 0.15 }, { opacity: 1 }], 500); // no flight, but no hard cut either
  if (!run && !focus) return map.look(document.body.dataset.state === 'intro' ? (phone.matches ? HOME_PHONE : HOME) : WHOLE, seconds);
  if (run?.kind === 'free' && run.near_by) return map.look(run.near_by, seconds);
  if (focus?.town && feed.wide) return map.look(feed.view, seconds);
  if (focus) return map.look({ x: focus.x, y: focus.y, far: focus.far, zoom: focus.town ? (focus.people > 3e6 ? 11.7 : 12.5) : undefined }, seconds);
  if (run.kind === 'free') return map.look(run.look ?? WHOLE, seconds);
  if (run.kind === 'storm') {
    const xs = run.path.map((p) => p[0]),
      ys = run.path.map((p) => p[1]),
      mid = (a) => (Math.min(...a) + Math.max(...a)) / 2;
    return map.look({ x: cap(mid(xs), 76, 86), y: cap(mid(ys), 18, 24), far: 58 }, seconds);
  }
  map.look(run.ended ? WHOLE : DAYS[run.d].view, seconds); // the end shows the whole country
}
function cuts(p) {
  const ul = el('ul', undefined, 'cuts');
  const some = p.states.filter((s) => s[1] > 20).slice(0, phone.matches ? 3 : 4),
    rest = p.mw - some.reduce((sum, s) => sum + s[1], 0);
  for (const [name, mw] of rest > 20 ? [...some, ['other states', rest]] : some) {
    const li = el('li');
    li.append(el('b', count(mw)), `MW in ${name}`);
    ul.append(li);
  }
  return ul;
}
/** Stop for a moment, so that the card can be read. A tap or Play goes on at once. */
function wait(seconds) {
  run.hold = seconds;
  button();
}
const button = () => {
  document.body.classList.toggle('asking', !!run.asking);
  const [name, text] = run.ended ? ['again', 'Again'] : run.playing && !run.hold ? ['pause', 'Pause'] : ['play', 'Play'];
  if ($('#play').dataset.now === name) return;
  $('#play').dataset.now = name;
  $('#play').innerHTML = icon(name);
  $('#play').setAttribute('aria-label', text);
};
const names = (at = false) =>
  labels(map, towns, { now: at, focus, signs: run?.signs, hide: !!wind || !!opening || !!turn || !(run || line) || map.libre.getZoom() > 8.9 });

// ---- people
/** What people call a substation: the biggest town that hangs on it. */
function placeOf(i) {
  townAt ??= towns.reduce((m, t) => {
    for (const [b, k] of t[5]) {
      const w = k * t[4],
        x = m.get(b);
      if (!x || w > x.w) m.set(b, { w, name: t[0] });
    }
    return m;
  }, new Map());
  return { name: townAt.get(i)?.name ?? '', state: grid.buses[i][4] };
}
/** People without power in the place that is looked at, or in all of India. served: the share of every place that has power. */
function inPlace(served) {
  if (focus?.town) return focus.people * (1 - focus.fed.reduce((s, [i, k]) => s + k * served[i], 0));
  return grid.buses.reduce((s, b, i) => (!focus || b[4] === focus.name ? s + b[5] * (1 - served[i]) : s), 0);
}
function curves() {
  const { day } = run,
    n = (day.hours * 60) / STEP;
  run.curve = [0, 1].map((s) =>
    Array.from({ length: n }, (_, k) => inPlace(E.moment(run.d, s, day.start + STEP * (k + 1)).served)),
  );
  run.dirty = true;
  const top = Math.max(1, ...run.curve[0], ...run.curve[1]),
    path = (c) => 'M0,58' + c.map((v, k) => `L${((k + 1) / n) * 1000},${(58 - (54 * v) / top).toFixed(1)}`).join(''),
    mark = (t) => {
      const x = ((t - day.start) / (day.hours * 60)) * 1000;
      return `<path class="mark" d="M${x},14V58"/>`;
    };
  const each = Math.max(1, Math.round(day.hours / 6));
  axis(Array.from({ length: Math.ceil(day.hours / each) }, (_, k) => [(k * each) / day.hours, clock(day.start + k * each * 60)]));
  $('#line').innerHTML =
    `<clipPath id="until"><rect x="0" y="-4" height="70" width="0"/></clipPath><path class="mark" d="M0,58H1000"/>${mark(day.first)}${mark(day.trip)}<g clip-path="url(#until)"><path class="a" d="${path(run.curve[0])}"/><path class="b" d="${path(run.curve[1])}"/></g><path class="now" d="M0,2V58"/>`;
}

// ---- every picture
function step(dt) {
  const { day } = run,
    stop = day.start + day.hours * 60;
  for (const l of [...run.later])
    if ((l.in -= dt) <= 0) {
      run.later.splice(run.later.indexOf(l), 1);
      l.go();
    }
  if (run.spark && (run.spark.t += dt) > 3) run.spark = null;
  if (run.hold) {
    run.hold = Math.max(0, run.hold - dt);
    if (!run.hold) button();
  } else if (run.playing) {
    const t = run.t,
      speed = t < day.first - 20 ? (day.first - day.start) / 5 : t < day.trip ? 9 : t < day.trip + 25 ? 14 : 240,
      to = Math.min(stop, t + speed * dt),
      e = run.events[run.next];
    if (e && e.t <= to) {
      run.t = e.t;
      run.next++;
      run.far = Math.max(run.far, run.t);
      e.go();
    } else run.t = to; // one event at a time, also after a long pause of the browser
    run.far = Math.max(run.far, run.t);
    run.dirty = true;
    if (run.t >= stop) end();
  }
  if (run.dirty) {
    run.dirty = false;
    $('#clock b').textContent = clock(run.t);
    for (const s of [0, 1]) {
      const m = E.moment(run.d, s, run.t);
      map.show(s, m.served, m.full, run.first);
      map.sides[s].planned = s === 1 && (run.ok || run.t < day.trip);
      run.readings[s] = { full: Float32Array.from(m.full), generation: Float32Array.from(m.generation) };
    }
    run.first = false;
    const x = ((run.t - day.start) / (day.hours * 60)) * 1000;
    $('#until rect').setAttribute('width', run.ended ? 1000 : x);
    $('#line .now').setAttribute('d', `M${x},2V58`);
  }
  numbers();
}
function numbers() {
  [$('.left'), $('.right')].forEach((box, s) => {
    // the numbers count along with the lights
    const [n, unit] = people(run.ended ? run.peaks[s] : inPlace(map.sides[s].shown), focus ? 1e3 : undefined),
      what = run.ended ? (s ? `${unit.split(' ')[0]}, simulated` : unit.replace('without power', 'at the worst')) : run.still ? unit.replace('without power', `at ${run.time}`) : unit,
      text = focus ? `${what} in ${focus.name}` : what;
    if (box.children[1].textContent !== n) box.children[1].textContent = n;
    if (box.children[2].textContent !== text) box.children[2].textContent = text;
  });
}
/** Where the line from Bina trips: a ring that opens, and a cross where the grid could not take it. */
function spark(c, { way, at, t, ok }) {
  if (calm.matches || t < -0.3) return;
  for (const pane of map.panes) {
    const fine = pane.side === 1 && ok,
      put = (p) => map.place(p[0], p[1], pane),
      [x, y] = put(at),
      k = cap(t, 0, 1.6) / 1.6,
      color = fine ? '146, 230, 180' : '255, 122, 74';
    c.save();
    c.beginPath();
    c.rect(pane.x * innerWidth, pane.y * innerHeight, pane.w * innerWidth, pane.h * innerHeight);
    c.clip();
    c.lineCap = 'round';
    c.setLineDash([]);
    if (t < 0) {
      c.globalAlpha = 1 + t / 0.3;
      c.lineJoin = 'round';
      c.beginPath();
      for (const p of way) {
        const [u, v] = put(p);
        c.lineTo(u, v);
      }
      c.strokeStyle = 'rgba(255, 179, 90, 0.18)';
      c.lineWidth = 7;
      c.stroke();
      c.strokeStyle = 'rgba(241, 234, 217, 1)';
      c.lineWidth = 2.5;
      c.stroke();
    } else {
      c.strokeStyle = `rgba(${color}, ${1 - k})`;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(x, y, 10 + (fine ? 46 : 300) * k, 0, 7);
      c.stroke();
      c.strokeStyle = `rgba(${color}, ${cap(2.6 - t, 0, 1)})`;
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(x - 9, y - 9);
      c.lineTo(x + 9, y + 9);
      c.moveTo(x + 9, y - 9);
      c.lineTo(x - 9, y + 9);
      c.stroke();
    }
    c.restore();
  }
}
let before = performance.now();
function loop(at) {
  requestAnimationFrame(loop); // before the map draws, so that it never draws twice
  const dt = Math.min(0.1, (at - before) / 1000),
    seconds = calm.matches ? 0 : at / 1000;
  before = at;
  if (opening) opening.step(dt);
  else if (turn) {
    const t = turn.step(dt, map.panes[0]);
    if (t) $('#clock b').textContent = t;
  } else if (run) run.kind === 'free' ? freeStep(dt) : run.kind === 'storm' ? stormStep(dt) : step(dt);
  if (slide) gliding(dt);
  map.let(!!(run || wind) && !turn && !opening && !taken);
  map.draw(seconds, dt);
  const windy = run?.kind === 'storm' && run.done,
    { c } = overlay();
  if (wind?.f) rings($('#over'), map, map.panes[0], wind.list, wind.f, seconds ? (c) => wind.breeze.paint(c, map, map.panes[0], dt) : null);
  else if (windy || line)
    paint($('#over'), map, map.panes, {
      line,
      bent: bent?.way,
      run: windy ? run : null,
      step: Math.min(run?.t ?? 0, (run?.done ?? 1) - 1),
      seconds,
    });
  if (turn) turn.paint(c, (p) => map.place(p[0], p[1], map.panes[0]), seconds);
  if (run?.kind === 'free') run.paint(c, seconds);
  if (run?.spark) spark(c, run.spark);
  if (run && !turn) feed.paint(c, seconds, run.readings);
  if (spot.now) spot.paint(c, seconds, run?.readings[spot.now.side]);
  if (sound.on) sound.grid(run || turn ? map.sides.map((s) => (turn ? map.sides[1] : s).shown) : null, run?.playing ? run.gust ?? 0 : 0);
  names();
}

// ---- the line between the two sides, and time
function split(v) {
  share = v;
  const d = $('#divider'),
    x = ((run ? side() : 0) + v * wide()) / innerWidth;
  const alone = document.body.dataset.state === 'draw' || document.body.dataset.state === 'turn';
  map.panes = alone
    ? [{ side: 1, x: 0, y: 0, w: 1, h: 1 }]
    : [
        { side: 0, x: 0, y: 0, w: x, h: 1 },
        { side: 1, x, y: 0, w: 1 - x, h: 1 },
      ];
  d.style.left = $('#sides').style.left = `${x * 100}%`;
  d.setAttribute('aria-valuenow', Math.round(v * 100));
  // a name without room for it would be cut by the edge of the map
  const [left, right] = $('#sides').children;
  left.style.visibility = run && !phone.matches && v * wide() < left.offsetWidth + 16 ? 'hidden' : '';
  right.style.visibility = run && !phone.matches && (1 - v) * wide() < right.offsetWidth + 16 ? 'hidden' : '';
}
const drag = (node, go) => {
  node.addEventListener('pointerdown', (e) => {
    node.setPointerCapture(e.pointerId);
    go(e);
  });
  node.addEventListener('pointermove', (e) => {
    if (node.hasPointerCapture(e.pointerId)) go(e);
  });
};
const edge = () => 0.04;
drag($('#divider'), (e) => {
  slide = null;
  touched++;
  split(cap((e.clientX - (run ? side() : 0)) / wide(), edge(), 1 - edge()));
});
// on the start page a tap on the line itself, not on its knob, means the place under it
{
  let from = null;
  $('#divider').addEventListener('pointerdown', (e) => (from = e.target.id === 'divider' ? [e.clientX, e.clientY] : null));
  $('#divider').addEventListener('pointerup', (e) => {
    if (from && document.body.dataset.state === 'intro' && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 6) tapped(e.clientX, e.clientY);
    from = null;
  });
}
$('#divider').addEventListener('keydown', (e) => {
  const k = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (k) {
    e.preventDefault();
    slide = null;
    touched++;
    split(cap(share + k * 0.04, edge(), 1 - edge()));
  }
});
/** Back in time, or anywhere once the day is over. What has not happened yet cannot be skipped. */
function seek(t) {
  if (run.kind === 'free') return;
  if (run.kind === 'storm') {
    run.t = cap(t, 0, run.done - 1);
    run.playing = false;
    run.dirty = true;
    return button();
  }
  if (run.asking) return;
  run.t = cap(t, run.day.start, run.far);
  run.hold = 0;
  run.spark = null;
  run.dirty = true;
  button();
}
drag($('#line'), (e) => {
  if (run.kind === 'free') return;
  const r = $('#line').getBoundingClientRect(),
    q = (e.clientX - r.left) / r.width;
  seek(run.kind === 'storm' ? q * run.steps : run.day.start + q * run.day.hours * 60);
});
$('#line').addEventListener('keydown', (e) => {
  const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (k) {
    e.preventDefault();
    seek(run.t + k * (run.kind === 'storm' ? 2 : 20));
  }
});
function play() {
  if (run.kind === 'free') {
    if (run.still) run.goOn();
    else run.playing = !run.playing;
    return button();
  }
  if (run.asking) return;
  if (run.ended)
    return run.kind === 'storm'
      ? storm(run.way, run.name, run.movedFrom ? { seed: run.seed, from: run.movedFrom } : null)
      : run.mode === 'you'
        ? yours()
        : open(run.d, run.handed ? 'advice' : run.mode);
  if (run.hold) {
    run.hold = 0;
    run.playing = true;
  } else run.playing = !run.playing;
  button();
}
$('#play').onclick = play;
$('#card').addEventListener('click', (e) => {
  if (run?.hold && !e.target.closest('button')) play();
});
addEventListener('keydown', (e) => {
  if (e.key === ' ' && run && !turn && !e.target.closest('button, input, summary, a, dialog, .cord')) {
    e.preventDefault();
    if (!e.repeat) play();
  }
  if (e.key === 'Escape') spot?.close();
});
function trick() {
  E.plan(1, 0);
  const p = E.plan(1, LATER);
  guardPage($('#guard'), { ...G, facts: { ...E.facts(1, LATER, p), lines: p.lines, mw: p.mw } });
}

// ---- the finger on the map
/** Things that take the finger before the map itself moves: drawing a storm, bending its way, pulling on a state. */
function hands(canvas) {
  const at = (e, pane = map.panes[0]) => map.under(e.clientX, e.clientY, pane);
  let on = null,
    finger = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!before(e)) return;
    taken = true;
    map.let(false); // the map keeps still under this finger
  });
  const near = (e) => {
    // the way of the storm under the finger
    if (run?.kind !== 'storm' || run.ended) return null;
    for (const pane of map.panes) {
      const way = run.way.line ?? run.way.points;
      let best = 26,
        i = -1;
      way.forEach((p, k) => {
        const [x, y] = map.place(p[0], p[1], pane),
          far = Math.hypot(x - e.clientX, y - e.clientY);
        if (
          far < best &&
          e.clientX >= pane.x * innerWidth &&
          e.clientX <= (pane.x + pane.w) * innerWidth &&
          e.clientY >= pane.y * innerHeight &&
          e.clientY <= (pane.y + pane.h) * innerHeight
        ) {
          best = far;
          i = k;
        }
      });
      if (i >= 0) return { way, i, pane };
    }
    return null;
  };
  const before = (e) => {
    if (on === 'break' && e.pointerType === 'touch') {
      // a second finger: now both move the map, and nothing breaks
      run.drop(false);
      on = null;
      taken = false;
      let_go = performance.now();
      map.let(true);
      return false;
    }
    if (on) return true; // one finger at a time
    if (run?.kind === 'free') {
      if (!run.press(at(e), e.clientX, e.clientY)) return false;
      on = 'break';
    } else if (line) {
      on = 'draw';
      line = [at(e)];
    } else if (turn) {
      const s = turn.under(at(e));
      if (!s) return true;
      on = 'cord';
      card();
      turn.grab(s, e.clientY, e.pointerId);
    } else {
      const n = near(e);
      if (!n) return false;
      on = 'bend';
      bent = { ...n, played: run.playing, from: at(e, n.pane), old: n.way, way: n.way };
      run.playing = false;
      feel('press');
    }
    finger = e.pointerId;
    canvas.setPointerCapture(finger);
    return true;
  };
  canvas.addEventListener('pointermove', (e) => {
    if (on && e.pointerId !== finger) return;
    if (on === 'break') run.move?.(at(e), e.clientX, e.clientY);
    else if (on === 'draw') {
      const p = at(e),
        q = line.at(-1);
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.12) line.push(p);
    } else if (on === 'cord') turn?.pull(e.clientY, e.pointerId);
    else if (on === 'bend') {
      // the way follows the finger, less and less towards its ends
      const p = at(e, bent.pane),
        dx = p[0] - bent.from[0],
        dy = p[1] - bent.from[1],
        o = bent.old,
        c = o[bent.i];
      bent.moved = Math.hypot(dx, dy);
      bent.way = o.map((q) => {
        const k = Math.exp(-((Math.hypot(q[0] - c[0], q[1] - c[1]) / 4.5) ** 2));
        return [q[0] + dx * k, q[1] + dy * k, ...q.slice(2)];
      });
    } else if (!e.buttons && e.pointerType === 'mouse') {
      const s = turn?.under(at(e));
      if (turn) turn.hover = s;
      canvas.style.cursor = turn ? (s ? 'ns-resize' : '') : near(e) ? 'move' : '';
    }
  });
  const done = (e) => {
    if (on && e.pointerId !== finger) return;
    const was = on;
    on = null;
    taken = false;
    if (was) let_go = performance.now();
    if (was === 'break') run?.drop?.(e.type === 'pointerup');
    else if (was === 'draw') {
      let far = 0;
      for (let i = 1; i < line.length; i++) far += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      if (far > LONG && e.type === 'pointerup') storm({ line });
      else line = [];
    } else if (was === 'cord') turn?.drop(e.pointerId);
    else if (was === 'bend') {
      const { way, moved = 0, played } = bent,
        stopped = run.stopped,
        from = run.name ?? run.movedFrom,
        seed = run.seed,
        key = run.way.line ? 'line' : 'points';
      bent = null;
      if (moved > 0.25 && e.type === 'pointerup') {
        feel('snap');
        storm({ [key]: way }, null, { seed, from, stopped });
      } else {
        run.playing = played;
        button();
      }
    }
  };
  canvas.addEventListener('pointerup', done);
  canvas.addEventListener('pointercancel', done);
}
/** The start page is already the thing itself: a tap on India breaks the lines there. */
async function first_tap(x, y) {
  const at = map.under(x, y);
  if (!grid.buses.some((b) => Math.hypot(b[2] - at[0], b[3] - at[1]) < 1)) {
    return hint('No power lines there. Try another place in India.', 3);
  }
  hint();
  feel('press');
  if (await freely()) play_.tapped(at);
}
function tapped(x, y) {
  if (began === 'opening' || run?.asking) return; // that tap only skipped the opening; a question comes first
  if (document.body.dataset.state === 'intro' && E && !opening) return void first_tap(x, y);
  if (!run || turn || performance.now() - let_go < 80) return;
  const pane = map.panes.find((p) => x <= (p.x + p.w) * innerWidth) ?? map.panes[0];
  const t = spot.find(x, y, pane);
  if (!t || !run.readings?.[pane.side]) return spot.close();
  spot.open(t, pane, run.readings[pane.side], !run.kind, (town) => {
    $('#find').value = `${town[0]}, ${town[1]}`;
    look();
  });
  feel('press');
}
/** Names that people still type. */
const ONCE = {
  bangalore: 'Bengaluru', mysore: 'Mysuru', mangalore: 'Mangaluru', bombay: 'Mumbai', calcutta: 'Kolkata', madras: 'Chennai', trivandrum: 'Thiruvananthapuram',
  cochin: 'Kochi', calicut: 'Kozhikode', baroda: 'Vadodara', gurgaon: 'Gurugram', pondicherry: 'Puducherry', allahabad: 'Prayagraj', poona: 'Pune', benares: 'Varanasi',
  banaras: 'Varanasi', vizag: 'Visakhapatnam', orissa: 'Odisha', hubli: 'Hubballi', belgaum: 'Belagavi', gulbarga: 'Kalaburagi', simla: 'Shimla', 'new delhi': 'Delhi',
};
let missing = 0;
/** Only one town or one state, from the search field. */
function look() {
  const typed = $('#find').value.trim(),
    want = (ONCE[typed.toLowerCase()] ?? typed).toLowerCase(),
    starts = (name) => want.length > 2 && name.toLowerCase().startsWith(want);
  let at = grid.buses.filter((b) => b[4].toLowerCase() === want),
    t = towns.find((x) => `${x[0]}, ${x[1]}`.toLowerCase() === want) ?? towns.find((x) => x[0].toLowerCase() === want);
  if (want && !t && !at.length) {
    // only the beginning of a name
    const state = grid.buses.find((b) => starts(b[4]))?.[4];
    if (state) at = grid.buses.filter((b) => b[4] === state);
    else t = towns.find((x) => starts(x[0]));
  }
  clearTimeout(missing);
  $('#miss').textContent = '';
  if (want && !t && !at.length) {
    $('#miss').textContent = `We do not have “${typed}”. Try a larger town nearby, or a state.`;
    missing = setTimeout(() => ($('#miss').textContent = ''), 6000);
    return; // the map stays where it is
  }
  if (want) $('#find').value = at.length ? at[0][4] : `${t[0]}, ${t[1]}`;
  if (at.length) {
    const low = (k) => Math.min(...at.map((b) => b[k])),
      high = (k) => Math.max(...at.map((b) => b[k]));
    focus = {
      name: at[0][4],
      x: (low(2) + high(2)) / 2,
      y: (low(3) + high(3)) / 2 - 0.2,
      far: cap(Math.max(high(2) - low(2), high(3) - low(3)) * 2.6, 6, 30),
    };
  } else focus = t ? { name: t[0], town: t, people: t[4], fed: t[5], x: t[2], y: t[3] - (phone.matches ? 0 : 0.02), far: 1.7 } : null;
  spot.close();
  if (run?.kind === 'free') run.near_by = null;
  $('#feed p').dataset.town = focus?.town?.[0] ?? ''; // a phone shows it: there the name on the map can be out of sight
  feed.set(focus?.town, !run?.kind);
  fly(calm.matches ? 0 : 1.6);
  $('#find').blur(); // also closes the keyboard and its row of names on a phone
  if (!run) return; // the wind of today: only the camera goes there
  if (run.kind === 'storm') run.dirty = true;
  else if (!run.kind) {
    curves();
    if (run.ended) end();
  }
}

// ---- buttons that are always there
$('#trick').onclick = trick;
$('#now').onclick = now;
$('#mine').onclick = () => {
  if (E) yours();
};
$('#how').onclick = async () => (await import('./about.js')).about($('#about'));
$('#sound').onclick = async () => {
  const on = !sound.on;
  $('#sound').innerHTML = icon(on ? 'loud' : 'mute');
  $('#sound').setAttribute('aria-pressed', on);
  await sound.set(on);
};
$('#whole').onclick = () => {
  $('#find').value = '';
  if (run) run.look = run.near_by = null;
  if (focus) look();
  else fly(calm.matches ? 0 : 0.9);
};
const stormZoom = (e) => (run?.kind === 'storm' || run?.drawn || run?.tool === 'storm' ? { originalEvent: e } : undefined);
$('#in').onclick = (e) => map.libre.zoomIn({}, stormZoom(e));
$('#out').onclick = (e) => map.libre.zoomOut({}, stormZoom(e));
$('#home').onclick = home;
// the bar's sound button is a second face of the one in the panel
new MutationObserver(() => {
  const [from, to] = [$('#sound'), $('#rail [data-go="#sound"]')];
  to.setAttribute('aria-pressed', from.getAttribute('aria-pressed'));
  to.querySelector('i, svg').outerHTML = from.innerHTML;
}).observe($('#sound'), { childList: true, attributes: true, attributeFilter: ['aria-pressed'] });
for (const b of document.querySelectorAll('#rail button')) {
  b.onclick = () => {
    if (!E) return;
    const { go } = b.dataset;
    if (!['#home', '#trick', '#how', '#sound'].includes(go)) home(); // leaves what is going on, as the way over the start page does
    if (go === '#break') freely(); // the bar opens the menu, the start page shows the first one at once
    else $(go).click();
  };
}
$('#fold').onclick = () => {
  const away = document.body.classList.toggle('folded'),
    text = away ? 'Show the panel' : 'Hide the panel';
  $('#fold').title = text;
  $('#fold').setAttribute('aria-label', text);
  $('#fold').setAttribute('aria-expanded', !away);
  split(share);
  if (!turn) fly(calm.matches ? 0 : 0.5, true);
};
$('#break').onclick = async () => {
  if (E && (await freely())) play_.begin();
};
$('#grip').onclick = () => {
  if (run?.asking) return;
  document.body.classList.toggle('low');
  fly(calm.matches ? 0 : 0.4, true);
};
draw();
$('#move').onclick = () => {
  calm.moved = true;
  $('#less').hidden = true;
  play8();
};
$('#less').hidden = !calm.asked.matches;
for (const d of document.querySelectorAll('dialog'))
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close();
  });
for (const b of document.querySelectorAll('[data-day]'))
  b.onclick = () => {
    if (E) open(+b.dataset.day, 'advice');
  };
$('#find').addEventListener('change', look);
// the panel grows and shrinks with its text; on a phone the map makes room for it
let tall = 0;
new ResizeObserver(() => {
  const h = $('#panel').offsetHeight;
  document.documentElement.style.setProperty('--low', `${phone.matches ? h : 0}px`);
  if (!map || !phone.matches || Math.abs(h - tall) < 12) return;
  tall = h;
  if ((run || wind || document.body.dataset.state === 'draw') && !turn) fly(calm.matches ? 0 : 0.35, true);
}).observe($('#panel'));
let small = phone.matches;
addEventListener('resize', () => {
  if (!map) return;
  if (small !== phone.matches) {
    small = phone.matches;
    split(run ? 0.5 : rest());
    if (run?.ended) run.kind === 'storm' ? stormEnd() : end();
  }
  split(share);
  if (!turn && !opening) fly(0);
  names(true);
});

// ---- start
const picture = (name) =>
  file(`map/${name}.webp`, 'blob').then((b) => createImageBitmap(b, { colorSpaceConversion: 'none' }));

/** The mountains, the clouds of a cyclone and the sharp ground. Without them the map stays smooth and everything works. */
async function mountains(sharp) {
  try {
    const [heights, relief, soil] = await Promise.all(['heights', 'relief', 'soil'].map(picture));
    map.rise({ heights, relief, soil });
    names(true);
    if (phone.matches) return;
    await sharp;
    const large = await picture('relief-large');
    map.finer(large);
    large.close();
  } catch (e) {
    console.warn('The map stays flat, or a little soft', e);
  }
}
async function detail() {
  let night;
  try {
    night = await picture('night');
    if (!phone.matches) await map.sharpen(night, phone);
  } catch (e) {
    console.warn('Keeping the small night map', e);
  } finally {
    night?.close();
  }
}

try {
  const data = Promise.all(['engine.wasm', 'india.json', 'july.json'].map((f) => file(f, 'arrayBuffer')));
  const [loaded, ready, ground, night, earth, fed, routes, places, g] = await Promise.all([
    data,
    data.then(engine),
    file('map/land.json', 'json'),
    picture('night-small'),
    picture('earth'),
    file('map/fed.bin', 'arrayBuffer'),
    file('map/routes.bin?v=2', 'arrayBuffer'),
    file('map/places.json', 'json'),
    guard(get('./guard.wasm')),
  ]);
  files = loaded;
  grid = JSON.parse(new TextDecoder().decode(files[1]));
  land = ground.states;
  G = g;
  towns = places.map((t) => {
    const all = t[5].reduce((s, [, k]) => s + k, 0);
    return [...t.slice(0, 5), t[5].map(([i, k]) => [i, k / all])];
  }); // the shares of the places that feed a town, together one
  map = await NightMap.make($('#map'), { land: ground, buses: grid.buses, grid, night, earth, fed, routes, mobile: phone.matches });
  map.libre.on('render', () => names()); // right after the map is drawn: a name must not run a picture behind its town
  E = ready;
  ways = new Ways(grid);
  spot = new Spot(map, towns, ways);
  feed = new Feed(map, ways, () => {
    fly(calm.matches ? 0 : 1.6);
    names(true);
  }, () => [run?.kind ? 'Without the AI' : 'In 2012', $('.right strong').textContent.startsWith('You') ? 'With your cuts' : 'With the AI']);
  lever = new Lever($('#lever'), turned);
  hands($('#map'));
  map.libre.on('click', (e) => tapped(e.point.x, e.point.y));
  for (const k of ['dragstart', 'zoomstart', 'pitchstart'])
    map.libre.on(k, (e) => {
      if (!e.originalEvent) return; // the page itself moves the camera
      free = true;
      if (run?.kind === 'storm' || run?.drawn) slide = null;
      document.body.classList.add('moved');
    });
  $('#towns').append(
    ...[...new Set(grid.buses.map((b) => b[4]))].sort().map((s) => new Option(s)),
    ...towns.slice(0, 600).map((t) => new Option(`${t[0]}, ${t[1]}`)),
  );
  const again = location.hash.startsWith('#again=') && read(location.hash.slice(7));
  if (again) freely(again);
  else if (location.hash === '#start') home();
  else if (location.hash === '#lucknow') {
    home(); // the way over the start page: there is something to see if a file does not load
    $('#break').click();
  }
  else play8();
  requestAnimationFrame(loop);
  const sharp = phone.matches ? null : detail();
  mountains(sharp);
  $('#wait').textContent = '';
  // for tests and for the film: open a day, or go straight to its end
  window.hand = {
    sound,
    open,
    storm,
    yours,
    home,
    freely,
    get run() {
      return run;
    },
    get turn() {
      return turn;
    },
    get towns() {
      return towns;
    },
    get map() {
      return map;
    },
    skip() {
      while (run && !run.ended && !run.asking) {
        if (run.kind === 'storm') {
          while (run.done < run.steps) run.next();
          run.t = run.steps - 1;
          stormEnd();
          break;
        }
        run.hold = 0;
        run.later = [];
        run.playing = true;
        step(0.05);
      }
    },
  };
} catch (e) {
  console.error(e);
  document.body.dataset.state = 'intro';
  const again = el('button', 'Try again');
  again.type = 'button';
  again.onclick = () => location.reload();
  $('#wait').replaceChildren(e instanceof TypeError && /fetch/i.test(e.message) ? 'The connection broke while loading. ' : `This page could not start: ${e.message}. `, again);
}
