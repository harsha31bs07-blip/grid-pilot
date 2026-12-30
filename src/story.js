// What the cards say. Every number comes from the engine or from the two reports of 2012.
export const count = (x) => Math.round(x).toLocaleString('en-IN'), tens = (x) => count(Math.round(x / 10) * 10);
export const clock = (m) => { const t = ((Math.floor(m) % 1440) + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
export const people = (x) => (x < 5e4 ? ['0', 'million without power'] : x >= 9.95e6 ? [String(Math.round(x / 1e6)), 'million without power'] : x >= 1e5 ? [(x / 1e6).toFixed(1), 'million without power'] : [count(Math.round(x / 1000) * 1000), 'people without power']);
export const words = (x) => { const [n, u] = people(x); return x < 5e4 ? 'Nobody' : u.startsWith('million') ? `${n} million` : n; };

export const DAYS = [
  { name: '30 July 2012', view: { x: 78.6, y: 26.6, far: 31, tilt: 0.36 }, dark: 'the whole north went dark. It was using about 36,000 MW.', kept: 'Badarpur in Delhi',
    news: [[-170, 'The control room asks six states to take less', 'Punjab draws 994 MW more than its share, Haryana 493 MW and Uttar Pradesh 366 MW.'], [-30, 'It asks again', 'Punjab, Haryana and Uttar Pradesh are still 1,859 MW over their share.']] },
  { name: '31 July 2012', view: { x: 81.4, y: 25.4, far: 36, tilt: 0.36 }, dark: 'the north, the east and the north-east went dark, about 48,000 MW.', kept: 'parts of Delhi and Kolkata',
    news: [[314, 'The control room asks Rajasthan to take less', 'Rajasthan draws 300 MW more than its share. The blackout of the day before has only just been repaired.'], [517, 'More states are over their share', 'Haryana 321 MW, Punjab 320 MW, Uttarakhand 309 MW, Rajasthan 405 MW.']] },
];

export const say = {
  ask: (p, day) => [`Cut ${Math.round(p.share * 100)}% of the north’s power, by turns`, `At ${clock(day.first)} the line from Gwalior to Agra carries ${count(p.agra)} MW. Our limit is 691. The AI wants the north to take ${tens(p.mw)} MW less, now.`],
  late: (p, day) => [`${clock(day.last)}: it is not enough`, `The load has grown. The AI now wants ${tens(p.mw)} MW more. By phone that takes 30 minutes.`],
  own: (p, day) => [`The AI cuts ${Math.round(p.share * 100)}% itself`, `The line from Gwalior to Agra carries ${count(p.agra)} MW. Our limit is 691. The AI takes ${tens(p.mw)} MW off the north, by turns.`],
  more: (p, day) => [`${clock(day.last)}: ${tens(p.mw)} MW more`, 'The load has grown. No phone call this time: the switches open at once.'],
  refused: () => ['The guard said no', 'You took the switch back. The AI’s order stays on paper.'],
  trip: (ok, p, day, d, mode) => ok ? [mode === 'switch' ? `${clock(day.trip)}: the grid holds` : `${clock(day.trip)}: the line from Bina trips`, `What happened: ${DAYS[d].dark} With the AI, in our simulation, that line carries ${count(p.bina[1])} MW instead of ${count(p.bina[0])}, and only the planned cuts are dark (green on the map).`]
    : [`${clock(day.trip)}: too late`, `As in the reports, ${DAYS[d].dark} The grid could no longer lose a line.`],
  /** The last card: what it shows, then what it leaves out. */
  end({ ok, no, stopped, mode, first, last, day, d, small }) {
    const [left, right] = small ? ['Above', 'Below'] : ['Left', 'Right'], real = `${left}: what happened, from the two official reports.`, phone = mode === 'switch' ? 'the cuts work at once and last six hours' : 'a cut by phone takes 30 minutes and lasts six hours';
    const text = no ? 'So it went as it did in 2012.' : stopped ? 'The AI’s last order never went out.' : !ok ? `At ${clock(day.first)} the cut looked like enough, but the load kept growing. At ${clock(day.last)} the AI knew what was missing: ${tens(last.mw)} MW. By phone that takes 30 minutes. The line had ${day.trip - day.last === 3 ? 'three' : day.trip - day.last}.`
      : mode === 'switch' ? `${real} ${right}: our simulation with the AI at the switch. After the second cut the grid could have lost any one line. No later reading exists to check that against.`
      : `${real} ${right}: our simulation. The AI knew only the readings of ${clock(day.first)}. Checked against those of ${clock(day.last)}, the grid could have lost any one line, and no other would have gone over ${Math.round(first.later * 100)}% of our limit.`;
    return [text, `It checks how much each line carries, not the voltage or the frequency. Our limits, and that ${phone}, are assumptions. People are counted as they live there today. Small areas that kept power, such as ${DAYS[d].kept}, are shown dark.`];
  },
};
