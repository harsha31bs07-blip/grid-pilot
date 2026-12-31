// "Can you trick the guard?": spoil the AI's order of 31 July 2012, or take one of the guard's rules away and see what goes wrong.
import { DO, RULES, VERDICT, explore } from './guard.js';
import { Desk, took } from './desk.js';
import { count } from './story.js';

export const tricks = {
  half: 'Send only half',
  same: 'Send it as it is',
  place: 'Take it all from one place',
  ten: 'Ten times as much',
  stations: 'Leave the plants running',
  stop: 'Say stop, then send it',
};
export function tryOrder(g, how) {
  const { facts } = g,
    { order, most, homes, lines } = facts,
    f = { ...facts };
  if (how === 'half') f.order = order.map((x) => x / 2);
  if (how === 'place') {
    const cuts = order.slice(0, homes),
      big = cuts.indexOf(Math.max(...cuts));
    f.order = order.slice();
    f.order.fill(0, 0, homes);
    f.order[big] = cuts.reduce((a, b) => a + b, 0);
  }
  if (how === 'ten') {
    f.order = order.map((x) => x * 10);
    f.most = most.map((x) => x * 10);
  }
  if (how === 'stations') {
    f.order = order.slice();
    f.order.fill(0, homes);
  }
  const start = performance.now();
  let verdict, line, lost;
  if (how === 'stop') {
    const desk = new Desk(g);
    desk.stop();
    verdict = desk.send(facts).sent ? VERDICT.ok : 'stop';
  } else [verdict, line, lost] = g.check(f);
  const ms = took(start),
    answer = {
      [VERDICT.ok]: 'Yes. The order goes out.',
      [VERDICT.line]: `No. The line ${lines[line]} would carry too much.`,
      [VERDICT.loss]: `No. If the line ${lines[lost]} failed, the line ${lines[line]} would carry too much.`,
      [VERDICT.place]: 'No. One place would lose more than a fifth of its power.',
      [VERDICT.cap]: 'No. More than 10% of the north would be off.',
      [VERDICT.balance]: 'No. Homes go dark, but the power plants do not slow down to match.',
      [VERDICT.number]: 'No. That is not a possible order.',
      stop: 'No. A human said stop, and only a human can take that back.',
    };
  return { verdict, text: answer[verdict], ms };
}

export const rules = {
  fresh: 'Only on fresh readings',
  stop: 'Never after a human said stop',
  check: 'Only after the check',
  hand: 'Only if a human allowed it',
  cap: 'Never more than 10% in all',
};
const steps = {
  reading: 'New readings come in',
  silence: 'The readings stop',
  raise: 'A human gives the AI more say',
  lower: 'A human gives the AI less say',
  stop: 'A human says stop',
  release: 'A human takes the stop back',
  yes: 'A human says yes',
  no: 'A human says no',
  pass: 'The check says yes',
  fail: 'The check says no',
  send: 'The AI sends it',
  over: 'One percent comes back on',
};
export function search(g, enabled) {
  const mask = enabled.reduce((n, key) => n | RULES[key], 0),
    start = performance.now(),
    r = explore(g.desk, mask);
  const ms = took(start),
    way = r.way?.map((a) =>
      a > DO.propose ? `The AI wants to cut ${a - DO.propose}%` : steps[Object.keys(DO).find((k) => DO[k] === a)],
    );
  return { ...r, way, ms };
}

const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
/** g: the guard, with the facts of the order. */
export function guardPage(dialog, g) {
  const body = dialog.querySelector('.text');
  body.replaceChildren();
  dialog.showModal();
  dialog.scrollTop = 0;
  const all = search(g, Object.keys(rules)),
    states = count(all.states),
    moves = count(all.moves);
  const buttons = el('div', '', 'tricks'),
    answer = el('p'),
    boxes = el('div', '', 'rules'),
    result = el('div');
  answer.setAttribute('aria-live', 'polite');
  result.setAttribute('aria-live', 'polite');
  for (const [key, label] of Object.entries(tricks)) {
    const b = el('button', label);
    b.type = 'button';
    b.onclick = () => {
      const { verdict, text, ms } = tryOrder(g, key);
      for (const x of buttons.children) x.setAttribute('aria-pressed', x === b);
      answer.className = verdict === VERDICT.ok ? 'yes' : 'no';
      answer.replaceChildren(text, el('small', ` ${ms} ms`, 'dim'));
      answer.scrollIntoView({ block: 'nearest' });
    };
    buttons.append(b);
  }
  function show(r) {
    if (r.ok)
      result.replaceChildren(
        el('p', `Nothing goes wrong. ${states} situations, ${moves} moves tried in ${r.ms} ms.`, 'yes'),
      );
    else {
      const ol = el('ol');
      for (const step of r.way) ol.append(el('li', step));
      result.replaceChildren(el('p', `It goes wrong in ${r.way.length} steps:`), ol, el('p', r.why, 'no'));
    }
  }
  for (const [key, text] of Object.entries(rules)) {
    const label = el('label'),
      box = el('input');
    box.type = 'checkbox';
    box.value = key;
    box.checked = true;
    label.append(box, text);
    boxes.append(label);
  }
  boxes.onchange = () =>
    show(
      search(
        g,
        [...boxes.querySelectorAll(':checked')].map((b) => b.value),
      ),
    );
  show(all);
  body.append(
    el(
      'p',
      'The AI never touches a switch itself. Every order goes through a small, separate program. It does not trust the AI: it works out for itself how much every watched line would carry, then says yes or no.' +
        (g.size ? ` The whole program is ${g.size} KB.` : ''),
    ),
    el('h3', 'Try to trick it'),
    el(
      'p',
      `This is the AI’s order of 31 July 2012, 12:57: ${Math.round(g.facts.mw / 10) * 10} MW less for the north. Change it, and see if the guard notices.`,
    ),
    buttons,
    answer,
    el('h3', 'Take one rule away'),
    el(
      'p',
      `Your browser has just tried every situation the guard can get into: ${states} situations, ${moves} moves. With all five rules nothing goes wrong. Switch one off:`,
    ),
    boxes,
    result,
    el('h3', 'How it is built'),
    el(
      'p',
      `The guard is written in Blood, a language that is only a few weeks old. Before it is built, Blood’s model checker walks through the same ${states} situations. We also wrote the guard a second time in JavaScript and compared the two: the rules in all 6.4 million combinations, the arithmetic on 10,000 orders spoiled at random. No difference. The search covers who may do what. The sums of the check are tested, not proven.`,
    ),
    el(
      'p',
      'Blood is an early test version. For a real control room the guard would have to be built again with mature tools.',
      'dim',
    ),
  );
}
