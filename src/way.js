// "Where does the light of Agra come from?" From a town back to a power plant, each time over the strongest line that brings power in.
const FUEL = {
  coal: 'a coal power plant',
  gas: 'a gas power plant',
  hydro: 'a dam',
  nuclear: 'a nuclear power plant',
  solar: 'a solar park',
  wind: 'a wind park',
  biomass: 'a biomass power plant',
  oil: 'an oil power plant',
  diesel: 'an oil power plant',
};
/** "Anpara, a coal power plant", or only "a solar park" where nobody wrote a name down. */
const plant = (g) => [named(g[2]), FUEL[g[1]] ?? 'a power plant'].filter(Boolean).join(', ');
const KX = 0.92;
const PLANT = globalThis.Path2D && new Path2D('M4 20.5h16M5.5 20.5c1.6-3.4 1.9-6.6 1.3-10h6.4c-.6 3.4-.3 6.6 1.3 10M16.5 20.5v-6h3v6M8 7.2c-.2-2.4 2.6-1.6 2.6-3.7'); // the same drawing as in icons.js
const SOUTH = ['Andhra Pradesh', 'Telangana', 'Karnataka', 'Kerala', 'Tamil Nadu', 'Puducherry']; // a grid of its own until the end of 2013

/** Names in the list of stations look like "PANIPAT TPS". */
export const named = (name) =>
  name
    .replace(/^I\.P\./, 'Indraprastha ')
    .replace(/^GH /, 'Guru Hargobind ')
    .replace(/\(.*?\)|`.*?`|'.'/g, ' ')
    .replace(
      /\b(U?M?S?T?PS|S?TPP|UMTPP|CCPP|CCGT|GPS|GTPP|HPS|HEP|LTD|LIMITED|POWER|COMPANY|PH|ST|STAGE|EXTN?|EXP|[IV]+)\b\.?/gi,
      ' ',
    )
    .replace(/`/g, '’')
    .replace(/[-–,&]+/g, ' ')
    .replace(/\s\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/(^|[\s.])\S/g, (c) => c.toUpperCase())
    .replace(/\b[^\saeiouy’.]{2,5}\b/gi, (c) => c.toUpperCase()) || ''; // SGPL, NTPC

export class Ways {
  /** buses and stations of the grid; pairs: the lines that are on the map, as pairs of places; limits: MW each can carry. */
  constructor(grid) {
    this.grid = grid;
    this.plants = grid.buses.map(() => []);
    grid.gens.forEach(([bus], k) => this.plants[bus].push(k));
  }
  south(place) {
    return SOUTH.includes(this.grid.buses[place][4]);
  }
  lines(pairs, limits) {
    this.pairs = pairs;
    this.limits = limits;
    this.near = Array.from({ length: this.grid.buses.length }, () => []);
    for (let l = 0; l < pairs.length / 2; l++) {
      this.near[pairs[2 * l]].push(l);
      this.near[pairs[2 * l + 1]].push(l);
    }
  }
  km(a, b) {
    const { buses } = this.grid;
    return Math.hypot((buses[a][2] - buses[b][2]) * KX, buses[a][3] - buses[b][3]) * 111.2;
  }
  /** Begin at the place that supplies most of the town's light on this side. */
  town(town, served, reading) {
    let total = 0,
      most = -1,
      main;
    for (const [bus, share] of town[5]) {
      const power = share * served[bus];
      total += power;
      if (power > most) {
        most = power;
        main = bus;
      }
    }
    const lit = total > 0.03,
      way = lit ? this.back(main, reading) : { places: [main], lines: [], station: null };
    return { lit, way };
  }
  /** Compare each plant's output with the strongest incoming line, both in MW. */
  back(place, { full, generation }) {
    const { pairs, limits, near } = this,
      places = [place],
      lines = [],
      seen = new Set(places);
    for (let step = 0; ; step++) {
      const here = places.at(-1);
      let own = -1;
      for (const k of this.plants[here]) {
        if (generation[k] > 0 && (own < 0 || generation[k] > generation[own])) own = k;
      }
      let most = 0,
        line = -1,
        next = -1;
      for (const l of near[here]) {
        const a = pairs[2 * l],
          b = pairs[2 * l + 1],
          mw = full[l] * limits[l],
          comes = b === here ? mw : -mw,
          other = b === here ? a : b;
        if (Math.abs(full[l]) < 9 && comes > most && !seen.has(other)) {
          most = comes;
          line = l;
          next = other;
        }
      }
      if (own >= 0 && generation[own] >= most) return { places, lines, station: this.grid.gens[own] };
      if (step === 14 || most < 5) return { places, lines, station: null };
      lines.push(line);
      places.push(next);
      seen.add(next);
    }
  }
  /** The same in one sentence, for a town that somebody looked for. */
  short(way, past, lit, side) {
    if (side && !lit) return `${side}: no power now.`;
    if (past && this.south(way.places[0])) return 'In 2012 the south had a grid of its own. It is not part of this day.';
    const km = Math.round(way.places.slice(1).reduce((s, p, i) => s + this.km(way.places[i], p), 0) / 10) * 10,
      g = way.station,
      from = g ? plant(g) : 'the big lines',
      far = `over ${km} km ${g ? `from ${from}` : 'of big lines'}`; // without a plant the way ends somewhere in the grid
    if (side) return km ? `${side}: ${far}.` : `${side}: from ${from}, close by.`;
    if (!lit) return `No power now. It came ${km ? far : `from ${from}`}.`;
    if (km && !g) return `Its strongest line leads back ${far}.`;
    return km ? `Its strongest line leads back over ${km} km to ${from}.` : `Its power comes from ${from}, close by.`;
  }
  /** past: the day is in 2012, but our grid has the power plants of today. */
  tell(way, past) {
    if (past && this.south(way.places[0]))
      return 'In 2012 the south had a grid of its own. It is not part of this day.';
    const km = Math.round(way.places.slice(1).reduce((s, p, i) => s + this.km(way.places[i], p), 0) / 10) * 10,
      n = way.lines.length,
      g = way.station;
    const from = g ? plant(g) : `a big line ${km} km away`;
    if (!n) return g ? `Its power comes from ${from} close by.` : 'On the side you tapped, no line brings power here now.';
    return `Follow the strongest line back, again and again: ${n === 1 ? 'one line' : `${n} lines`} and ${km} km to ${from}.${past ? ' Our grid has today’s power plants, scaled to 2012.' : ''}`;
  }
}

/** Draws the way on top of the map: a thin wire, and light that runs along it from the plant to the town. */
export function drawWay(c, at, map, way, seconds, lit) {
  const bus = (p) => [map.buses[p][2], map.buses[p][3]],
    points = [bus(way.places[0])];
  way.lines.forEach((l, i) => {
    const w = map.way(l);
    points.push(...(map.pairs[2 * l] === way.places[i] ? w : [...w].reverse()));
  });
  points.reverse();
  // no corner that is finer than the pen
  const line = [];
  points.forEach((q, i) => {
    const p = at(q),
      last = line.at(-1);
    if (!last || i === points.length - 1 || Math.hypot(p[0] - last[0], p[1] - last[1]) > 5) line.push(p);
  });
  const long = [0];
  for (let i = 1; i < line.length; i++) long.push(long[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const all = long.at(-1);
  c.lineCap = c.lineJoin = 'round';
  c.setLineDash([]);
  const trace = (style, wide) => {
    c.strokeStyle = style;
    c.lineWidth = wide;
    c.beginPath();
    line.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.stroke();
  };
  if (lit) {
    trace('rgba(255, 170, 80, .07)', 16);
    trace('rgba(255, 170, 80, .12)', 8);
    trace('rgba(8, 12, 10, .55)', 4);
    trace('rgba(255, 196, 120, .85)', 1.6);
  } else {
    trace('rgba(8, 12, 10, .6)', 5);
    c.setLineDash([2, 7]);
    trace('rgba(226, 104, 66, .9)', 1.8);
    c.setLineDash([]);
  }
  /** The piece of the way between two distances. */
  const piece = (from, to) => {
    let i = 1;
    while (i < long.length - 1 && long[i] < from) i++;
    const spot = (d, k) => {
      const f = (d - long[k - 1]) / (long[k] - long[k - 1] || 1);
      return [line[k - 1][0] + (line[k][0] - line[k - 1][0]) * f, line[k - 1][1] + (line[k][1] - line[k - 1][1]) * f];
    };
    c.beginPath();
    c.moveTo(...spot(from, i));
    for (; i < long.length - 1 && long[i] < to; i++) c.lineTo(...line[i]);
    c.lineTo(...spot(to, i));
    c.stroke();
  };
  if (lit && all > 20) {
    // each light has a tail that fades
    const apart = 150,
      tail = 56,
      parts = 7;
    for (let head = (seconds * 85) % apart; head < all + tail; head += apart)
      for (let k = 0; k < parts; k++) {
        const from = Math.max(0, head - tail * (1 - k / parts)),
          to = Math.min(all, head - tail * (1 - (k + 1) / parts));
        if (to <= from) continue;
        const f = ((k + 1) / parts) ** 1.8;
        c.strokeStyle = `rgba(255, 246, 224, ${f})`;
        c.lineWidth = 1.6 + 1.4 * f;
        piece(from, to);
      }
  }
  // the town: a quiet ring. The plant: a disc with its sign and its name
  const [u, v] = line.at(-1),
    [x, y] = line[0];
  if (way.lines.length) {
    c.strokeStyle = 'rgba(241, 234, 217, .9)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(u, v, 6, 0, 7);
    c.stroke();
  }
  if (!way.station) return;
  c.fillStyle = 'rgba(8, 12, 10, .92)';
  c.strokeStyle = lit ? '#ffb35a' : '#8a4a38';
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(x, y, 14, 0, 7);
  c.fill();
  c.stroke();
  c.save();
  c.translate(x - 9, y - 9);
  c.scale(0.75, 0.75);
  c.lineWidth = 2;
  if (PLANT) c.stroke(PLANT);
  c.restore();
  const name = named(way.station[2]),
    now = performance.now();
  // for a moment no name of a town may stand here
  map.plants = (map.plants ?? []).filter((p) => now - p.at < 250);
  map.plants.push({ at: now, box: [x - 15, y - 15, x + (name ? 21 + name.length * 8 : 15), y + 15] });
  if (!name) return;
  c.font = "600 14px 'Anek Latin Variable', sans-serif";
  c.textBaseline = 'middle';
  c.lineWidth = 4;
  c.strokeStyle = 'rgba(5, 9, 8, .85)';
  c.strokeText(name, x + 21, y + 1);
  c.fillStyle = lit ? '#ffcf96' : '#d08a74';
  c.fillText(name, x + 21, y + 1);
}
