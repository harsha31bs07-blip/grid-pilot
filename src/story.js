// What the cards say. Every number comes from the engine or from the two reports of 2012.
export const count = (x) => Math.round(x).toLocaleString('en-US');
export const clock = (m) => {
  const t = ((Math.floor(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
/** least: below that it counts as nobody; in one town a few thousand are worth saying. */
export const people = (x, least = 5e4) =>
  x < least
    ? ['0', 'million without power']
    : x >= 9.95e6
      ? [String(Math.round(x / 1e6)), 'million without power']
      : x >= 1e5
        ? [(x / 1e6).toFixed(1), 'million without power']
        : [count(Math.round(x / 1000) * 1000), 'people without power'];
export const words = (x) => {
  const [n, u] = people(x);
  return x < 5e4 ? 'Nobody' : u.startsWith('million') ? `${n} million` : n;
};

export const DAYS = [
  {
    name: '30 July 2012',
    view: { x: 78.8, y: 27.2, far: 34 },
    dark: 'the whole north went dark. It was using about 36,000 MW.',
    kept: 'Badarpur in Delhi',
    news: [
      [
        -170,
        'The control room asks six states to take less',
        'Punjab draws 994 MW more than its share, Haryana 493 MW and Uttar Pradesh 366 MW.',
      ],
      [-30, 'The control room asks again', 'Punjab, Haryana and Uttar Pradesh are still 1,859 MW over their share.'],
    ],
  },
  {
    name: '31 July 2012',
    view: { x: 81.8, y: 26.2, far: 37 },
    dark: 'the north, the east and the north-east went dark, about 48,000 MW.',
    kept: 'parts of Delhi and Kolkata',
    news: [
      [
        314,
        'The control room asks Rajasthan to take less',
        'Rajasthan draws 300 MW more than its share. The blackout of the day before has only just been repaired.',
      ],
      [517, 'More states are over their share', 'Haryana 321 MW, Punjab 320 MW, Uttarakhand 309 MW, Rajasthan 405 MW.'],
    ],
  },
];

export const say = {
  ask: (p, day) => [
    `Cut ${Math.round(p.share * 100)}% of the north’s power, by turns`,
    `At ${clock(day.first)} the line from Gwalior to Agra carries ${count(p.agra)} MW. Our limit is 691 MW. The AI wants the north to take ${count(p.mw)} MW less. By phone that takes 30 minutes.`,
  ],
  late: (p, day) => [
    `${clock(day.last)}: ${p.before[1] > 1 ? 'it is not enough' : 'one line is still too full'}`,
    `The load has grown. ${p.before[1] > 1 ? 'The grid could no longer lose a line.' : `It could still lose any one line we watch, but one is at ${Math.round(p.before[0] * 100)}% of its normal limit.`} The AI now wants ${count(p.mw)} MW more.`,
  ],
  phone: (day) => ['On the phone', `A cut by phone takes 30 minutes. It will be done at ${clock(day.last + 30)}.`],
  own: (p, day) => [
    `The AI cuts ${Math.round(p.share * 100)}% itself`,
    `The line from Gwalior to Agra carries ${count(p.agra)} MW. Our limit is 691 MW. The AI takes ${count(p.mw)} MW off the north, by turns.`,
  ],
  more: (p, day) => [
    `${clock(day.last)}: ${count(p.mw)} MW more`,
    'The load has grown. No phone call this time: the switches open at once.',
  ],
  refused: (stopped) => [
    'The guard said no',
    `${stopped ? 'You took the switch back. ' : ''}The AI’s order stays on paper.`,
  ],
  trip: (ok, seen, day, d, mode) =>
    ok
      ? [
          mode !== 'advice' ? `${clock(day.trip)}: the grid holds` : `${clock(day.trip)}: the line from Bina trips`,
          `What happened: ${DAYS[d].dark} ${mode === 'you' ? 'With your cuts' : 'With the AI'}, in our simulation, that line carries ${count(seen.bina[1])} MW instead of ${count(seen.bina[0])}, and only the planned cuts are dark (green on the map).`,
        ]
      : [`${clock(day.trip)}: too late`, `As in the reports, ${DAYS[d].dark} The grid could no longer lose a line.`],
  /** The last card: what it shows, then what it leaves out. */
  end({ ok, no, declined, stopped, late, handed, orders = [], mode, last, seen, day, d }) {
    const [left, right] = ['Left', 'Right'],
      real = `${left}: what happened, from the two official reports.`,
      phone =
        mode === 'you' || (mode === 'switch' && !handed)
          ? 'the cuts work at once and last six hours'
          : handed
            ? 'a cut by phone takes 30 minutes, one by the switch works at once and both last six hours'
            : 'a cut by phone takes 30 minutes and lasts six hours';
    const text =
      mode === 'you'
        ? ok
          ? `${real} ${right}: our simulation with your cuts. With the readings of ${clock(day.last)} the grid could have lost any one line we watch.`
          : `No order went out in time, so it went as it did in 2012.`
        : no && !ok
          ? 'So it went as it did in 2012.'
          : stopped
            ? [
                'No order of the AI went out.',
                'One order had gone out before that, the next one stayed on paper.',
                'Both orders had already gone out before that.',
              ][orders.length]
            : late && !ok
              ? 'You gave the switch back after the lights had gone out. Then no order helps any more.'
              : !ok && !last
                ? 'No order went out in time, so it went as it did in 2012.'
                : declined && !ok
                  ? `At ${clock(day.last)} the AI wanted ${count(last.mw)} MW more. It would have come too late in any case: a cut by phone takes 30 minutes.`
                  : !ok
                    ? `At ${clock(day.first)} the cut looked like enough, but the load kept growing. At ${clock(day.last)} the AI knew what was missing, ${count(last.mw)} MW, and you said yes at once. By phone that takes 30 minutes. The line had only ${day.trip - day.last === 3 ? 'three' : day.trip - day.last} minutes left.`
                    : mode === 'switch'
                      ? `${real} ${right}: our simulation with the AI at the switch. After ${orders.length > 1 ? 'the second' : 'that'} cut the grid could have lost any one line we watch.${d ? ' Later there are only readings of single lines, too few to check that against.' : ''}`
                      : `${real} ${right}: our simulation. The first cut was planned with nothing but the readings of ${clock(day.first)}. Checked against those of ${clock(day.last)}, the grid could have lost any one line we watch, and no other would have gone over ${Math.round(seen.after * 100)}% of what we allow for a short time.${seen.normal > 1 ? ` One line was still at ${Math.round(seen.normal * 100)}% of its normal limit.` : ''}`;
    return [
      text,
      `It checks how much each line carries, not the voltage or the frequency. Our limits, and that ${phone}, are assumptions. We use the population of 2020. Small areas that kept power, such as ${DAYS[d].kept}, are shown dark.`,
    ];
  },
};
