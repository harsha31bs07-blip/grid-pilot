// "How good is it?" Every number comes from public/results.json, which the Rust program engine/src/bin/results.rs writes.
import { clock, count } from './story.js';

const el = (tag, ...kids) => { const e = document.createElement(tag); e.append(...kids); return e; };
const SOURCES = [
  ['Enquiry committee, report on the grid disturbances of 30 and 31 July 2012', 'what happened, the readings, the lines out of service, the advice that followed'],
  ['Central Electricity Regulatory Commission, orders of 2012 and order 5/SM/2014 of 31 December 2015', 'the readings of 31 July; automatic load shedding in the states'],
  ['Northern Regional Power Committee, agenda of 24 August 2023', 'automatic load shedding in Delhi'],
  ['OpenStreetMap contributors (ODbL)', 'lines, substations and power stations'], ['Central Electricity Authority', 'power stations and demand of the states'],
  ['WorldPop and GeoNames (CC BY 4.0)', 'where people live, and the towns'], ['DataMeet (CC BY 4.0) and Natural Earth', 'borders and coasts'],
];

export async function about(box) {
  box.showModal(); const body = box.querySelector('.text'); if (body.childElementCount) return;
  const r = await fetch('./results.json').then((x) => x.json()), [a, b] = r.days, p = (t) => body.append(el('p', t)), h = (t) => body.append(el('h3', t));
  const table = (rows) => { const t = el('table'); rows.forEach((row, i) => t.append(el('tr', ...row.map((x, k) => el(i && k ? 'td' : 'th', String(x)))))); body.append(t); };
  const list = (rows) => body.append(el('ul', ...rows.map((t) => el('li', t)))), per = (x) => (x === r.stress[0].runs ? `all ${count(x)}` : count(x)), find = (stuck, error) => r.stress.find((x) => x.stuck === stuck && x.error === error);

  h('The two blackouts of July 2012');
  table([['Million people without power at the worst moment', 'What happened', 'AI as adviser', 'AI at the switch'], ['30 July', ...a.people], ['31 July', ...b.people]]);
  p(`What happened comes from the official reports, counted with the people who live there today. The rest is our simulation. The AI sees the readings of ${clock(a.first)} on 30 July and of ${clock(b.first)} on 31 July, about half an hour before each blackout, and nothing that was read later.`);
  p(`On 30 July its advice is enough. The north takes ${a.share}% less. At the readings of ${clock(a.last)} the grid can then lose any one line, and the fullest line is at ${a.later}% of our limit.`);
  p(`On 31 July the same advice fails. The load grows until ${clock(b.last)}, and after one more failure a line would be at ${b.later}% of our limit. The AI sees that it needs ${b.more} MW more. By phone we allow 30 minutes for that; the line trips after three. With the switch the cut comes at once, ${b.all}% of the north is off in all, and the fullest line stays at ${b.worst}%. No later reading exists to check that against.`);
  p('So the switch matters more than a cleverer plan. That is also why the AI does not get it alone.');

  h('What if things go wrong?');
  const deaf = find(0.3, 0), off = find(0, 0.03), far = find(0, 0.05), both = find(0.2, 0.03);
  p(`We played 31 July ${count(r.stress.reduce((s, x) => s + x.runs, 0))} more times with trouble added. The AI measures again after each cut and cuts elsewhere if something is missing.`);
  table([[`In how many of ${count(deaf.runs)} runs the grid could still lose any one line`, 'Runs'], ['Three in ten places do not obey', per(deaf.safe)], ['Every reading is about 3% off', per(off.safe)], ['Two in ten do not obey, and readings are 3% off', per(both.safe)], ['Every reading is about 5% off', per(far.safe)]]);
  p(`Wrong readings are the weak spot. In the runs that failed, the grid needed a second failure to break: with all lines in service, none was above ${Math.round(100 * Math.max(...r.stress.map((x) => x.fullest)))}% of what it stands for a short time. The AI stays ${Math.round(100 * r.spare)}% below every limit for this reason. We added that after a first test without it.`);

  h('Why would anyone give an AI the switch?');
  p('India already wants the switch. After the blackouts an automatic cut-off was installed for the very lines from Gwalior to Agra that the AI watches here. The rules tell every state to build a scheme that sheds load by itself. In 2015 the regulator found that in most states it did not work or did not exist yet, and in August 2023 the one in Delhi was still not fully automatic.');
  p('What is missing is something that knows how much to cut, where and when, and that people can trust with it. So the AI starts as a watcher, then as an adviser. A human hands it the switch, and one click takes it back.');

  h('Who checks the AI?');
  p('A small second program that shares no code with the AI: the guard. It works every order out again, line by line, and only its yes opens the switches. It is written in Blood, a new language made for code that has to be right. Blood’s checker went through all 5,412 states the desk can be in and all 119,064 moves between them, and found no way around the five rules. Take one rule away and it finds one, as you can see on “Can you trick the guard?”.');
  p('That search covers who may do what. The arithmetic of the check is tested, not proven: we compared it with a second version in JavaScript 6.4 million times.');

  h('How close is the grid to the real one?');
  p(`It has ${count(r.grid[0])} substations, ${count(r.grid[1])} lines and ${count(r.grid[2])} power stations, put together from public data. We compared it with the readings from before each blackout, on ${a.pairs} connections, without telling it those readings.`);
  table([['', '30 July', '31 July'], ['Agreement (1 would be perfect)', a.r, b.r], ['Difference on a connection, on average', `${a.gap} MW`, `${b.gap} MW`], ['What a connection carried, on average', `${a.size} MW`, `${b.size} MW`]]);
  p(`After a first comparison (${a.before} and ${b.before}) we corrected two mistakes: lines that the report lists as out of service, and one station that was not built yet. For the plan the AI uses the readings themselves; our grid says how a cut spreads.`);

  h('What it leaves out');
  list(['Voltage and frequency. It checks how much each line carries. A real control room needs all three.', 'The real limits. The reports give some, the rest are set by the usual rule for long lines.', 'The dams, factories and trains that need power first. The AI spreads its cuts, at most half of a place at a time.', 'Badarpur, Narora, and parts of Delhi and Kolkata kept some power in 2012. We show them dark.', 'That 30 minutes for a phone call and six hours for a cut are our assumptions.']);

  h('How it is built');
  p('The engine is written in Rust without any outside package: the power flow, the optimiser that finds the smallest cut, and the two days. The guard is written in Blood. Both run in your browser as WebAssembly. The map and the buttons are JavaScript.');
  h('Sources'); body.append(el('dl', ...SOURCES.flatMap(([n, w]) => [el('dt', n), el('dd', w)])));
}
