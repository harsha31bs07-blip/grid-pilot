import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, CAP, DO, RULES, START, desk, explore, open } from '../src/guard.js';

test('no way through every state and action breaks a promise', () => {
  const r = explore();
  assert.ok(r.ok, r.why);
  assert.ok(r.states > 1000, `${r.states} states`);
  console.log('states', r.states, 'moves', r.moves);
});
test('every rule is needed: without it the search finds a way to harm', () => {
  for (const [name, bit] of Object.entries(RULES))
    if (name !== 'all') {
      const r = explore(desk, RULES.all & ~bit);
      assert.ok(!r.ok, `${name} does nothing`);
      console.log(
        name.padEnd(6),
        r.why,
        '|',
        r.way.map((a) => Object.keys(DO).find((k) => DO[k] === a) ?? `propose ${a - DO.propose}`).join(' > '),
      );
    }
});
test('an approved order goes out as advice, and without a yes only when the AI holds the switch', () => {
  const go = (...list) => open(list.reduce((v, a) => desk(v, a), START));
  assert.equal(go(DO.raise, DO.reading, DO.propose + 7, DO.pass, DO.send).used, 0);
  assert.equal(go(DO.raise, DO.reading, DO.propose + 7, DO.pass, DO.yes, DO.send).used, 7);
  assert.equal(go(DO.raise, DO.raise, DO.reading, DO.propose + 7, DO.pass, DO.send).used, 7);
  assert.equal(
    go(DO.raise, DO.raise, DO.reading, DO.propose + 7, DO.pass, DO.send, DO.propose + 4, DO.pass, DO.send).used,
    7,
    `two orders together stay under ${CAP}`,
  );
  assert.equal(go(DO.raise, DO.raise, DO.reading, DO.propose + 7, DO.pass, DO.stop, DO.send).used, 0);
  assert.ok(ACTIONS < 32);
});

// ---------- the guard in Blood: the file that the page loads ----------
import { readFileSync } from 'node:fs';
import { VERDICT, blood, check } from '../src/guard.js';
import { engine } from '../src/engine.js';
const file = (f) => readFileSync(new URL('../public/' + f, import.meta.url)),
  wasm = await blood(file('guard.wasm')),
  E = await engine(['engine.wasm', 'india.json', 'july.json'].map(file));

test('Blood and JavaScript agree on every state, every action and every set of rules', () => {
  let n = 0;
  for (let v = 0; v < 1 << 15; v++) {
    const s = open(v);
    if (s.step > 2 || s.order > 2 || s.size > CAP || s.used > CAP) continue;
    for (let a = 0; a < ACTIONS; a++)
      for (let r = 0; r < 32; r++) {
        n++;
        if (wasm.desk(v, a, r) !== desk(v, a, r)) assert.fail(`state ${v}, action ${a}, rules ${r}`);
      }
  }
  console.log('compared', n);
  const e = explore(wasm.desk);
  assert.deepEqual(e, explore());
});
let sums = 0;
for (const [d, day] of ['2012-07-30', '2012-07-31'].entries())
  test(`${day}: the guard passes the AI's orders and stops spoiled ones, in both versions`, () => {
    E.day(d);
    const first = E.plan(d, 0),
      orders = [E.facts(d, 0, first)];
    const second = E.plan(d, 1);
    assert.ok(Math.max(...second.before) > 1);
    orders.push(E.facts(d, 1, second));
    const both = (f) => {
        const a = check(f),
          b = wasm.check(f);
        assert.deepEqual(b, a);
        return a[0];
      },
      spoil = (f, how) => {
        const g = { ...f, order: f.order.slice(), flow: f.flow.slice() };
        how(g);
        return both(g);
      };
    for (const f of orders) {
      const big = f.order.indexOf(Math.max(...f.order.slice(0, f.homes)));
      assert.equal(both(f), VERDICT.ok);
      assert.ok(
        [VERDICT.line, VERDICT.loss].includes(
          spoil(f, (g) => {
            g.order = g.order.map((x) => x * 0.3);
          }),
        ),
      );
      assert.equal(
        spoil(f, (g) => {
          g.order[big] = g.most[big] * 3 + 10;
        }),
        VERDICT.place,
      );
      assert.equal(
        spoil(f, (g) => {
          g.order[big] = NaN;
        }),
        VERDICT.number,
      );
      assert.equal(
        spoil(f, (g) => {
          g.order[big] = -5;
        }),
        VERDICT.number,
      );
      assert.equal(
        spoil(f, (g) => {
          g.total = 100;
        }),
        VERDICT.cap,
      );
      assert.equal(
        spoil(f, (g) => {
          g.order = g.order.map((x, k) => (k < g.homes ? x : x * 0.5));
        }),
        VERDICT.balance,
      );
      let r = 7;
      for (let i = 0; i < 2500; i++, sums++)
        spoil(f, (g) => {
          g.order = g.order.map((x, k) => {
            r = (r * 48271) % 2147483647;
            return Math.min(g.most[k], x * (0.7 + (0.6 * r) / 2147483647));
          });
          g.flow = g.flow.map((x) => x * (0.9 + 0.2 * ((r = (r * 48271) % 2147483647) / 2147483647)));
        });
    }
  });
test('the arithmetic was compared as often as the page says, and spoiled lists get a no from both', () => {
  assert.equal(sums, 10000);
  const good = {
      flow: [90],
      limit: [100],
      after: [120],
      effect: [1, -1],
      loss: [0],
      order: [5, 5],
      most: [9, 9],
      homes: 1,
      total: 100,
      already: 0,
    },
    both = (f) => {
      const a = check(f);
      assert.deepEqual(wasm.check(f), a);
      return a[0];
    };
  assert.equal(both(good), VERDICT.ok);
  for (const [k, v] of [
    ['most', []],
    ['most', [NaN, 9]],
    ['limit', [NaN]],
    ['limit', [Infinity]],
    ['limit', [100, 100]],
    ['after', [-1]],
    ['after', []],
    ['loss', []],
    ['effect', [1]],
    ['flow', [NaN]],
    ['effect', [NaN, 1]],
    ['total', Infinity],
    ['total', NaN],
    ['already', -5],
    ['already', NaN],
  ])
    assert.notEqual(both({ ...good, [k]: v }), VERDICT.ok, `${k}: ${v}`);
});
