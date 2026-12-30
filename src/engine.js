// The door to the Rust engine (engine/src/web.rs). It calculates everything here in the browser, at the moment it is asked.
export async function engine(files) {
  const [code, india, july] = files,
    {
      instance: { exports: e },
    } = await WebAssembly.instantiate(code, {});
  const give = (bytes) => {
    const at = e.give(bytes.byteLength) >>> 0;
    new Uint8Array(e.memory.buffer, at, bytes.byteLength).set(new Uint8Array(bytes));
    return [at, bytes.byteLength];
  };
  if (e.load(...give(india), ...give(july))) throw new Error('The engine could not read the grid.');
  const text = () =>
      JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, e.text_at() >>> 0, e.text_len()))),
    numbers = (at, n) => new Float64Array(e.memory.buffer, at >>> 0, n);
  const { buses, gens } = JSON.parse(new TextDecoder().decode(new Uint8Array(india))),
    places = buses.length,
    plants = gens.length,
    NAMES = ['flow', 'limit', 'after', 'effect', 'loss', 'order', 'most'];
  let lines = 0;
  const facts = (o, count, at) => {
    NAMES.forEach((name, i) => {
      const n = count(i);
      o[name] = numbers(at(), n).slice();
    });
    return o;
  };
  return {
    day(d) {
      e.day(d);
      const o = text();
      lines = o.lines.length / 2;
      return o;
    },
    /** The AI looks at the readings and says what it wants: 0 at the first reading, 1 at the last one on top of that, 2 at the last one with nothing done before. */
    plan(d, k) {
      const start = performance.now();
      e.plan(d, k);
      const o = text();
      return { ...o, ms: performance.now() - start };
    },
    /** The states of the north and what they use: [[name, MW], ...] */
    states(d) {
      e.states(d);
      return text();
    },
    /** The same as a plan, but put together by a human: give = [[state, share from 0 to 0.2], ...] */
    hand(d, give_) {
      if (!e.hand(d, ...give(new TextEncoder().encode(JSON.stringify(give_)))))
        throw new Error('This order cannot be read.');
      return text();
    },
    /** Everything the guard needs to work an order out again by itself. */
    facts(d, k, { homes, total, already }) {
      return facts({ homes, total, already }, (i) => e.facts(d, k, i), e.facts_at);
    },
    clear: (side) => e.clear(side),
    send: (side, k, minute, takes) => e.send(side, k, minute, takes),
    /** Everything that a phone call has not reached by this minute happens at once. */
    hurry: (side, minute) => e.hurry(side, minute),
    holds: (d, side) => !!e.holds(d, side),
    /** The moment of the trip, looked at afterwards: how full the fullest line is (normal; after the loss of another), and the line from Bina without and with the cuts. */
    seen(d, side) {
      e.seen(d, side);
      return text();
    },
    /** One side at one minute: people without power, and views of the engine's lists (valid until the next call). */
    moment(d, side, minute) {
      const dark = e.moment(d, side, minute);
      return {
        dark,
        served: numbers(e.served_at(), places),
        full: numbers(e.full_at(), lines),
        generation: numbers(e.generation_at(d), plants),
      };
    },
    /** The lines of today's grid, as pairs of places. */
    today() {
      e.today();
      const o = text();
      lines = o.length / 2;
      return o;
    },
    /** A storm over today's grid: { line } drawn by hand or { points } of a real one. Returns the number of steps of ten minutes. */
    storm(way, seed) {
      return e.storm(...give(new TextEncoder().encode(JSON.stringify(way))), seed);
    },
    /** Free play: today's grid in quiet air, for as long as somebody plays. */
    free(seed) {
      e.today();
      lines = text().length / 2;
      e.free_play(seed);
    },
    /** Something breaks: { lines, hours }, { station, hours }, { heat: [lon, lat, km, share] } or { storm: [[lon, lat], ...] } */
    trouble(what) {
      if (!e.trouble(...give(new TextEncoder().encode(JSON.stringify(what))))) throw new Error('This cannot break.');
    },
    tick: () => e.trouble_tick(),
    /** Ten more minutes on one side. ask(order, facts) says yes or no to what the AI wants; without it the AI stays silent. */
    step(side, ask) {
      let yes = 0;
      if (e.storm_open(side, ask ? 1 : 0)) {
        const o = JSON.parse(
          new TextDecoder().decode(new Uint8Array(e.memory.buffer, e.storm_text() >>> 0, e.storm_text_len())),
        );
        yes = ask(
          o,
          facts({ homes: o.homes, up: o.up, total: o.total, already: o.already }, e.storm_facts, e.storm_facts_at),
        )
          ? 1
          : 0;
      }
      e.storm_close(side, yes);
      const [dark, own, cut] = [0, 1, 2].map((i) => e.storm_people(side, i));
      return {
        dark,
        own,
        cut,
        served: numbers(e.storm_served(), places),
        full: numbers(e.storm_full(), lines),
        generation: numbers(e.storm_generation(side), plants),
      };
    },
    /** What the forecast wind can do to the grid. spots: [[lon, lat, [gust per hour]]] */
    wind(spots) {
      if (!e.wind_now(...give(new TextEncoder().encode(JSON.stringify(spots)))))
        throw new Error('The forecast is not complete.');
      return text();
    },
    eye: (minute) => {
      const [lon, lat, wind, ring, reach] = [0, 1, 2, 3, 4].map((i) => e.storm_eye(minute, i));
      return { lon, lat, wind, ring, reach };
    },
  };
}
