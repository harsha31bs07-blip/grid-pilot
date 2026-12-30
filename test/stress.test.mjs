// Free play through the same WebAssembly door and desk as the worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engine } from '../src/engine.js';
import { guard } from '../src/desk.js';
import { accident, Core } from '../src/free-core.js';

const file = (f) => readFileSync(new URL('../public/' + f, import.meta.url)),
  files = ['engine.wasm', 'india.json', 'july.json'].map(file),
  grid = JSON.parse(files[1]),
  people = grid.buses.reduce((sum, b) => sum + b[5], 0),
  G = await guard(Promise.resolve(new Response(file('guard.wasm')))),
  seed = 1977,
  delhi = [77.2, 28.6];

async function watch(t) {
  const load = t.mock.method(WebAssembly, 'instantiate'),
    E = await engine(files),
    { instance } = await load.mock.calls[0].result;
  load.mock.restore();
  return { E, memory: instance.exports.memory };
}

function finite(x) {
  if (ArrayBuffer.isView(x)) {
    for (let i = 0; i < x.length; i++) if (!Number.isFinite(x[i])) assert.fail(`index ${i}: ${x[i]}`);
  } else if (typeof x === 'number') assert.ok(Number.isFinite(x));
  else if (x && typeof x === 'object') Object.values(x).forEach(finite);
}

function sound(s) {
  finite(s);
  assert.ok(s.dark >= 0 && s.dark <= people);
  assert.equal(s.served.length, grid.buses.length);
  assert.equal(s.full.length, grid.lines.length);
  assert.equal(s.generation.length, grid.gens.length);
  for (const x of s.served) if (x < 0 || x > 1) assert.fail(`served ${x}`);
}

function troubles() {
  let state = seed;
  const pick = (n) => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) % n),
    place = () => grid.buses[pick(grid.buses.length)].slice(2, 4);
  return Array.from({ length: 100 }, (_, i) => {
    const at = place();
    switch (i % 4) {
      case 0:
        return { lines: accident(grid, at, 40 + pick(161), i), hours: 2 };
      case 1:
        return { heat: [...at, 200 + pick(501), 0.2] };
      case 2:
        return { station: pick(grid.gens.length), hours: 8 };
      case 3:
        return { storm: [at, place()] };
    }
  });
}

test('200 hours with 100 troubles, taking the switch back and giving it again', async (t) => {
  const { E, memory } = await watch(t),
    c = new Core(E, G, seed),
    { step, eye } = E;
  // Check the doubles and guard inputs before the worker rounds or drops them.
  E.step = (side, ask) => {
    const s = step(
      side,
      ask &&
        ((o, facts) => {
          finite([o, facts]);
          return ask(o, facts);
        }),
    );
    sound(s);
    return s;
  };
  E.eye = (minute) => {
    const e = eye(minute);
    finite(e);
    return e;
  };
  let warm, peak = 0;
  for (const what of troubles()) {
    c.trouble(what);
    for (let k = 0; k < 12; k++) {
      if (k === 6) c.give(!c.on);
      const r = c.step();
      finite(r);
      if (!c.on) assert.equal(r.act, null);
      assert.equal(r.sides[0].own, r.sides[1].own);
      // Protection may open extra lines on one side. Damage itself is shared.
      for (const l of what.lines ?? [])
        for (const s of r.sides) assert.equal(s.full[l], -99, `line ${l}, step ${r.step}`);
      const bytes = memory.buffer.byteLength;
      peak = Math.max(peak, bytes);
      if (r.step === 120) warm = bytes;
      if (r.step > 120) assert.equal(bytes, warm, `memory at step ${r.step}`);
    }
  }
  assert.equal(c.steps, 1200);
  assert.ok(c.orders > 0);
  t.diagnostic(`Peak WebAssembly memory ${peak} bytes (${peak / 1048576} MiB)`);
});

test('every line out, then a fresh grid with every plant out', async () => {
  const E = await engine(files),
    lines = new Core(E, G, seed);
  lines.trouble({ lines: grid.lines.map((_, i) => i), hours: 8 });
  for (const s of lines.step().sides) {
    sound(s);
    assert.ok(s.full.every((x) => x === -99));
  }
  const plants = new Core(E, G, seed);
  grid.gens.forEach((_, station) => plants.trouble({ station, hours: 8 }));
  for (const s of plants.step().sides) {
    sound(s);
    assert.ok(s.generation.every((x) => x === 0));
  }
});

