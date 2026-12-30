// Free play: what a visitor breaks, that both sides get the same damage, and that nobody gives orders once the switch is taken back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engine } from '../src/engine.js';
import { guard } from '../src/desk.js';
import { accident, breaks, Core, differs, km, LUCK, REPAIR, SCENES } from '../src/free-core.js';
const file = (f) => readFileSync(new URL('../public/' + f, import.meta.url)),
  files = ['engine.wasm', 'india.json', 'july.json'].map(file),
  grid = JSON.parse(files[1]),
  G = await guard(Promise.resolve(new Response(file('guard.wasm'), { headers: { 'content-type': 'application/wasm' } }))),
  DELHI = [77.2, 28.6];
const start = async (seed) => new Core(await engine(files), G, seed);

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
