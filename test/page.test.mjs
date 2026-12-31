// The Rust engine as the page uses it, the numbers on "How good is it?", and the words that we do not allow ourselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { engine } from '../src/engine.js';
import { Desk } from '../src/desk.js';
import { blood, check, desk } from '../src/guard.js';
import { DAYS, people, say, words } from '../src/story.js';
const file = (f) => readFileSync(new URL('../public/' + f, import.meta.url)),
  E = await engine(['engine.wasm', 'india.json', 'july.json'].map(file)),
  R = JSON.parse(file('results.json')),
  G = await blood(file('guard.wasm'));
/** One day as the page plays it; returns the most people without power on both sides, in millions. */
function play(d, mode, stopAfterFirst = false) {
  const day = E.day(d),
    human = mode === 'advice',
    room = new Desk(G, human ? 1 : 2);
  E.clear(0);
  E.clear(1);
  const order = (k, minute) => {
    const p = E.plan(d, k);
    if (k && Math.max(...p.before) <= 1) return p;
    const facts = E.facts(d, k, p);
    if (human) assert.equal(room.send(facts).sent, false);
    const go = room.send(facts, human).sent;
    if (go) E.send(1, k, minute, human ? 30 : 0);
    return { ...p, go };
  };
  const first = order(0, day.first);
  if (stopAfterFirst) room.stop();
  const last = order(1, day.last),
    most = [0, 1].map((s) => {
      let m = 0;
      for (let t = 10; t <= day.hours * 60; t += 10) m = Math.max(m, E.moment(d, s, day.start + t).dark);
      return Math.round(m / 1e6);
    });
  return { most, holds: E.holds(d, 1), seen: E.seen(d, 1), first, last, day };
}
test('the page plays the same numbers that the results page shows', () => {
  for (const d of [0, 1])
    for (const [i, mode] of ['advice', 'switch'].entries()) {
      const r = play(d, mode),
        want = R.days[d];
      assert.deepEqual(r.most, [want.people[0], want.people[i + 1]]);
      assert.equal(Math.round(r.first.mw), want.mw);
      assert.deepEqual(
        [r.last.before[1], r.last.before[0]].map((x) => Math.round(100 * x)),
        [want.later, want.normal],
      );
      assert.equal(Math.round(r.last.mw), want.more);
      if (mode === 'switch')
        assert.deepEqual(
          [r.seen.after, r.seen.normal].map((x) => Math.round(100 * x)),
          [want.worst, want.full],
        );
    }
});
test('by phone the second day is lost, with the switch it holds, and one word from a human takes the switch back', () => {
  assert.equal(play(1, 'advice').holds, false);
  assert.equal(play(1, 'switch').holds, true);
  const r = play(1, 'switch', true);
  assert.equal(r.last.go, false);
  assert.equal(r.holds, false);
  assert.equal(r.most[0], r.most[1]);
});
test('no place loses more than a fifth of its power to the AI, and the power stations go down by as much as the homes', () => {
  for (const d of [0, 1])
    for (const k of [0, 1]) {
      E.day(d);
      E.plan(d, 0);
      const p = E.plan(d, k),
        f = E.facts(d, k, p),
        sum = (a) => a.reduce((x, y) => x + y, 0);
      f.order.forEach((x, i) => assert.ok(x >= 0 && x <= f.most[i] + 1e-6));
      assert.ok(Math.abs(sum(f.order.slice(0, f.homes)) - sum(f.order.slice(f.homes))) < 0.01);
    }
  play(1, 'switch');
  assert.ok(E.moment(1, 1, 779).served.every((v) => v >= 0.7999));
});
test('the guard in JavaScript, the reserve, says the same', () => {
  E.plan(1, 0);
  const p = E.plan(1, 1),
    f = E.facts(1, 1, p);
  assert.ok(new Desk({ desk, check }).send(f).sent);
  assert.ok(new Desk(G).send(f).sent);
});
test('what the texts say about storms is what the test of the storms found', () => {
  const S = JSON.parse(file('storm-results.json')),
    readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8'),
    storm = readFileSync(new URL('../src/storm.js', import.meta.url), 'utf8');
  assert.equal(Math.round(S.drawn.runs / S.drawn.worse), 17);
  assert.match(storm, /one of seventeen drawn storms/);
  for (const x of [
    `${S.storms.length} cyclones`,
    `${S.real.runs} runs`,
    `${S.drawn.runs} storms`,
    `${S.drawn.spread[0]} million without against ${S.drawn.spread[1]} million with the AI`,
    `better in ${S.drawn.better} of them and worse in ${S.drawn.worse}`,
    `left ${-S.real.far[1]} million more`,
    `${(-S.drawn.far[1]).toFixed(1)} million more people were dark`,
  ])
    assert.ok(readme.includes(x), x);
  for (const d of R.days) for (const x of d.people) assert.ok(readme.includes(String(x)));
  for (const [stuck, error] of [
    [0, 0.03],
    [0, 0.05],
  ])
    assert.ok(readme.includes(String(R.stress.find((x) => x.stuck === stuck && x.error === error).safe)));
});
test('the second program found the same flows and the same smallest cuts', () => {
  const C = JSON.parse(file('check.json'));
  for (const [i, d] of C.days.entries()) {
    assert.ok(d.flow < 1e-6 && d.off < 1e-6);
    d.cut.forEach((x, k) => assert.ok(Math.abs(x - d.again[k]) < 0.01));
    assert.ok(Math.max(...d.full) <= 1.0005);
    E.day(i);
    assert.equal(Math.round(E.plan(i, 0).mw), Math.round(d.cut[0])); // and the engine on the page still says so
  }
  assert.ok(C.today.flow < 1e-6 && C.today.orders > 800 && C.today.full <= 1.0005);
});
test('what the README says about accidents, the lost case, the grid and the second program is in the files', () => {
  const [F, C, S, grid] = ['free-results.json', 'check.json', 'scenes.json', 'india.json'].map((f) => JSON.parse(file(f))),
    readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8'),
    n = (x) => x.toLocaleString('en-US'),
    inside = grid.lines.filter((l) => l[2] <= 1).length, // between two voltages of one substation
    network = `${n(new Set(grid.buses.map((b) => `${b[2]},${b[3]}`)).size)} substations, ${n(grid.lines.length - inside)} lines`;
  assert.ok(readFileSync(new URL('../src/about.js', import.meta.url), 'utf8').includes(`${network}, ${n(inside)} transformers`));
  assert.equal(S.stations.worse, S.stations.tries);
  for (const x of [
    `${F.most[0].toFixed(1)} | ${F.most[1].toFixed(1)}`,
    `better in ${F.better} of ${F.cases}, worse in ${F.worse}, no real difference in ${F.same}`,
    `${F.worst} million more`,
    `worse, ${S.stations.most[1]} against ${S.stations.most[0]} million at the worst moment`,
    `${network}, ${n(inside)} transformers and ${n(grid.gens.length)} power plants`,
    `${n(C.today.states)} moments`,
    `${Math.max(C.today.flow, ...C.days.map((d) => d.flow)).toFixed(9)} MW`,
  ])
    assert.ok(readme.includes(x), x);
});
test('numbers in words', () => {
  assert.deepEqual(people(807e6), ['807', 'million without power']);
  assert.equal(people(612000)[0], '0.6');
  assert.equal(people(34200)[0], '0');
  assert.deepEqual(people(34200, 1e3), ['34,000', 'people without power']);
  assert.equal(people(3.04e6)[0], '3.0');
  assert.equal(words(0), 'Nobody');
  assert.equal(words(23.4e6), '23 million');
});
test('we never claim more than a simulation', () => {
  const root = new URL('../', import.meta.url),
    all = [...readdirSync(new URL('src/', root)).map((f) => 'src/' + f), 'index.html', 'README.md'].map((f) => [
      f,
      readFileSync(new URL(f, root), 'utf8'),
    ]);
  for (const [f, text] of all)
    for (const no of [
      /would have (saved|prevented|stopped)/i,
      /runs India.s (power )?grid/i,
      /\bfirst (ever|in the world|AI)\b/i,
      /guarantee/i,
      /provably safe/i,
    ])
      assert.ok(!no.test(text), `${f}: ${no}`);
  for (const d of [0, 1]) {
    const r = play(d, 'advice'),
      text = say.end({ ok: r.holds, mode: 'advice', seen: r.seen, last: r.last, day: r.day, d }).join(' ');
    if (r.holds) assert.match(text, /our simulation/);
    assert.match(text, /assumptions/);
    assert.doesNotMatch(text, /NaN|undefined/);
  }
  assert.equal(DAYS.length, 2);
});
test('a drawn storm: the same damage on both sides, the guard checks every order, and the numbers fit together', () => {
  const lines = E.today().length / 2,
    steps = E.storm(
      {
        line: [
          [72, 22],
          [77, 26],
          [84, 25],
        ],
      },
      5,
    ),
    room = new Desk(G);
  let orders = 0,
    gap = 0;
  for (let k = 0; k < steps; k++) {
    const a = E.step(0, null),
      left = a.served.slice(),
      b = E.step(1, (o, f) => {
        orders++;
        assert.equal(f.flow.length ** 2, f.loss.length);
        assert.equal(f.order.length, f.most.length);
        assert.ok(o.cut >= 0);
        return room.send(f).sent;
      });
    assert.equal(a.own, b.own);
    assert.ok(b.generation.length && b.generation.some((mw) => mw > 0));
    assert.equal(b.full.length, lines);
    assert.ok(a.dark >= a.own - 1 && b.dark >= b.own - 1);
    for (const v of left) assert.ok(v >= 0 && v <= 1);
    gap += a.dark - b.dark;
  }
  assert.ok(orders > 5);
  console.log('orders', orders, 'million person-hours spared', (gap / 6e6).toFixed(1));
  assert.equal(E.storm({ line: [[72, 22]] }, 5), 0);
  assert.equal(E.storm({}, 5), 0);
});
test('with nobody asking, both sides stay the same', () => {
  E.today();
  const n = E.storm(
    {
      line: [
        [80, 14],
        [80, 24],
      ],
    },
    3,
  );
  for (let k = 0; k < Math.min(n, 120); k++) assert.equal(E.step(0, null).dark, E.step(1, null).dark);
});
test('the live wind: a calm day harms nothing, a storm over Gujarat does', () => {
  const at = [];
  for (let x = 69; x <= 90; x += 3) for (let y = 9; y <= 33; y += 3) at.push([x, y]);
  const calm = E.wind(at.map(([x, y]) => [x, y, [8, 9, 14.9]])),
    wild = E.wind(at.map(([x, y]) => [x, y, x < 74 && y > 20 && y < 26 ? [30, 35, 30] : [5, 5, 5]]));
  assert.equal(calm.windy, 0);
  assert.equal(calm.trips, 0);
  assert.ok(wild.windy > 10 && wild.trips > 0.5 && wild.tight <= wild.windy);
  assert.throws(() => E.wind([]));
});

globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} }); // the page's own files ask for the size of the screen
const { tight } = await import('../src/turn.js'),
  { lines } = await import('../src/sheet.js'),
  { Ways, named } = await import('../src/way.js');
const byHand = (give) => {
  const p = E.hand(1, give),
    f = E.facts(1, 3, p);
  const say = G.check(f)[0];
  return { p, f, say, ok: say === 0 };
};
test('by hand: one state is not enough, three are, and nobody can pull more than a fifth', () => {
  E.day(1);
  E.clear(1);
  const none = byHand([]),
    one = byHand([['Punjab', 0.125]]),
    three = byHand([
      ['Punjab', 0.125],
      ['Haryana', 0.1875],
      ['Uttar Pradesh', 0.0834],
    ]);
  assert.deepEqual([none.ok, one.ok, three.ok], [false, false, true]);
  assert.ok(Math.abs(three.p.mw - 2518) < 5, `${three.p.mw}`);
  assert.equal(Math.round(byHand([['Delhi', 5]]).p.mw), Math.round(byHand([['Delhi', 0.2]]).p.mw));
  assert.equal(byHand([['Delhi', -1]]).p.mw, 0);
  assert.throws(() => E.hand(1, [['Delhi', 'x']]));
});
test('the bar under the guard and the guard itself agree, whatever is pulled', () => {
  E.day(1);
  E.clear(1);
  const states = E.states(1).map((s) => s[0]);
  let yes = 0,
    seed = 7;
  const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 120; k++) {
    const { f, ok, say } = byHand(states.map((s) => [s, (luck() * 0.2 * (k % 4)) / 3])),
      t = tight(f);
    assert.ok([0, 3, 5, 6].includes(say), `${say}`);
    if (say !== 3 && Math.abs(t.full - 1) > 1e-6) assert.equal(ok, t.full < 1, `${t.full}`);
    yes += ok;
  }
  assert.ok(yes > 10 && yes < 110, `${yes} of 120`);
});
test('the sheet shows the same numbers as the guard gets', () => {
  E.day(1);
  E.clear(1);
  const { p, f } = byHand([
      ['Punjab', 0.2],
      ['Haryana', 0.2],
      ['Uttar Pradesh', 0.1],
    ]),
    rows = lines({ ...f, names: p.lines }),
    t = tight(f);
  assert.equal(rows.length, f.flow.length);
  for (const r of rows) assert.ok(r.worst >= r.now - 1e-9 && r.now <= r.limit + 1e-6);
  assert.ok(rows.every((r) => r.worst <= Math.max(r.after, r.limit) * Math.max(1, t.full) + 1e-6));
  assert.ok(p.mw > 0);
});
test('from a town back to a power station: the way follows the power and never turns in a circle', () => {
  const grid = JSON.parse(file('india.json')),
    day = E.day(1),
    ways = new Ways(grid);
  ways.lines(day.lines, day.limits);
  const reading = E.moment(1, 0, 0);
  let found = 0;
  for (let i = 0; i < grid.buses.length; i += 7) {
    const w = ways.back(i, reading);
    assert.equal(new Set(w.places).size, w.places.length);
    assert.equal(w.places.length, w.lines.length + 1);
    found += !!w.station;
    assert.doesNotMatch(ways.tell(w, true), /undefined|NaN/);
  }
  assert.ok(found / (grid.buses.length / 7) > 0.5, `${found}`);
  assert.equal(named('PANIPAT TPS'), 'Panipat');
});
test('the switch does at once what the phone has not reached yet, and the guard gets the true picture', () => {
  const day = E.day(1),
    off = (t) => E.moment(1, 1, t).dark;
  E.clear(1);
  E.plan(1, 0);
  E.send(1, 0, day.first, 30);
  const early = off(day.first + 10),
    full = early * 3,
    most = off(day.last);
  assert.ok(Math.abs(most - full * 0.9) < 10); // 27 of 30 minutes
  E.hurry(1, day.last);
  assert.ok(Math.abs(off(day.first + 10) - early) < 10);
  assert.ok(Math.abs(off(day.last) - full) < 10); // nothing changes before, all is done after
  const p = E.plan(1, 1);
  E.send(1, 1, day.last, 0);
  assert.ok(E.holds(1, 1));
  assert.ok(p.before[1] > 1);
  E.hurry(1, day.last);
  assert.ok(E.holds(1, 1));
});
test('by hand the same ten percent count as for the AI, and nobody is told "the same" who did better', () => {
  E.day(1);
  E.clear(1);
  const { f, ok } = byHand([
    ['Uttar Pradesh', 0.09],
    ['Punjab', 0.2],
    ['Rajasthan', 0.03],
    ['Haryana', 0.2],
  ]);
  assert.ok(ok);
  assert.equal(new Desk(G).send(f).sent, false); // so the page asks the desk
  const less = byHand([
      ['Punjab', 0.05],
      ['Haryana', 0.2],
      ['Delhi', 0.2],
    ]),
    ai = E.plan(1, 2);
  assert.ok(less.ok && less.p.mw < ai.mw);
  assert.equal(R.spare, 0.05); // the AI keeps five percent in reserve, a human need not
});
test('small cuts keep their true share on the sheet', () => {
  E.day(1);
  const { p } = byHand([['Himachal Pradesh', 0.0020833]]),
    use = Object.fromEntries(E.states(1)),
    [s, mw] = p.states[0];
  assert.equal(((100 * mw) / use[s]).toFixed(1), '0.2');
});
test('a line that had tripped before the last reading is not drawn as if it were there', () => {
  const day = E.day(1),
    gone = day.ties.filter((t) => t.last === null);
  assert.ok(gone.length);
  const { full } = E.moment(1, 0, day.last);
  for (const t of gone) assert.ok(full[t.line] < -9);
});
test('July generation follows each side through cuts and the blackout, and Mihan stays idle', () => {
  const grid = JSON.parse(file('india.json')),
    ways = new Ways(grid);
  for (const d of [0, 1]) {
    const day = E.day(d);
    ways.lines(day.lines, day.limits);
    E.clear(0);
    E.clear(1);
    const before = E.moment(d, 0, day.first);
    assert.equal(before.generation[242], 0);
    assert.notEqual(ways.back(401, before).station, grid.gens[242]);
    const sum = (r) => r.generation.reduce((a, b) => a + b),
      all = sum(before),
      first = E.plan(d, 0);
    E.send(1, 0, day.first, 0);
    assert.ok(Math.abs(all - sum(E.moment(d, 1, day.first)) - first.mw) < 1e-6);
    E.plan(d, 1);
    E.send(1, 1, day.last, 0);
    assert.equal(E.moment(d, 0, day.trip).generation[110], 0);
    assert.ok(E.moment(d, 1, day.trip).generation[110] > 0);
  }
});
test('in 2012 no light comes from a solar park, and the south is another grid', () => {
  const grid = JSON.parse(file('india.json')),
    day = E.day(1),
    ways = new Ways(grid);
  ways.lines(day.lines, day.limits);
  const reading = E.moment(1, 0, 0);
  for (let i = 0; i < grid.buses.length; i++) {
    const w = ways.back(i, reading);
    if (w.station)
      assert.ok(['coal', 'gas', 'hydro', 'nuclear', 'biomass', 'oil'].includes(w.station[1]), w.station[1]);
    if (['Telangana', 'Kerala'].includes(grid.buses[i][4])) assert.match(ways.tell(w, true), /a grid of its own/);
  }
});
test('the last card has words for every way a day can go', () => {
  for (const d of [0, 1])
    for (const mode of ['advice', 'switch', 'you'])
      for (const ok of [true, false])
        for (const gone of [true, false])
          for (const orders of [[], [0], [0, 1]])
            for (const stopped of [true, false]) {
              const last = orders.length || (d && !gone && mode === 'advice') ? { mw: 473 } : undefined;
              if (!ok && !last && !gone && !stopped && mode !== 'you') continue; // this cannot happen
              const text = say
                .end({
                  ok,
                  mode,
                  stopped,
                  late: gone && !stopped,
                  orders,
                  last,
                  seen: { normal: 1.1, after: 0.9 },
                  day: E.day(d),
                  d,
                })
                .join(' ');
              assert.doesNotMatch(text, /undefined|NaN/);
            }
});
test('exactly ten percent is allowed, for the AI and for a human', () => {
  const states = (E.day(1), E.states(1).map((s) => s[0]));
  for (const share of [0.1, 0.05 + 0.05, 0.03 + 0.07])
    assert.ok(new Desk(G).send(byHand(states.map((s) => [s, share])).f).sent);
});

test('a storm keeps its lines exact enough to say which plant feeds a town', async () => {
  const { StormRun } = await import('../src/storm.js'),
    r = new StormRun(E, G, { line: [[88, 14], [87.5, 18], [87.6, 22]] }, null, 1),
    step = E.step,
    real = [];
  E.step = (side, ask) => {
    const x = step.call(E, side, ask);
    real[side] = Float64Array.from(x.full);
    return x;
  };
  try {
    r.next();
  } finally {
    E.step = step;
  }
  for (const side of [0, 1])
    r.frame(side, 0).full.forEach((x, l) => assert.ok(real[side][l] < -9 ? x < -9 : Math.abs(x - real[side][l]) < 0.001, `${x} ${real[side][l]}`));
});
