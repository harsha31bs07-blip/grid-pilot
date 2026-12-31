import test from 'node:test';
import assert from 'node:assert/strict';
import { Ways } from '../src/way.js';

globalThis.matchMedia ??= () => ({ matches: false });
const { Feed } = await import('../src/feed.js');
const { Spot } = await import('../src/spot.js');

function feed(t, past = false, state = 'Uttar Pradesh') {
  const grid = {
      buses: [0, 3.5, 5.75].map((lat) => ['', '', 80, lat, state]),
      gens: [
        [1, 'coal', 'ANPARA TPS', 2000],
        [2, 'coal', 'SINGRAULI', 1000],
        [0, 'hydro', 'URI', 2000],
        [1, 'hydro', 'URI', 500],
      ],
    },
    ways = new Ways(grid),
    map = { sides: [{}, {}], panes: [] },
    box = {},
    p = {},
    button = {};
  ways.lines([1, 0, 2, 0], [100, 100]);
  globalThis.document = { querySelector: (q) => ({ '#feed': box, '#feed p': p, '#feed button': button })[q] };
  t.after(() => delete globalThis.document);
  const names = [past ? 'In 2012' : 'Without the AI', 'With the AI'],
    f = new Feed(map, ways, () => {}, () => names);
  f.set(
    [
      'Town',
      state,
      0,
      0,
      100,
      [
        [0, 0.9],
        [1, 0.1],
      ],
    ],
    past,
  );
  const read = (a, b = a) => {
    const readings = [a, b];
    readings.forEach((r, k) => (map.sides[k].goal = r.served));
    f.paint(null, 0, readings);
    return p.textContent;
  };
  return { f, read, box, button, names };
}
const left = { served: [1, 1], full: [0.8, 0.1], generation: [100, 100, 1] },
  right = { ...left, full: [0.1, 0.8] },
  off = { served: [0, 0], full: [-99, -99], generation: [0, 0, 0] };

test('follow the biggest contribution now, clear a missing live way and retain a dark one', (t) => {
  const { f, read, box, button } = feed(t);
  read(left);
  assert.deepEqual(f.on.way[0].lines, [0]);
  read({ ...left, served: [0.02, 1], full: [-99, -99] });
  assert.deepEqual(f.on.way[0].places, [1]);
  assert.ok(button.hidden);
  read(left);
  read(off);
  assert.deepEqual(f.on.way[0].lines, [0]);
  assert.equal(f.on.lit[0], false);
  read({ ...off, served: [1, 0] });
  assert.deepEqual(f.on.way, [null, null]);
  assert.ok(box.hidden);
});

test('the same plant gets one sentence, different sources get a line each', (t) => {
  const { read, button } = feed(t);
  assert.equal(read(left), 'Its strongest line leads back over 390 km to Anpara, a coal power plant.');
  const second = 'With the AI: over 640 km from Singrauli, a coal power plant.';
  assert.equal(read(left, right), 'Without the AI: over 390 km from Anpara, a coal power plant.\n' + second);
  assert.equal(read(off, right), 'Without the AI: no power now.\n' + second);
  assert.equal(
    read({ ...left, generation: [100, 100, 90] }, right),
    'Without the AI: from Uri, a dam, right here.\n' + second,
  );
  assert.equal(button.hidden, false);
});

test('the left side in July is labelled even when the search starts in a blackout', (t) => {
  const { read } = feed(t, true);
  assert.equal(
    read(off, right),
    'In 2012: no power now.\nWith the AI: over 640 km from Singrauli, a coal power plant.',
  );
});

test('a plan of the visitor is not called the AI', (t) => {
  const { read, names } = feed(t);
  names[1] = 'With your cuts';
  assert.match(read(left, right), /\nWith your cuts: over 640 km from Singrauli/);
});

test('two ways without a plant at the end that differ in length get a line each', (t) => {
  const { read } = feed(t),
    none = [0, 0, 0];
  assert.equal(
    read({ ...left, generation: none }, { ...right, generation: none }),
    'Without the AI: over 390 km of big lines.\nWith the AI: over 640 km of big lines.',
  );
});

test('the south in July needs no route for its explanation', (t) => {
  const { read, box, button } = feed(t, true, 'Karnataka');
  assert.equal(read(off), 'In 2012 the south had a grid of its own. It is not part of this day.');
  assert.ok(!box.hidden && button.hidden);
});

test('a tap follows a change of plant at the same bus and drops a broken line', (t) => {
  const { f } = feed(t),
    { map, ways, on } = f,
    spot = new Spot(map, [], ways),
    pane = { side: 0 },
    strokes = [],
    c = new Proxy({ setLineDash: (d) => strokes.push(d) }, { get: (o, k) => o[k] ?? (() => {}) });
  Object.assign(map, {
    panes: [pane],
    buses: ways.grid.buses,
    pairs: ways.pairs,
    place: (x, y) => [x, y],
    way: () => [[80, 3.5]],
  });
  Object.assign(map.sides[0], { goal: left.served, shown: left.served });
  map.sides[1].shown = left.served;
  const element = () => ({ append() {}, replaceChildren() {} });
  Object.assign(document, {
    querySelector: element,
    createElement: element,
    querySelectorAll: () => [element(), element()],
  });
  globalThis.innerWidth = globalThis.innerHeight = 100;
  t.after(() => {
    delete globalThis.innerWidth;
    delete globalThis.innerHeight;
  });
  spot.open(on.town, pane, left, false);
  assert.match(spot.text.textContent, /Anpara/);
  spot.paint(c, 0, { ...left, generation: [0, 100, 1, 90] });
  assert.match(spot.text.textContent, /Uri/);
  assert.ok(strokes.length && strokes.every((d) => !d.length)); // a lit way is a whole line
  strokes.length = 0;
  map.sides[0].goal = off.served;
  spot.paint(c, 1, off);
  assert.deepEqual(spot.now.way.lines, [0]);
  assert.ok(strokes.some((d) => d.length)); // one without power is dashed
  map.sides[0].goal = left.served;
  spot.paint(c, 2, { ...off, served: left.served });
  assert.deepEqual(spot.now.way.lines, []);
});
