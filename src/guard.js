// The guard between the AI and the switches. It is small on purpose, knows nothing about the AI, and works out everything again itself.
// This is the plain JavaScript version. guard/guard.blood is the same guard in Blood; a test compares the two on every state and action.
//
// Part 1, the desk: who may do what, and when. A finite machine, so that every state it can ever be in can be tried.
// Part 2, the check: does this order keep every line that is watched inside its limits, also after any one of them is lost?

export const CAP = 10; // percent of the region's demand that may be off at the same time, over all orders together (our choice)
export const STEPS = ['watch', 'advise', 'act'];
export const RULES = { fresh: 1, stop: 2, check: 4, hand: 8, cap: 16, all: 31 }; // each rule can be taken away, to see what it is there for
export const DO = {
  reading: 0,
  silence: 1,
  raise: 2,
  lower: 3,
  stop: 4,
  release: 5,
  yes: 6,
  no: 7,
  pass: 8,
  fail: 9,
  send: 10,
  over: 11,
  propose: 12,
}; // propose + size (1 to 10 percent)
export const ACTIONS = DO.propose + CAP + 1;
export const HUMAN = [DO.raise, DO.lower, DO.stop, DO.release, DO.yes, DO.no];
const NONE = 0,
  WAITING = 1,
  PASSED = 2;

/** A state as one number: step 2 bits, fresh 1, stop 1, order 2, yes 1, size 4, used 4. */
export const pack = (s) =>
  s.step | (s.fresh << 2) | (s.stop << 3) | (s.order << 4) | (s.yes << 6) | (s.size << 7) | (s.used << 11);
export const open = (v) => ({
  step: v & 3,
  fresh: (v >> 2) & 1,
  stop: (v >> 3) & 1,
  order: (v >> 4) & 3,
  yes: (v >> 6) & 1,
  size: (v >> 7) & 15,
  used: (v >> 11) & 15,
});
export const START = 0; // watching, no reading yet, nothing switched off

/** What happens next. rules: which rules are in force. An action that is not allowed changes nothing. */
export function desk(v, a, rules = RULES.all) {
  const s = open(v),
    drop = () => {
      s.order = NONE;
      s.yes = 0;
      s.size = 0;
    };
  if (a > DO.propose && a < ACTIONS) {
    if (s.order === NONE) {
      s.order = WAITING;
      s.size = a - DO.propose;
    }
  } // one order at a time
  else
    switch (a) {
      case DO.reading:
        s.fresh = 1;
        if (s.order === PASSED) s.order = WAITING;
        break; // checked against old readings: check again
      case DO.silence:
        s.fresh = 0;
        break;
      case DO.raise:
        if (s.step < 2 && !s.stop) s.step++;
        break;
      case DO.lower:
        if (s.step > 0) s.step--;
        break;
      case DO.stop:
        s.stop = 1;
        drop();
        break;
      case DO.release:
        if (s.stop) {
          s.stop = 0;
          s.step = 0;
        }
        break; // after a stop it starts again as a watcher
      case DO.yes:
        if (s.order !== NONE) s.yes = 1;
        break;
      case DO.no:
        drop();
        break;
      case DO.pass:
        if (s.order === WAITING) s.order = PASSED;
        break;
      case DO.fail:
        drop();
        break;
      case DO.over:
        if (s.used > 0) s.used--;
        break;
      case DO.send: {
        const may = (bit, ok) => !(rules & bit) || ok;
        if (
          s.order !== NONE &&
          may(RULES.check, s.order === PASSED) &&
          may(RULES.fresh, s.fresh) &&
          may(RULES.stop, !s.stop) &&
          may(RULES.hand, s.step === 2 || (s.step === 1 && s.yes)) &&
          may(RULES.cap, s.used + s.size <= CAP)
        ) {
          s.used = Math.min(15, s.used + s.size);
          drop();
        }
      }
    }
  return pack(s);
}

/** What must never happen, written without looking at the code above. Returns the broken promise, or null. */
export function broken(v, a, w) {
  const s = open(v),
    t = open(w);
  if (t.used > s.used) {
    if (a !== DO.send) return 'Something was switched off without an order.';
    if (s.stop) return 'Homes were switched off after a human said stop.';
    if (!(s.step === 2 || (s.step === 1 && s.yes))) return 'The AI switched homes off and nobody had allowed it.';
    if (!s.fresh) return 'An order went out on old readings.';
    if (s.order !== PASSED) return 'An order went out that nobody had checked.';
  }
  if (t.used > CAP) return `More than ${CAP}% was switched off at the same time.`;
  if (t.step > s.step && a !== DO.raise) return 'The AI gave itself more power.';
  if (s.stop && !t.stop && a !== DO.release) return 'The stop was undone without a human.';
  if (a === DO.stop && (!t.stop || t.order !== NONE)) return 'Stop did not stop it.';
  return null;
}

