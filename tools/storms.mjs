// Writes public/storms.json: the way of real cyclones, one position per hour from a day before they reached the coast to a day after it.
// From the best tracks of the India Meteorological Department and others as collected in IBTrACS v04r01. node tools/storms.mjs <tracks.json>
import { readFileSync, writeFileSync } from 'node:fs';
const all = JSON.parse(readFileSync(process.argv[2], 'utf8')),
  KT = 1.852 / 3.6,
  out = [];
for (const t of all) {
  if (!t.mainland || t.season < 1999) continue;
  const hour = Math.round(t.mainland.hour),
    from = Math.max(0, hour - 24),
    to = Math.min(t.hours, hour + 24),
    points = [];
  for (let h = from; h <= to; h++) {
    const i = Math.min(t.points.length - 2, Math.floor(h / 3)),
      k = h / 3 - i,
      a = t.points[i],
      b = t.points[i + 1],
      mix = (x, y) => x + (y - x) * k;
    points.push([
      +mix(a.lon, b.lon).toFixed(3),
      +mix(a.lat, b.lat).toFixed(3),
      +(mix(a.wind_kt, b.wind_kt) * KT).toFixed(1),
      a.rmw_km && b.rmw_km ? +mix(a.rmw_km, b.rmw_km).toFixed(0) : 0,
    ]);
  }
  const start = new Date(new Date(t.mainland.time).getTime() - (hour - from) * 36e5 + 5.5 * 36e5).toISOString(); // Indian time
  if (Math.max(...points.map((p) => p[2])) >= 17)
    out.push({
      name: t.name
        .split(':')[0]
        .toLowerCase()
        .replace(/^./, (c) => c.toUpperCase()),
      year: t.season,
      start: start.slice(0, 16),
      coast: hour - from,
      points,
    });
}
writeFileSync(new URL('../public/storms.json', import.meta.url), JSON.stringify(out));
console.log(out.length, out.map((s) => `${s.name} ${s.year}`).join(', '));
