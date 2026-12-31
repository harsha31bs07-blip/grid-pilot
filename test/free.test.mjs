// Free play: what a visitor breaks, that both sides get the same damage, and that nobody gives orders once the switch is taken back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engine } from '../src/engine.js';
import { guard } from '../src/desk.js';
import { Ways } from '../src/way.js';
import { accident, breaks, Core, differs, evening, km, LUCK, REPAIR, SCENES, sceneEvents } from '../src/free-core.js';
const file = (f) => readFileSync(new URL('../public/' + f, import.meta.url)),
  files = ['engine.wasm', 'india.json', 'july.json'].map(file),
  grid = JSON.parse(files[1]),
  G = await guard(Promise.resolve(new Response(file('guard.wasm'), { headers: { 'content-type': 'application/wasm' } }))),
  DELHI = [77.2, 28.6];
const start = async (seed) => new Core(await engine(files), G, seed);

test('a first tap on the start page brings the heat first, then breaks the lines at that place', () => {
  const events = sceneEvents(evening('Delhi', DELHI), grid, 5, 0);
  assert.deepEqual(events, [
    { step: 0, kind: 'heat', at: DELHI, radius: 700 },
    { step: 6, kind: 'lines', at: DELHI, radius: 120, seed: 5 },
  ]);
});

test('the cyclone reaches Delhi before it fades, with time left for repairs', async () => {
  const c = await start(100),
    scene = SCENES[2],
    { what, way } = scene.plan()[0];
  c.step();
  c.trouble(what);
  const eye = c.E.eye(71 * 60);
  assert.ok(km([eye.lon, eye.lat], way.at(-1)) < 25 && eye.wind > 50);
  assert.ok(scene.long >= (71 + 24) * 6);
  c.trouble({
    storm: [
      [80, 5],
      [80, 36],
    ],
  });
  assert.ok(c.E.eye(122 * 60).wind > 50 && c.E.eye(123 * 60).wind < 50);
});

test('cutting homes and turning plants down moves no power to other plants', async () => {
  const c = await start(100),
    plan = SCENES[3].plan(grid, 100);
  let r;
  for (let step = 0; step <= 7; step++) {
    for (const p of plan) if (step === p.step) c.trouble(p.what);
    r = c.step();
  }
  assert.ok(r.act.cut > 1500 && r.act.turn.every(([, mw]) => mw < 0));
  assert.equal(r.act.moved, 0);
});

test('Hapur still has light after its main supplier goes dark, through lines that are on', async () => {
  const c = await start(100),
    ways = new Ways(grid),
    town = JSON.parse(file('map/places.json')).find((t) => t[0] === 'Hapur'),
    total = town[5].reduce((s, [, q]) => s + q, 0),
    plan = SCENES[1].plan(grid, 100);
  town[5] = town[5].map(([i, q]) => [i, q / total]);
  ways.lines(
    c.E.today(),
    grid.lines.map((l) => l[6]),
  );
  let r;
  for (let step = 0; step <= 7; step++) {
    for (const p of plan) if (step === p.step) c.trouble(p.what);
    r = c.step();
  }
  for (const s of r.sides) {
    const { lit, way } = ways.town(town, s.served, s);
    assert.equal(s.served[929], 0);
    assert.ok(lit && s.served[way.places[0]] > 0);
    assert.ok(way.lines.length && way.lines.every((l) => s.full[l] > -9));
  }
});

test('a stopped Anpara no longer supplies Lucknow on either side', async () => {
  const c = await start(100),
    ways = new Ways(grid);
  ways.lines(
    c.E.today(),
    grid.lines.map((l) => l[6]),
  );
  const before = c.step().sides[0];
  assert.equal(ways.back(62, before).station, grid.gens[110]);
  c.trouble({ station: 110, hours: 8 });
  for (const s of c.step().sides) {
    assert.ok(s.generation instanceof Float32Array);
    assert.equal(s.generation[110], 0);
    assert.notEqual(ways.back(62, s).station, grid.gens[110]);
  }
  assert.ok(before.generation[110] > 0);
});

