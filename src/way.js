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
    .replace(/(^|[\s.])\S/g, (c) => c.toUpperCase()) || '';

export class Ways {
  /** buses and stations of the grid; pairs: the lines that are on the map, as pairs of places; limits: MW each can carry. */
  constructor(grid) {
    const biggest = (list) => {
      const m = new Map();
      for (const g of list) {
        const best = m.get(g[0]);
        if (!best || g[3] > best[3]) m.set(g[0], g);
      }
      return m;
    };
    this.grid = grid;
    this.today = biggest(grid.gens);
    this.then = biggest(grid.gens.filter((g) => !['solar', 'wind', 'diesel'].includes(g[1]) && !this.south(g[0]))); // what the engine uses for 2012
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
  /** full: how full every line is, with its sign. Returns the places from the town back to the station. */
  back(place, full, past = false) {
    const at = past ? this.then : this.today,
      { pairs, limits, near } = this,
      places = [place],
      lines = [],
      seen = new Set(places);
    for (let step = 0; step < 14; step++) {
      const here = places.at(-1);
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
      const own = at.get(here);
      if (own && own[3] * 0.55 >= most) return { places, lines, station: own };
      if (line < 0 || most < 5) break;
      lines.push(line);
      places.push(next);
      seen.add(next);
    }
    const own = at.get(places.at(-1));
    return { places, lines, station: own ?? null };
  }
  /** The same in one sentence, for a town that somebody looked for. */
  short(way, past, lit) {
    if (past && this.south(way.places[0])) return 'In 2012 the south had a grid of its own. It is not part of this day.';
    const km = Math.round(way.places.slice(1).reduce((s, p, i) => s + this.km(way.places[i], p), 0) / 10) * 10,
      g = way.station,
      from = g ? plant(g) : 'the big lines';
    if (!lit) return `No power now. It came ${km ? `over ${km} km ` : ''}from ${from}.`;
    return km ? `Its strongest line leads back over ${km} km to ${from}.` : `Its power comes from ${from}, right here.`;
  }
  /** past: the day is in 2012, but our grid has the power plants of today. */
  tell(way, past) {
    if (past && this.south(way.places[0]))
      return 'In 2012 the south had a grid of its own. It is not part of this day.';
    const km = Math.round(way.places.slice(1).reduce((s, p, i) => s + this.km(way.places[i], p), 0) / 10) * 10,
      n = way.lines.length,
      g = way.station;
    const from = g ? plant(g) : `a big line ${km} km away`;
    if (!n) return g ? `Its power comes from ${from} right here.` : 'No line brings any power here now.';
    return `Follow the strongest line back, again and again: ${n === 1 ? 'one line' : `${n} lines`} and ${km} km to ${from}.${past ? ' Our grid has today’s power plants, scaled to 2012.' : ''}`;
  }
}

/** Draws the way on top of the map, with light that runs from the station to the town. */
export function drawWay(c, at, map, way, seconds, lit) {
  const bus = (p) => [map.buses[p][2], map.buses[p][3]],
    points = [bus(way.places[0])];
  way.lines.forEach((l, i) => {
    const w = map.way(l);
    points.push(...(map.pairs[2 * l] === way.places[i] ? w : [...w].reverse()));
  });
  points.reverse();
  points.forEach((p, i) => (points[i] = at(p)));
  c.lineCap = c.lineJoin = 'round';
  c.setLineDash([]);
  const trace = (style, wide) => {
    c.strokeStyle = style;
    c.lineWidth = wide;
    c.beginPath();
    points.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.stroke();
  };
  trace('rgba(8, 12, 10, .8)', 8);
  trace(lit ? 'rgba(255, 206, 140, .9)' : 'rgba(200, 80, 50, .8)', 2.5);
  if (lit && points.length > 1) {
    c.setLineDash([3, 23]);
    c.lineDashOffset = -seconds * 60;
    trace('#fff4dc', 5);
    c.setLineDash([]);
  }
  const [x, y] = points[0];
  c.fillStyle = lit ? '#ffb35a' : '#8a4a38';
  c.beginPath();
  c.arc(x, y, 6, 0, 7);
  c.fill();
  const [u, v] = points.at(-1);
  c.strokeStyle = '#f1ead9';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(u, v, 9, 0, 7);
  c.stroke();
}
