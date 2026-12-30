// Writes the two files the engine reads: public/india.json (the grid of today) and public/july.json (what the reports of 2012 give).
// data/prepared was made from public maps and reports before hackmas started; see the README.
import { readFileSync, writeFileSync } from 'node:fs';
const J = (f) => JSON.parse(readFileSync(new URL('../data/prepared/' + f, import.meta.url), 'utf8')),
  put = (f, o) => {
    const s = JSON.stringify(o);
    writeFileSync(new URL('../public/' + f, import.meta.url), s);
    console.log(f, Math.round(s.length / 1024), 'kB');
  };
const { buses, region, lines, dc, abroad, gens, day, base } = J('grid.json');
put('india.json', { buses, region, lines, dc, abroad, gens, day, base });

// where the lines between the regions start and end on our map. Badod is not on it: both of its lines start at Nagda, the nearest place, and Morak is fed from Kota (assumed)
const ENDS = {
  'Bina-Gwalior': [356, 1129],
  'Gwalior-Agra': [1129, 107],
  'Zerda-Bhinmal': [185, 298],
  'Malanpur-Auraiya': [1130, 99],
  'Mehgaon-Auraiya': [1129, 99],
  'Badod-Kota': [332, 169],
  'Badod-Morak': [332, 169],
  'Muzaffarpur-Gorakhpur': [50, 43],
  'Patna-Balia': [329, 46],
  'Biharshariff-Balia': [51, 46],
  'Pusauli-Allahabad': [56, 942],
  'Pusauli-Sarnath': [56, 0],
  'Pusauli-Sahupuri': [56, 1367],
  'Pusauli-Balia': [56, 46],
  'Raigarh-Sterlite': [428, 459],
  'Raigarh-Rourkela': [428, 232],
  'Sipat-Ranchi': [422, 126],
  'Raigarh-Budhipadar': [428, 459],
  'Korba-Budhipadar': [379, 459],
};
const NAMES = {
  Orissa: 'Odisha',
  'Dadra & Nagar Haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'Daman & Diu': 'Dadra and Nagar Haveli and Daman and Diu',
  DVC: 'Jharkhand',
};
// minutes from midnight of the day of the blackout. back: share of the demand that has power again, from the reports, straight lines in between
const m = (h, min = 0) => h * 60 + min,
  DAYS = {
    '2012-07-30': {
      start: m(-3),
      hours: 20,
      trip: m(2, 33),
      back: {
        NR: [
          [m(4, 53), 0],
          [m(10), 0.4],
          [m(16), 1],
        ],
      },
    },
    '2012-07-31': {
      start: m(5),
      hours: 18,
      trip: m(13),
      back: {
        NR: [
          [m(13, 46), 0],
          [m(21, 30), 1],
        ],
        ER: [
          [m(13, 36), 0],
          [m(21), 0.7],
          [m(21, 30), 1],
        ],
        NER: [
          [m(13, 8), 0],
          [m(15), 0.75],
          [m(20, 35), 1],
        ],
      },
    },
  };
const readings = J('readings-2012.json'),
  clock = (s) => {
    const [h, min] = s.split(':').map(Number);
    return m(h, min);
  };
put('july.json', {
  days: Object.entries(DAYS).map(([date, d]) => {
    const { before } = J(date + '.json'),
      t = readings[date],
      states = {};
    for (const { state, mw } of before.state_demand_mw)
      states[NAMES[state] ?? state] = (states[NAMES[state] ?? state] ?? 0) + mw;
    const ties = [...t.west_north, ...t.east_north, ...t.west_east]
      .filter((r) => r[1] && r[3] !== null)
      .map(([name, kv, circuit, first, last]) => ({ name, circuit, kv, ends: ENDS[name], first, last }));
    // Bina-Gwalior lies inside the west: the reports give only its last reading. The engine estimates the first one
    ties.unshift({
      name: 'Bina-Gwalior',
      circuit: 1,
      kv: 400,
      ends: ENDS['Bina-Gwalior'],
      first: null,
      last: before.line_flows_mw.find((x) => x.line === 'Bina-Gwalior' && x.kv === 400).mw,
    });
    return {
      date,
      ...d,
      first: clock(t.first),
      last: clock(t.last),
      states,
      ties,
      regions: Object.fromEntries(
        ['NR', 'WR', 'ER', 'NER'].map((r) => [
          r,
          { demand: before.regions[r].demand_met_mw, comes_in: before.regions[r].net_import_mw },
        ]),
      ),
      out: before.lines_out
        .map((x) => {
          const e = x.line.split('-').map((s) => s.replace(/\(.*/, '').trim());
          return { ends: e, circuits: x.circuits && !String(x.circuits[0]).startsWith('D') ? x.circuits.length : 0 };
        })
        .filter((x) => x.ends.length > 1),
      direct: { mundra: t.totals.mundra[0], vindhyachal: t.west_north.find((r) => r[0] === 'Vindhyachal')[3] },
    };
  }),
});
