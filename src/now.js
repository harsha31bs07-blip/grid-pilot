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
    hourly: 'wind_gusts_10m,wind_speed_10m,wind_direction_10m',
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
    wind: all.map((p) => [p.hourly.wind_speed_10m[from] ?? 0, p.hourly.wind_direction_10m[from] ?? 0]), // of this hour: how fast, and where from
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
    `Live forecast for ${list.length} towns by Open-Meteo (CC BY 4.0). The moving lines are the wind of this hour. The grid and its load are those of 21 May 2026, not of today.`,
  ];
}
/** The wind of this hour over the country: small lights that drift with it. Between the towns it is estimated from the nearest ones. */
export class Breeze {
  constructor(list, f) {
    [this.x, this.y, this.w, this.h] = [66, 5, 66, 68]; // half degrees
    this.field = new Float32Array(this.w * this.h * 3);
    const flow = f.wind.map(([v, d]) => [-v * Math.sin((d * Math.PI) / 180), -v * Math.cos((d * Math.PI) / 180)]);
    for (let j = 0; j < this.h; j++)
      for (let i = 0; i < this.w; i++) {
        let [u, v, all, near] = [0, 0, 0, 99];
        list.forEach((t, k) => {
          const d = Math.hypot((this.x + i / 2 - t[2]) * 0.92, this.y + j / 2 - t[3]),
            w = 1 / (d * d + 0.35) ** 1.5;
          u += w * flow[k][0];
          v += w * flow[k][1];
          all += w;
          near = Math.min(near, d);
        });
        this.field.set([u / all, v / all, Math.min(1, Math.max(0, (3.4 - near) / 1.6))], 3 * (j * this.w + i));
      }
    this.drops = Array.from({ length: innerWidth < 760 ? 260 : 900 }, () => this.born({ age: Math.random() * 3 }));
    this.wait = 0;
  }
  born(p) {
    p.trail = [];
    p.life = 2.4 + Math.random() * 2.6;
    for (let n = 0; n < 12; n++) {
      p.at = [this.x + Math.random() * 32.5, this.y + Math.random() * 33.5];
      if (this.wind(p.at)[2] > Math.random()) break;
    }
    return p;
  }
  wind([lon, lat]) {
    const i = Math.min(this.w - 1, Math.max(0, Math.round((lon - this.x) * 2))),
      j = Math.min(this.h - 1, Math.max(0, Math.round((lat - this.y) * 2))),
      k = 3 * (j * this.w + i);
    return [this.field[k], this.field[k + 1], this.field[k + 2]];
  }
  paint(c, map, pane, dt) {
    this.wait += dt;
    const keep = this.wait > 0.06;
    if (keep) this.wait = 0;
    c.lineCap = 'round';
    c.setLineDash([]);
    for (const p of this.drops) {
      p.age += dt;
      const [u, v, sure] = this.wind(p.at);
      if (p.age > p.life || sure < 0.02) {
        this.born(p).age = 0;
        continue;
      }
      if (keep || !p.trail.length) p.trail.push([...p.at]);
      if (p.trail.length > 15) p.trail.shift();
      p.at[0] += u * dt * 0.46;
      p.at[1] += v * dt * 0.42;
      const fast = Math.hypot(u, v),
        fade = Math.min(1, p.age * 3, (p.life - p.age) * 2.5) * sure,
        path = [...p.trail, p.at].map((q) => map.place(q[0], q[1], pane)),
        color = fast > 7 ? '255, 179, 90' : fast > 4 ? '244, 226, 190' : '190, 222, 208';
      for (const [from, a] of [
        [0, 0.24],
        [Math.floor(path.length * 0.55), 0.85],
      ]) {
        c.beginPath();
        for (let i = from; i < path.length; i++) i > from ? c.lineTo(path[i][0], path[i][1]) : c.moveTo(path[i][0], path[i][1]);
        c.strokeStyle = `rgba(${color}, ${a * fade})`;
        c.lineWidth = 1.6;
        c.stroke();
      }
    }
  }
}
/** Rings on the map: the stronger the strongest gust, the bigger. */
export function rings(canvas, map, pane, list, f, before = null) {
  const ratio = Math.min(devicePixelRatio, 2),
    W = canvas.clientWidth,
    H = canvas.clientHeight,
    c = canvas.getContext('2d');
  canvas.width = Math.round(W * ratio);
  canvas.height = Math.round(H * ratio);
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, W, H);
  before?.(c);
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
      if (box[2] <= W && !(W < 760 && box[1] < 108) && !names.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) {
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