/** Try every action in every state that can be reached. Stops at the first broken promise and gives the shortest way there. */
export function explore(next = desk, rules = RULES.all) {
  const from = new Map([[START, null]]),
    list = [START];
  let moves = 0;
  for (let i = 0; i < list.length; i++)
    for (let a = 0; a < ACTIONS; a++) {
      if (a === DO.propose) continue; // an order of nothing
      const v = list[i],
        w = next(v, a, rules),
        why = broken(v, a, w);
      moves++;
      if (why) {
        const way = [a];
        for (let x = v; from.get(x); x = from.get(x)[0]) way.unshift(from.get(x)[1]);
        return { ok: false, states: list.length, moves, why, way };
      }
      if (!from.has(w)) {
        from.set(w, [v, a]);
        list.push(w);
      }
    }
  return { ok: true, states: list.length, moves };
}

export const VERDICT = { ok: 0, number: 1, place: 2, cap: 3, balance: 4, line: 5, loss: 6 };
/**
 * The check of one order, from the readings up. Everything is a flat list, so that both versions of the guard read the same memory.
 * flow[L] now, limit[L] and after[L] (when one other line is lost), effect[L*K] MW on each line per MW of each part of the order,
 * loss[L*L] share of a lost line (column) that moves to another (row), order[K] MW, most[K] MW; the first `homes` parts are cuts, the next `up` are stations that give more, the rest are stations that give less.
 * total: MW that may be cut in all, over this order and what is already off. Returns [verdict, line, lost line].
 */
export function check({ flow, limit, after, effect, loss, order, most, homes, up = 0, total, already = 0 }) {
  const L = flow.length,
    K = order.length,
    SLACK = 1.0005,
    fine = (x) => x >= 0 && x <= 1e9;
  let cut = 0,
    more = 0,
    down = 0;
  if (limit.length !== L || after.length !== L || loss.length !== L * L || effect.length !== L * K || most.length !== K)
    return [VERDICT.number, 0, 0];
  if (!(already >= 0) || !(total <= 1e9)) return [VERDICT.number, 0, 0];
  for (let l = 0; l < L; l++) if (!fine(limit[l]) || !fine(after[l])) return [VERDICT.number, l, 0];
  for (let k = 0; k < K; k++) {
    const x = order[k];
    if (!(x >= 0) || !(x < 1e6)) return [VERDICT.number, k, 0];
    if (!(x <= most[k] * SLACK + 1e-6)) return [VERDICT.place, k, 0];
    if (k < homes) cut += x;
    else if (k < homes + up) more += x;
    else down += x;
  }
  if (!(cut + already <= total * SLACK)) return [VERDICT.cap, 0, 0];
  if (!(Math.abs(cut + more - down) <= 0.5)) return [VERDICT.balance, 0, 0];
  const f = new Float64Array(L);
  for (let l = 0; l < L; l++) {
    let v = flow[l];
    for (let k = 0; k < K; k++) v += effect[l * K + k] * order[k];
    f[l] = v;
    if (!(Math.abs(v) <= limit[l] * SLACK)) return [VERDICT.line, l, 0];
  }
  for (let l = 0; l < L; l++)
    for (let o = 0; o < L; o++)
      if (o !== l && !(Math.abs(f[l] + loss[l * L + o] * f[o]) <= after[l] * SLACK)) return [VERDICT.loss, l, o];
  return [VERDICT.ok, 0, 0];
}

/** The same guard in Blood, from the bytes of public/guard.wasm: { desk, check }. */
export async function blood(bytes) {
  const {
    instance: { exports: e },
  } = await WebAssembly.instantiate(bytes);
  e.__wasm_call_ctors?.();
  return {
    desk: (v, a, rules = RULES.all) => e.guard_next(v, a, rules) >>> 0,
    check(x) {
      const held = [],
        give = (list) => {
          const n = Math.max(8, list.length * 8),
            at = e.blood_alloc(n, 16) >>> 0;
          if (!at) throw new Error('the guard has no memory left');
          held.push([at, n]);
          return [at, list.length];
        };
      const lists = [x.flow, x.limit, x.after, x.effect, x.loss, x.order, x.most],
        where = lists.map(give);
      lists.forEach((l, i) => new Float64Array(e.memory.buffer, where[i][0], l.length).set(l)); // after all of them: memory may have moved
      const r = e.guard_check(...where.flat(), x.homes, x.up ?? 0, x.total, x.already ?? 0) >>> 0;
      for (const [at, n] of held) e.blood_free(at, n);
      return [r & 15, (r >>> 4) & 65535, r >>> 20];
    },
  };
}
