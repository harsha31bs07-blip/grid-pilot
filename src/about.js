// "How good is it?" Every number comes from public/results.json, which the Rust program engine/src/bin/results.rs writes.
import { clock, count } from './story.js';

const el = (tag, ...kids) => {
  const e = document.createElement(tag);
  e.append(...kids);
  return e;
};
const SOURCES = [
  [
    'Enquiry committee, report on the grid disturbances of 30 and 31 July 2012',
    'what happened, the readings, the lines out of service, the advice that followed',
  ],
  [
    'Central Electricity Regulatory Commission, orders of 2012 and order 5/SM/2014 of 31 December 2015',
    'the readings of 31 July; automatic load shedding in the states',
  ],
  ['Northern Regional Power Committee, agenda of 24 August 2023', 'automatic load shedding in Delhi'],
  ['OpenStreetMap contributors (ODbL)', 'lines, substations and power plants'],
  ['Central Electricity Authority', 'power plants and demand of the states'],
  ['WorldPop and GeoNames (CC BY 4.0)', 'where people live, and the towns'],
  ['DataMeet (CC BY 4.0) and Natural Earth', 'borders and coasts'],
  [
    'IBTrACS v04r01, from the best tracks of the India Meteorological Department and others',
    'the ways and the strength of real cyclones',
  ],
  [
    'Holland (1980) and Willoughby and others (2006)',
    'the wind around a cyclone; what it does to lines and poles was fitted to the reports on Michaung in 2023',
  ],
  [
    'NASA Black Marble, Blue Marble and VIIRS',
    'the lights at night, the land and the sea, and the clouds of a cyclone: those of Amphan on 18 May 2020, from the Suomi NPP satellite, with the eye drawn larger. The place, size and strength of a cyclone come from the model, its shape is this photo. We acknowledge the use of imagery provided by services from NASA’s Global Imagery Browse Services (GIBS), part of NASA’s Earth Science Data and Information System (ESDIS)',
  ],
  [
    'Terrain Tiles by Mapzen, with heights from SRTM and GMTED2010 (U.S. Geological Survey) and ETOPO1 (NOAA)',
    'the mountains, drawn many times higher than they are and lit in Blender',
  ],
  ['OpenFreeMap, © OpenMapTiles, data from OpenStreetMap', 'streets, water and small places when you come close'],
  ['Open-Meteo (CC BY 4.0)', 'the forecast in “India now”'],
];

