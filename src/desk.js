// The desk between the AI and the switches. The guard in Blood keeps it; this only passes questions on and answers back.
import { CAP, DO, START, VERDICT, blood, check, desk, open } from './guard.js';

export async function guard(fetched) {
  let size;
  try {
    const bytes = await (await fetched).arrayBuffer();
    size = Math.round(bytes.byteLength / 1024);
    return { ...(await blood(bytes)), size };
  } catch (e) {
    console.warn('The guard in Blood did not start, the one in JavaScript takes over', e);
    return { desk, check, size };
  }
}
export const took = (start) => Math.max(0.1, performance.now() - start).toFixed(1);

export class Desk {
  /** level 1: the AI is an adviser, every order needs a yes. 2: a human has handed over the switch. */
  constructor(g, level = 2) {
    this.g = g;
    this.state = START;
    for (let i = 0; i < level; i++) this.act(DO.raise);
  }
  act(a) {
    this.state = this.g.desk(this.state, a);
  }
  stop() {
    this.act(DO.stop);
  }
  /** A human hands the switch to the AI, also again after a stop. */
  give() {
    if (open(this.state).stop) this.act(DO.release);
    this.act(DO.raise);
    this.act(DO.raise);
  }
  /** One order, on fresh readings: proposed, checked line by line, and only then sent. yes: a human approved it. off: percent of the north that is off after it. */
  send(facts, yes = false) {
    const off = Math.ceil((facts.already * CAP) / facts.total - 1e-6);
    while (open(this.state).used > off) this.act(DO.over); // what is on again counts no more
    const before = open(this.state).used,
      mw = facts.order.slice(0, facts.homes).reduce((s, x) => s + x, 0);
    this.act(DO.reading);
    this.act(DO.propose + Math.max(1, Math.ceil((mw * CAP) / facts.total - 1e-6)));
    const start = performance.now(),
      [verdict] = this.g.check(facts),
      ms = took(start);
    this.act(verdict === VERDICT.ok ? DO.pass : DO.fail);
    if (yes) this.act(DO.yes);
    this.act(DO.send);
    return { sent: open(this.state).used > before, off: Math.round(((facts.already + mw) * CAP) / facts.total), ms };
  }
}