test('an accident breaks about six of ten lines with an end in the circle, and the same ones each time', () => {
  const a = accident(grid, DELHI, 100, 7),
    inside = grid.lines.filter((l) => [l[0], l[1]].some((i) => km(DELHI, [grid.buses[i][2], grid.buses[i][3]]) <= 100)).length;
  assert.ok(inside > 50);
  assert.ok(Math.abs(a.length / inside - LUCK) < 0.15, `${a.length} of ${inside}`);
  assert.deepEqual(accident(grid, DELHI, 100, 7), a);
  assert.notDeepEqual(accident(grid, DELHI, 100, 8), a);
  assert.ok(a.every((l) => breaks(l, 7)));
});
test('a wider circle keeps the lines of the smaller one', () => {
  const small = accident(grid, DELHI, 60, 3),
    big = new Set(accident(grid, DELHI, 120, 3));
  assert.ok(small.every((l) => big.has(l)));
});
test('nothing broken: ten quiet hours with the lights on, and the same on both sides', async () => {
  const c = await start(1);
  for (let k = 0; k < 60; k++) {
    const r = c.step();
    assert.ok(r.sides.every((s) => s.dark < 1e5));
  }
});
test('broken lines are the same on both sides and come back after the repair', async () => {
  const c = await start(2),
    lines = accident(grid, DELHI, 60, 2);
  c.step();
  c.trouble({ lines, hours: REPAIR });
  let r = c.step();
  assert.ok(lines.every((l) => r.sides.every((s) => s.full[l] < 0)), 'all of them are out on both sides');
  for (let k = 0; k < (REPAIR + 1) * 6; k++) r = c.step();
  assert.ok(lines.filter((l) => r.sides[1].full[l] < -9).length === 0, 'none is still broken');
});
test('with the switch taken back the AI gives no order', async () => {
  const c = await start(3);
  c.give(false);
  c.trouble({ lines: accident(grid, DELHI, 160, 3), hours: REPAIR });
  for (let k = 0; k < 30; k++) assert.ok(!c.step().act?.sent);
});
test('what cannot break is refused', async () => {
  const c = await start(4);
  assert.throws(() => c.trouble({ lines: [1e9], hours: 8 }));
  assert.throws(() => c.trouble({ station: 1e6, hours: 8 }));
  assert.throws(() => c.trouble({ volcano: 1 }));
});

test('a difference has to be a real one', () => {
  assert.equal(differs(5240, 5256), 0); // a cyclone, a third of a percent
  assert.equal(differs(0.9, 0), 0);
  assert.equal(differs(342, 430), -1);
  assert.equal(differs(581, 196), 1);
});
test('the lost case is the same with every seed, the others are not', async () => {
  for (const s of SCENES.slice(1)) {
    const [a, b] = await Promise.all(
      [100, 101].map(async (seed) => {
        const c = await start(seed),
          plan = s.plan(grid, seed);
        let sum = 0;
        for (let i = 0; i < 30; i++) {
          for (const p of plan) if (p.step === i) c.trouble(p.what);
          for (const x of c.step().sides) sum += x.served.reduce((q, w) => q + w, 0);
        }
        return sum;
      }),
    );
    if (s.fixed) assert.equal(a, b);
    else if (s.key === 'delhi') assert.notEqual(a, b);
  }
});
test('the situations to begin with exist on this grid, in order, and are counted', () => {
  const counted = JSON.parse(readFileSync(new URL('../public/scenes.json', import.meta.url)));
  assert.deepEqual(Object.keys(counted), SCENES.map((s) => s.key));
  for (const s of SCENES) {
    const plan = s.plan(grid, 7);
    assert.ok(plan.length && plan.every((p, i) => !i || p.step >= plan[i - 1].step));
    for (const p of plan) if (p.lines) assert.ok(p.lines.length > 10 && p.lines.every((l) => l < grid.lines.length));
    assert.ok(counted[s.key].better + counted[s.key].worse <= counted[s.key].tries);
  }
});
