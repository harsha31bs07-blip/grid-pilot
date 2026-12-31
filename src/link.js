// Version 1. Steps count completed ticks. Keep circles exact, even when a line ends right on the edge.
const inside = (x, y) => x >= 65 && x <= 100 && y >= 5 && y <= 38;
const integer = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
const seedOK = (n) => integer(n, 0xffffffff);

function pack(e) {
  const head = [e.step, e.kind];
  switch (e.kind) {
    case 'lines':
      return [...head, ...e.at, e.radius, e.seed];
    case 'heat':
      return [...head, ...e.at, e.radius];
    case 'station':
      return [...head, e.station];
    case 'storm':
      return [...head, ...e.way.flat().map((x) => Math.round(x * 100))];
    case 'give':
      return [...head, Number(e.on)];
  }
}

export function write(seed, events) {
  if (events.length > 64) return null;
  const text = [1, seed, ...events.map((e) => pack(e).join('_'))].join('~');
  return read(text) ? text : null;
}

function number(s) {
  const n = Number(s);
  return Number.isFinite(n) && String(n) === s ? n : NaN;
}

function unpack(kind, a) {
  const [x, y, radius, seed] = a;
  switch (kind) {
    case 'lines':
      if (a.length === 4 && inside(x, y) && radius > 0 && radius <= 200 && seedOK(seed))
        return { at: [x, y], radius, seed };
      break;
    case 'heat':
      if (a.length === 3 && inside(x, y) && radius > 0 && radius <= 1500) return { at: [x, y], radius };
      break;
    case 'station':
      if (a.length === 1 && integer(x, 1041)) return { station: x }; // generators in india.json
      break;
    case 'storm': {
      if (a.length < 4 || a.length > 512 || a.length % 2 || !a.every(Number.isInteger)) break;
      const way = [];
      for (let i = 0; i < a.length; i += 2) {
        const at = [a[i] / 100, a[i + 1] / 100];
        if (!inside(...at)) return null;
        way.push(at);
      }
      return { way };
    }
    case 'give':
      if (a.length === 1 && integer(x, 1)) return { on: !!x };
  }
  return null;
}

export function read(text) {
  if (typeof text !== 'string' || text.length > 8192 || /[^A-Za-z0-9_.~-]/.test(text)) return null;
  const [version, key, ...parts] = text.split('~'),
    seed = number(key);
  if (version !== '1' || !seedOK(seed) || parts.length > 64) return null;
  const events = [];
  for (const part of parts) {
    const [when, kind, ...fields] = part.split('_'),
      step = number(when),
      data = unpack(kind, fields.map(number));
    if (!data || !integer(step, 4096) || step < (events.at(-1)?.step ?? 0)) return null;
    events.push({ step, kind, ...data });
  }
  return events.some((e) => e.kind !== 'give') ? { seed, events } : null;
}
