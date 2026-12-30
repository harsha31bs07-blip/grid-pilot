// The door to the Rust engine (engine/src/web.rs). It calculates everything here in the browser, at the moment it is asked.
export async function engine(files) {
  const [code, india, july] = files, { instance: { exports: e } } = await WebAssembly.instantiate(code, {});
  const give = (bytes) => { const at = e.give(bytes.byteLength) >>> 0; new Uint8Array(e.memory.buffer, at, bytes.byteLength).set(new Uint8Array(bytes)); return [at, bytes.byteLength]; };
  if (e.load(...give(india), ...give(july))) throw new Error('The engine could not read the grid.');
  const text = () => JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, e.text_at() >>> 0, e.text_len()))), numbers = (at, n) => new Float64Array(e.memory.buffer, at >>> 0, n);
  const places = JSON.parse(new TextDecoder().decode(new Uint8Array(india))).buses.length, NAMES = ['flow', 'limit', 'after', 'effect', 'loss', 'order', 'most'];
  let lines = 0;
  return {
    day(d) { e.day(d); const o = text(); lines = o.lines.length / 2; return o; },
    /** The AI looks at the readings of the first (0) or the last (1) reading and says what it wants. */
    plan(d, k) { const start = performance.now(); e.plan(d, k); const o = text(); return { ...o, ms: performance.now() - start }; },
    /** Everything the guard needs to work an order out again by itself. */
    facts(d, k, { homes, total, already }) { const o = { homes, total, already }; NAMES.forEach((name, i) => { const n = e.facts(d, k, i); o[name] = numbers(e.facts_at(), n).slice(); }); return o; },
    clear: (side) => e.clear(side),
    send: (side, k, minute, takes) => e.send(side, k, minute, takes),
    holds: (d, side) => !!e.holds(d, side),
    /** One side at one minute: people without power, and views of the engine's lists (valid until the next call). */
    moment(d, side, minute) { const dark = e.moment(d, side, minute); return { dark, served: numbers(e.served_at(), places), full: numbers(e.full_at(), lines) }; },
  };
}
