// A second engine and a second guard beside the page, so that the map stays smooth while the AI thinks.
import { get } from './get.js';
import { guard } from './desk.js';
import { engine } from './engine.js';
import { Core } from './free-core.js';

let E,
  G,
  core,
  game,
  last = Promise.resolve();
async function work(data) {
  if (data.files) {
    E = await engine(data.files);
    G = await guard(get(data.guard));
  } else if (data.seed !== undefined) {
    core = new Core(E, G, data.seed);
    game = data.game;
  } else if (data.game !== game) return;
  else if (data.trouble) core.trouble(data.trouble);
  else if (data.give !== undefined) core.give(data.give);
  else {
    const r = core.step();
    postMessage(
      { game, ...r },
      r.sides.flatMap((s) => [s.served.buffer, s.full.buffer, s.generation.buffer]),
    );
  }
}
// one after another, in the order they came
onmessage = ({ data }) => {
  last = last.then(() => work(data)).catch((e) => postMessage({ error: e.message, game: data.game ?? game }));
};
