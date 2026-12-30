// "India now": the wind forecast of this minute from Open-Meteo, on the grid. No key and no account; only the places are sent.
const KMH = 3.6,
  HARM = 15; // m/s: below this the wind does nothing to a line in our model

/** Towns spread over the country, the bigger ones first, none closer than this many degrees to another. */
export function spots(towns, apart = 1.45) {
  const out = [];
  for (const t of towns) if (out.every((o) => Math.hypot((o[2] - t[2]) * 0.92, o[3] - t[3]) > apart)) out.push(t);
  return out;
}

export async function forecast(list) {
  const q = new URLSearchParams({
    latitude: list.map((t) => t[3].toFixed(2)),
    longitude: list.map((t) => t[2].toFixed(2)),
    hourly: 'wind_gusts_10m',
    forecast_days: 4,
    wind_speed_unit: 'ms',
    timezone: 'Asia/Kolkata',
  });
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`forecast: ${r.status}`);
  const all = await r.json(),
    here = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 13),
    from = Math.max(
      0,
      all[0].hourly.time.findIndex((t) => t.startsWith(here)),
    );
  return {
    hours: all[0].hourly.time.slice(from, from + 72),
    gusts: all.map((p) => p.hourly.wind_gusts_10m.slice(from, from + 72).map((x) => x ?? 0)),
  };
}
const day = (t) =>
  `${new Date(`${t}:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })}, ${t.slice(11)}`;
/** What the card says. w: what the engine made of the forecast. */
export function report(list, f, w) {
  const top = f.gusts.map((g) => Math.max(...g)),
    i = top.indexOf(Math.max(...top)),
    h = f.gusts[i].indexOf(top[i]),
    n = (x) => x.toLocaleString('en-US'),
    calm = w.trips < 0.5;
  return [
    calm ? 'The next three days look calm' : 'There is wind on the way',
    `The strongest gust in the forecast is ${Math.round(top[i] * KMH)} km/h, near ${list[i][0]} on ${day(f.hours[h])}. ${w.windy ? `${n(w.windy)} of ${n(w.lines)} lines get wind that can harm them, over ${HARM * KMH} km/h. We expect ${w.trips < 0.1 ? 'none' : w.trips < 1 ? 'at most one' : `about ${Math.round(w.trips)}`} of them to trip. ${w.tight ? `If it is the wrong one, another line gets too full: that is true for ${n(w.tight)} of them.` : 'The grid can lose any one of them.'}` : `No line gets wind that could harm it, over ${HARM * KMH} km/h.`} ${calm ? 'The AI has nothing to do but watch.' : 'This is when the AI would stay ready.'}`,
    `Live forecast for ${list.length} towns by Open-Meteo (CC BY 4.0). The grid and its load are those of 21 May 2026, not of today.`,
  ];
}
/** Rings on the map: the stronger the strongest gust, the bigger. */
export function rings(canvas, map, pane, list, f) {
  const ratio = Math.min(devicePixelRatio, 2),
    W = canvas.clientWidth,
    H = canvas.clientHeight,
    c = canvas.getContext('2d');
  canvas.width = Math.round(W * ratio);
  canvas.height = Math.round(H * ratio);
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, W, H);
  const top = f.gusts.map((g) => Math.max(...g)),
    strong = [...top].sort((a, b) => b - a)[Math.min(7, top.length - 1)];
  c.font = "600 14px 'Anek Latin Variable', sans-serif";
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  const size = W < 760 ? 0.55 : 1.1,
    names = []; // the strongest first, never over each other
  const order = list.map((_, i) => i).sort((a, b) => top[b] - top[a]);
  order.forEach((i, rank) => {
    const t = list[i],
      [x, y] = map.place(t[2], t[3], pane),
      v = top[i],
      at = x + 6 + v * size;
    let label;
    if (v >= strong) {
      const text = `${t[0]} ${Math.round(v * KMH)}`,
        box = [at - 4, y - 10, at + c.measureText(text).width + 4, y + 10];
      if (box[2] <= W && !names.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) {
        names.push(box);
        label = text;
      }
    }
    c.beginPath();
    c.arc(x, y, 2 + v * size, 0, 7);
    c.strokeStyle = rank === 0 ? 'rgba(255, 179, 90, .95)' : `rgba(241, 234, 217, ${label ? 0.6 : 0.22})`;
    c.lineWidth = rank === 0 ? 2 : label ? 1.5 : 1;
    c.stroke();
    if (label) {
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(5, 9, 8, 1)';
      c.strokeText(label, at, y);
      c.fillStyle = 'rgba(241, 234, 217, 1)';
      c.fillText(label, at, y);
    }
  });
}