test('repeat a break and a stop while both are out, with heat on heat', async () => {
  const c = new Core(await engine(files), G, seed);
  for (let i = 0; i < 13; i++) {
    if (i === 0 || i === 6) {
      const hours = i ? 1 : 1.5;
      c.trouble({ lines: [5], hours });
      c.trouble({ station: 110, hours });
      c.trouble({ station: 371, hours });
      c.trouble({ heat: [...delhi, 200, 0.2] });
    }
    for (const s of c.step().sides) {
      sound(s);
      assert.equal(s.full[5] === -99, i < 12);
      // Coal follows demand. Kudankulam restarts at a fixed rate on a live bus.
      if (i < 12) assert.equal(s.generation[110], 0);
      assert.equal(s.generation[371] === 0, i < 12);
    }
  }
});

test('at sea and on land, a circle of 0 or 200 km still breaks a line', async () => {
  const E = await engine(files);
  for (const bad of [-1, Infinity, NaN]) assert.throws(() => accident(grid, delhi, bad, seed), RangeError);
  assert.throws(() => accident(grid, [NaN, 22], 200, seed), RangeError);
  assert.throws(() => accident(grid, delhi, 200, NaN), RangeError);
  for (const at of [[65, 8], delhi]) {
    for (const radius of [0, 200]) {
      const lines = accident(grid, at, radius, seed),
        c = new Core(E, G, seed);
      if (at === delhi && radius) assert.ok(lines.length > 1);
      else assert.equal(lines.length, 1);
      c.trouble({ heat: [...at, radius, 0.2] });
      c.trouble({ lines, hours: 8 });
      for (const s of c.step().sides) {
        sound(s);
        assert.ok(lines.every((l) => s.full[l] === -99));
      }
    }
  }
});

test('cyclones of two points, 500 points, equal points and one far out at sea', async () => {
  const E = await engine(files),
    sea = [[45, -20], [48, -18]],
    ways = [
      [[80, 14], delhi],
      Array.from({ length: 500 }, (_, i) => [80, 14 + i / 50]),
      [delhi, delhi],
      sea,
    ];
  for (const storm of ways) {
    const c = new Core(E, G, seed);
    c.trouble({ storm });
    for (let i = 0; i < 12; i++) {
      const r = c.step();
      r.sides.forEach(sound);
      finite(r.eye);
      if (i === 5) assert.equal(r.eye.wind, 59);
      if (storm === sea) assert.ok(r.sides.every((s) => s.own === 0 && !s.full.includes(-99)));
    }
  }
});

function reading(c) {
  const r = c.step();
  if (r.act) delete r.act.ms; // elapsed time on the laptop
  return r;
}

