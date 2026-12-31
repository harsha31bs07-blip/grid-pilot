import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engine } from '../src/engine.js';
import { guard } from '../src/desk.js';
import { accident, Core, damage, REPAIR, SCENES, sceneEvents } from '../src/free-core.js';
import { read, write } from '../src/link.js';

const file = (f) => readFileSync(new URL('../public/' + f, import.meta.url)),
  files = ['engine.wasm', 'india.json', 'july.json'].map(file),
  grid = JSON.parse(files[1]),
  G = await guard(Promise.resolve(new Response(file('guard.wasm')))),
  seed = 742106,
  lines = { step: 6, kind: 'lines', at: [77.201234567891, 28.612], radius: 110.3576883, seed: seed + 1 },
  plant = { step: 6, kind: 'station', station: 110 },
  heat = { step: 0, kind: 'heat', at: [77.2, 28.6], radius: 700 },
  storm = {
    step: 12,
    kind: 'storm',
    way: [
      [82.13, 14.49],
      [79.51, 18],
      [78, 22],
      [77, 29],
    ],
  },
  mix = [heat, lines, plant, { step: 9, kind: 'give', on: false }, storm, { step: 18, kind: 'give', on: true }];

test('a link carries just the inputs, in order, including the seed of each accident', () => {
  for (const events of [mix, ...SCENES.map((s) => sceneEvents(s, grid, seed, 4))]) {
    const text = write(seed, events);
    assert.match(text, /^1~[A-Za-z0-9_.~-]+$/);
    assert.ok(text.length < 400);
    assert.deepEqual(read(text), { seed, events });
  }
  assert.equal(write(seed, [{ ...lines, lines: [999], name: 'Delhi' }]), write(seed, [lines]));
  assert.equal(
    read(write(seed, [{ ...plant, station: grid.gens.length - 1 }])).events[0].station,
    grid.gens.length - 1,
  );
});

test('broken or unreasonable links do not start a simulation', () => {
  for (const text of [
    null,
    {},
    '',
    '2~1~0_station_10',
    '1~1',
    '1~NaN~0_station_10',
    '1~4294967296~0_station_10',
    '1~1~0_lines_77_28_100',
    '1~1~0_lines_77_28_100_1_345',
    '1~1~0_lines_77_28_100_-1',
    '1~1~0_lines_77_28_201_1',
    '1~1~0_heat_77_28_NaN',
    '1~1~0_heat_77_28_Infinity',
    '1~1~0_heat_177_28_100',
    '1~1~0_heat_77_-28_100',
    '1~1~0_heat_77_28_0',
    '1~1~1.5_station_50',
    '1~1~0_station_-1',
    '1~1~0_station_' + grid.gens.length,
    '1~1~0_station_',
    '1~1~0_lava_1',
    '1~1~0_station_9~0_give_2',
    '1~1~0_give_1',
    '1~1~2_station_0~1_station_1',
    '1~1~999999_station_10',
    '1~1~0_station_1%',
    '1~1~0_storm_8000_2000',
    '1~1~0_storm_8000_2000_8100_2100_80',
    '1~1~0_storm_8000_2000_8100_8800',
    '1~1~0_storm' + '_8000_2000'.repeat(257),
    '1~1' + '~0_station_0'.repeat(65),
    '1~1' + '~0_station_0'.repeat(2000),
  ])
    assert.equal(read(text), null, String(text).slice(0, 60));
});

function byHand(c, e) {
  if (e.kind === 'give') c.give(e.on);
  if (e.kind === 'lines') c.trouble({ lines: accident(grid, e.at, e.radius, e.seed), hours: REPAIR });
  if (e.kind === 'heat') c.trouble({ heat: [...e.at, e.radius, 0.2] });
  if (e.kind === 'station') c.trouble({ station: e.station, hours: REPAIR });
  if (e.kind === 'storm') c.trouble({ storm: e.way });
}

for (const events of [[lines], [plant], [heat], [storm], mix]) {
  test(`same on both sides for 120 steps: ${events.map((e) => e.kind).join(', ')}`, async () => {
    const link = read(write(seed, events)),
      hand = new Core(await engine(files), G, seed),
      replay = new Core(await engine(files), G, link.seed);
    for (let step = 0; step < 120; step++) {
      for (const e of events) if (e.step === step) byHand(hand, e);
      for (const p of link.events) {
        if (p.step !== step) continue;
        if (p.kind === 'give') replay.give(p.on);
        else replay.trouble(damage(grid, p));
      }
      const a = hand.step(),
        b = replay.step();
      // Only the guard's wall clock can differ.
      if (a.act) delete a.act.ms;
      if (b.act) delete b.act.ms;
      assert.deepEqual(b, a, `step ${step + 1}`);
    }
  });
}