export async function about(box) {
  box.showModal();
  const body = box.querySelector('.text');
  if (body.childElementCount) return;
  const [r, S, F, C] = await Promise.all([
      fetch('./results.json').then((x) => x.json()),
      fetch('./storm-results.json')
        .then((x) => (x.ok ? x.json() : null))
        .catch(() => null),
      fetch('./free-results.json').then((x) => x.json()),
      fetch('./check.json').then((x) => x.json()),
    ]),
    [a, b] = r.days,
    p = (t) => into.append(el('p', t)),
    h = (t, group = false) => {
      into = el('details', el('summary', t));
      if (group) into.className = 'group';
      body.append(into);
    };
  let into = body;
  /** Two bars on one scale: without the AI and with it. */
  const bars = (rows, note) => {
    for (const [what, unit, x, y, say] of rows) {
      const top = Math.max(x, y),
        bar = (v, cls) => {
          const i = el('i');
          i.style.width = `${Math.max(1, (100 * v) / top)}%`;
          const d = el('div', i, el('b', x % 1 || y % 1 ? v.toFixed(1) : count(v)));
          d.className = cls;
          return d;
        },
        s = el('section', el('h3', what), bar(x, 'without'), bar(y, 'with'), el('p', say ?? unit));
      s.className = 'bars';
      body.append(s);
    }
    body.append(el('p', note));
  };
  const key = el('p', el('b', 'Orange'), ' is without the AI, ', el('b', 'green'), ' with it. Million people without power at the worst moment. Compare the two bars of a pair; every pair has its own scale.');
  key.className = 'key';
  body.append(key);
  bars(
    [
      ['31 July 2012', '', b.people[0], b.people[2], 'With the AI at the switch. As an adviser on the phone it comes too late.'],
      ['30 July 2012', '', a.people[0], a.people[2], 'Here its advice alone is enough.'],
      [`${F.cases} random accidents`, '', ...F.most, `On average. Better in ${F.better}, worse in ${F.worse}, no real difference in ${F.same}.`],
      ...(S
        ? [
            [`${count(S.drawn.runs)} cyclones drawn at random`, '', ...S.drawn.spread, `On average, beyond the storm’s own damage. Better in ${S.drawn.better}, worse in ${S.drawn.worse}.`],
            [`${S.storms.length} real cyclones`, '', ...S.real.spread, 'Here the switch hardly helps. The big lines hold by themselves.'],
          ]
        : []),
    ],
    'What happened in 2012 comes from the official reports. Everything else is our simulation. Tap a question for the details.',
  );
  const table = (rows) => {
    const t = el('table');
    rows.forEach((row, i) => t.append(el('tr', ...row.map((x, k) => el(i && k ? 'td' : 'th', String(x))))));
    into.append(t);
  };
  const list = (rows) => into.append(el('ul', ...rows.map((t) => el('li', t)))),
    per = (x) => (x === r.stress[0].runs ? `all ${count(x)}` : count(x)),
    find = (stuck, error) => r.stress.find((x) => x.stuck === stuck && x.error === error);

  h('The two blackouts of July 2012');
  table([
    ['Million people without power at the worst moment', 'What happened', 'AI as adviser', 'AI at the switch'],
    ['30 July', ...a.people],
    ['31 July', ...b.people],
  ]);
  p(
    `What happened comes from the official reports, counted with the people who live there now (WorldPop, 2020). The rest is our simulation. For its first order the AI has only the readings of ${clock(a.first)} on 30 July and of ${clock(b.first)} on 31 July, about half an hour before each blackout. It looks once more at ${clock(a.last)} and at ${clock(b.last)}. What was read later it never sees.`,
  );
  p(
    'Our simulation of these days follows one rule. If, at the minute when the line from Bina tripped, the grid could lose any one of the lines we watch and no other goes over its limit, it holds. If not, everything goes dark as in the reports. We do not work out the collapse itself.',
  );
  p(
    `On 30 July its advice is enough. The north takes ${a.share}% less. At the readings of ${clock(a.last)} the grid can then lose any one of the lines we watch, and no other goes over ${a.later}% of what we allow for a short time. One line is at ${a.normal}% of its normal limit, so the AI asks for ${count(a.more)} MW more. That cut comes after the critical minute, but the grid holds without it.`,
  );
  p(
    `On 31 July the same advice fails. The load grows until ${clock(b.last)}, and after one more failure a line would be at ${b.later}% of what we allow for a short time. The AI sees that it needs ${b.more} MW more. By phone we allow 30 minutes for that; the line trips after three. With the switch the cut comes at once, ${b.all}% of the north is off in all, and no line goes over ${b.worst}%, whichever other one fails. Later there are only readings of single lines, too few to check that against.`,
  );
  p('So the switch matters more than a cleverer plan. That is also why the AI does not get it alone.');

  h('What if things go wrong?');
  const deaf = find(0.3, 0),
    off = find(0, 0.03),
    far = find(0, 0.05),
    both = find(0.2, 0.03);
  p(
    `We played 31 July ${count(r.stress.reduce((s, x) => s + x.runs, 0))} more times with trouble added. After each cut the AI learns which of the places it asked did not obey, and cuts elsewhere, at most four times. A wrong reading stays wrong the whole time.`,
  );
  table([
    [`In how many of ${count(deaf.runs)} runs the grid could still lose any one of the lines we watch`, 'Runs'],
    ['Three in ten places do not obey', per(deaf.safe)],
    ['Every reading is about 3% off', per(off.safe)],
    ['Two in ten do not obey, and readings are 3% off', per(both.safe)],
    ['Every reading is about 5% off', per(far.safe)],
  ]);
  p(
    `Wrong readings are the weak spot. In the runs that failed, the grid needed a second failure to break: with all lines in service, none was above ${Math.round(100 * Math.max(...r.stress.map((x) => x.fullest)))}% of what it stands for a short time. The AI stays ${Math.round(100 * r.spare)}% below every limit for this reason. We added that after a first test without it.`,
  );

  h('What if you break it yourself?');
  p(
    `We let chance choose ${F.cases} accidents: a circle around a town with a radius of 40 to 200 km, six of ten lines in it broken, about ${F.lines} lines each time, in half of the cases with heat over the country as well.`,
  );
  table([
    [`${F.cases} random accidents, on average`, 'Nobody at the switch', 'AI at the switch'],
    ['Million people dark at the worst moment', ...F.most.map((x) => x.toFixed(1))],
    ['Million hours in the dark, all people together', ...F.hours.map((x) => count(x))],
  ]);
  p(
    `Counted over all hours the AI did better in ${F.better} of them, worse in ${F.worse}, and in ${F.same} it made no difference to speak of. In its worst case ${F.worst} million more people were dark at the worst moment than without it. Where the lines themselves are gone, no switch helps; the AI can only keep the damage from spreading. We counted once and changed nothing afterwards.`,
  );

  if (S) {
    h('Does the switch help in a storm?');
    p(
      `In real cyclones, hardly. We sent ${S.storms.length} cyclones of the years 1999 to 2026 over the grid of 21 May 2026, ${S.real.runs} runs in all. Poles and wires in towns and villages fail, and no switch helps against that. The big lines mostly hold by themselves: beyond the storm’s own damage ${S.real.spread[0]} million people went dark at the worst moment on average without the AI, and ${S.real.spread[0] === S.real.spread[1] ? 'as many' : `${S.real.spread[1]} million`} with it. In the worst of these runs the AI left ${-S.real.far[1]} million more in the dark, in the best ${S.real.far[0]} million fewer.`,
    );
    p(
      `In storms as you can draw them, a lot. They stay as strong as Fani was at the coast, right across the country, and take so many lines that the rest overload one after another.`,
    );
    table([
      [`${count(S.drawn.runs)} storms drawn at random, on average`, 'Nobody at the switch', 'AI at the switch'],
      ['Million people dark beyond the storm’s own damage, at the worst moment', ...S.drawn.spread],
      ['Lines that opened because they were too full', ...S.drawn.overload.map((x) => Math.round(x))],
    ]);
    p(
      `Counted over all hours the AI did better in ${S.drawn.better} of these storms and worse in ${S.drawn.worse}. At its best it kept ${Math.round(S.drawn.far[0])} million more people out of the dark at the worst moment, at its worst ${Math.round(-S.drawn.far[1])} million fewer. The side without the AI has only its automatic protection; people in a control room would do better than that.`,
    );
  }

  h('Why would anyone give an AI the switch?', true);
  p(
    'India already wants the switch. After the blackouts an automatic cut-off was installed for the very lines from Gwalior to Agra that the AI watches here. The rules tell every state to build a scheme that sheds load by itself. In 2015 the regulator found that in most states it did not work or did not exist yet, and in August 2023 the one in Delhi was still not fully automatic.',
  );
  p(
    'What is missing is something that knows how much to cut, where and when, and that people can trust with it. So the AI starts as a watcher, then as an adviser. A human hands it the switch, and one click takes it back.',
  );

  h('Who checks the AI?');
  p(
    'A small second program that shares no code with the AI: the guard. It works every order out again for each line that the AI watches, and only its yes lets an order out, also when the AI is only an adviser and you have already said yes. It is written in Blood, a new language made for code that has to be right. Blood’s checker went through all 5,412 states the desk can be in and all 119,064 moves between them, and found no way around the five rules. Take one rule away and it finds one, as you can see on “Can you trick the guard?”.',
  );
  p(
    'That search covers who may do what. The arithmetic of the check is tested, not proven. We wrote the whole guard a second time in JavaScript and compared the two: the rules in all 6.4 million combinations, the arithmetic on 10,000 orders spoiled at random. For the averages over hundreds of runs the engine applies the same limits itself, in Rust.',
  );

  h('How close is the grid to the real one?', true);
  p(
    `It has 1,293 substations, 3,170 lines, 106 transformers and ${count(r.grid[2])} power plants, put together from public data. We compared it with the readings from before each blackout, on ${a.pairs} connections, without telling it those readings.`,
  );
  table([
    ['', '30 July', '31 July'],
    ['Agreement (1 would be perfect)', a.r, b.r],
    ['Difference on a connection, on average', `${a.gap} MW`, `${b.gap} MW`],
    ['What a connection carried, on average', `${a.size} MW`, `${b.size} MW`],
  ]);
  p(
    `After a first comparison (${a.before.toFixed(2)} and ${b.before.toFixed(2)}) we corrected two mistakes: lines that the report lists as out of service, and 400 kV lines at Bhinmal, which cannot have held it to the north that day, because it parted when two smaller lines tripped. For the plan the AI uses the readings themselves; our grid says how a cut spreads.`,
  );

  h('Did anybody check the sums?');
  p(
    `A second program did, written in Python with other libraries, without a line of the engine in it. It built both days of 2012 again from the same prepared data, ${count(C.days[0].lines)} and ${count(C.days[1].lines)} lines. It looked for the smallest cut with a solver that other people wrote (HiGHS). And it took out every line that the AI watches, one at a time, to see what happens to the rest.`,
  );
  table([
    ['', 'Our engine', 'Second program'],
    ...C.days.flatMap((d, i) =>
      ['first', 'second'].map((k, n) => [`${i ? 31 : 30} July, ${k} order of the AI`, `${count(d.cut[n])}\u00a0MW`, `${count(d.again[n])}\u00a0MW`]),
    ),
  ]);
  p(
    `Then it worked out ${count(C.today.states)} moments of ${F.cases} random accidents on the grid of 21 May 2026, ${count(C.today.orders)} of them right after one of the first four orders of the AI. The largest difference on any of the ${count(C.today.lines)} lines was ${Math.max(C.today.flow, ...C.days.map((d) => d.flow)).toFixed(9)} MW, where the busiest one carried ${count(C.today.largest)} MW. None of these orders left a line that the AI watches above what the guard was told to allow.`,
  );
  p('That shows that we calculate right. How close our grid is to the real one is the question before this.');

  h('What it leaves out');
  list([
    `Lines inside a region. We have readings for ${a.ties} big lines on 30 July and ${b.ties + 1} on 31 July, nearly all between the regions, so only those are watched and checked. One of the ${b.ties + 1} had tripped before the last reading, and the first reading from Bina to Gwalior is our estimate. In our grid ${a.inside[1] === 1 && b.inside[1] === 1 ? 'one line inside a region is' : 'a few lines inside a region are'} above our limit, with and without the cuts.`,
    'Voltage and frequency. It checks how much each line carries. A real control room needs all three.',
    'The real limits. For 2012 a 400 kV line may carry 691 MW, a figure from the report, and 900 MW for a short time, because protection took 923 MW for a fault. 210 MW at 220 kV is our estimate. The limits of today’s grid follow the usual rule for long lines.',
    'The dams, factories and trains that need power first. The AI spreads its cuts, at most a fifth of a place, but it does not know them.',
    'Badarpur, Narora, and parts of Delhi and Kolkata kept some power in 2012. We show them dark.',
    'That 30 minutes for a phone call and six hours for a cut are our assumptions.',
  ]);

  h('How it is built', true);
  p(
    'The AI is not a chatbot. It is a planner: among all possible cuts it finds the smallest one that keeps every line it watches inside its limit. In a storm that is not always possible; then it goes as far as it can. The same readings always give the same answer.',
  );
  p(
    'The engine is written in Rust without any outside package: the power flow, the optimiser behind the AI, the two days and the storms. The guard is written in Blood. Both run in your browser as WebAssembly. The map and the buttons are JavaScript.',
  );
  h('Sources');
  into.append(el('dl', ...SOURCES.flatMap(([n, w]) => [el('dt', n), el('dd', w)])));
}