test('a refused call leaves the next step identical to an untouched engine', async () => {
  const E = await engine(files),
    other = await engine(files),
    refused = (call) =>
      assert.throws(call, (e) => e instanceof Error && !(e instanceof WebAssembly.RuntimeError) && !!e.message);
  for (const call of [
    () => E.step(0),
    () => E.tick(),
    () => E.trouble({ station: 1, hours: 1 }),
    () => E.eye(0),
    () => E.plan(1, 1),
    () => E.facts(0, 0, {}),
    () => E.moment(0, 0, 1),
  ]) refused(call);
  const c = new Core(E, G, seed),
    control = new Core(other, G, seed);
  for (const game of [c, control]) {
    game.trouble({ storm: [[80, 14], delhi] });
    game.trouble({ lines: [5], hours: 8 });
  }
  const same = () => assert.deepEqual(reading(c), reading(control)),
    reject = (call) => {
      refused(call);
      same();
    };
  same();
  for (const bad of [-1, 0.5, NaN, Infinity, -Infinity, 2 ** 32]) {
    reject(() => E.free(bad));
    reject(() => E.step(bad));
    reject(() => c.trouble({ lines: [0, bad], hours: 8 }));
    reject(() => c.trouble({ station: bad, hours: 8 }));
  }
  for (const what of [
    { lines: [0, grid.lines.length], hours: 8 },
    { station: grid.gens.length, hours: 8 },
    { lines: [], hours: 8 },
    { station: 0, hours: -1 },
    { lines: [0], hours: Infinity },
    { station: 0, hours: Number.MAX_VALUE },
    { heat: [] },
    { heat: [NaN, 20, 200, 0.2] },
    { heat: [...delhi, -1, 0.2] },
    { heat: [...delhi, 200, NaN] },
    { heat: [...delhi, Infinity, 0.2] },
    { storm: [] },
    { storm: [delhi] },
    { storm: [delhi, [80, Infinity]] },
    { storm: [delhi, [80, 1e300]] },
    { lines: [], station: 1, hours: 8 },
  ]) reject(() => c.trouble(what));
  assert.deepEqual(E.day(0), other.day(0));
  for (const call of [
    () => E.step(2),
    () => E.step(1, true),
    () => E.eye(NaN),
    () => E.wind(Array(4).fill([80, 15, [NaN]])),
    () => E.day(2),
    () => E.hand(1, NaN),
    () => E.plan(1, 4),
    () => E.clear(-1),
    () => E.send(0, 4, 0, 1),
    () => E.send(0, 1, Infinity, 1),
    () => E.hurry(2, 1),
    () => E.holds(1, 2),
    () => E.seen(0, -1),
    () => E.moment(0, NaN, 1),
    () => E.moment(0, 0, NaN),
  ]) reject(call);
  // The standalone storm API uses zero steps as its error result.
  for (const way of [{ line: [] }, { points: [] }, { line: [delhi, [NaN, 15]] }]) {
    assert.equal(E.storm(way, seed), 0);
    same();
  }
  finite(E.eye(1e30));
  assert.deepEqual(E.day(1), other.day(1));
  for (const k of [0, 1]) {
    const p = E.plan(1, k);
    refused(() => E.facts(1, k, { ...p, total: NaN }));
    assert.deepEqual(E.facts(1, k, p), other.facts(1, k, other.plan(1, k)));
    E.send(0, k, 750, 0);
    other.send(0, k, 750, 0);
  }
  assert.deepEqual(E.moment(1, 0, 777), other.moment(1, 0, 777));
});

test('same seed, same troubles, two engines and a restart', async () => {
  const E = await engine(files),
    plan = troubles().slice(0, 4);
  function play(e) {
    const frames = [],
      raw = {
        ...e,
        step(side, ask) {
          const s = e.step(side, ask);
          frames.push({ ...s, full: s.full.slice(), served: s.served.slice(), generation: s.generation.slice() });
          return s;
        },
      },
      c = new Core(raw, G, seed);
    for (const what of plan) {
      c.trouble(what);
      for (let k = 0; k < 12; k++) frames.push(reading(c));
    }
    assert.ok(c.orders > 0);
    return frames;
  }
  const before = play(E);
  assert.deepEqual(play(await engine(files)), before);
  assert.deepEqual(play(E), before);
});

test('new views after WebAssembly grows, including an order and the next reading', async (t) => {
  const { E, memory } = await watch(t),
    other = await engine(files);
  E.free(seed);
  other.free(seed);
  const a = E.step(0);
  assert.deepEqual(a, other.step(0));
  memory.grow(1);
  assert.equal(a.served.byteLength, 0);
  const b = E.step(1);
  for (const v of [b.served, b.full, b.generation]) assert.equal(v.buffer, memory.buffer);
  assert.deepEqual(b, other.step(1));
  assert.deepEqual(E.day(1), other.day(1));
  const p = E.plan(1, 0);
  memory.grow(1);
  assert.deepEqual(E.facts(1, 0, p), other.facts(1, 0, other.plan(1, 0)));
  assert.deepEqual(E.moment(1, 0, 750), other.moment(1, 0, 750));
  assert.equal(E.step(0).full.length, grid.lines.length);
});

test.todo('two breaks in one step: an hour replaces eight hours on line 5', async () => {
  const c = new Core(await engine(files), G, seed);
  for (const hours of [8, 1]) c.trouble({ lines: [5], hours });
  for (let k = 1; k <= 48; k++) {
    for (const s of c.step().sides) assert.equal(s.full[5], -99, `step ${k}`);
  }
});

test.todo('a cyclone shortens the eight-hour accident repair on line 3135 to 29 steps', async () => {
  const c = new Core(await engine(files), G, seed);
  c.give(false);
  c.trouble({ storm: [[73.35088, 21.2391], [72.77791, 23.02361]] });
  for (let k = 0; k < 12; k++) c.step();
  c.trouble({ lines: [3135], hours: 8 });
  for (let k = 1; k <= 48; k++) {
    for (const s of c.step().sides) assert.equal(s.full[3135], -99, `step ${k}`);
  }
});
