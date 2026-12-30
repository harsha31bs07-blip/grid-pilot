// Counts the situations that "Break something" begins with: node tools/scenes.mjs [first seed] [tries] [only this one] writes public/scenes.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { guard } from '../src/desk.js';
import { engine } from '../src/engine.js';
import { Core, SCENES, differs } from '../src/free-core.js';
const [first = 100, tries = 30] = process.argv.slice(2, 4).map(Number),
  only = process.argv[4],
  file = (f) => readFileSync(new URL('../public/' + f, import.meta.url));
if (isMainThread) {
  const old = only ? JSON.parse(file('scenes.json')) : {},
    jobs = SCENES.flatMap((s, scene) => only && s.key !== only ? [] : [0, 1, 2, 3].map((part) => ({ scene, seeds: Array.from({ length: tries }, (_, i) => first + i).filter((x) => x % 4 === part) }))),
    all = SCENES.map(() => []);
  const next = async () => {
    for (let job; (job = jobs.shift()); )
      all[job.scene].push(...(await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: job }).on('message', ok).on('error', no))));
  };
  await Promise.all([next(), next(), next(), next()]);
  const mean = (l) => +(l.reduce((a, b) => a + b, 0) / l.length).toFixed(1),
    out = Object.fromEntries(
      SCENES.map((s, i) => {
        if (only && s.key !== only) return [s.key, old[s.key]];
        const l = all[i],
          gain = l.map((r) => differs(...r.hours));
        return [
          s.key,
          {
            tries: l.length,
            first,
            better: gain.filter((g) => g > 0).length,
            worse: gain.filter((g) => g < 0).length,
            most: [0, 1].map((k) => mean(l.map((r) => r.most[k]))),
            hours: [0, 1].map((k) => mean(l.map((r) => r.hours[k]))),
          },
        ];
      }),
    );
  if (process.argv.includes('list')) console.log(all.flat().map((r) => r.hours.map(Math.round).join('/')).join(' '));
  writeFileSync(new URL('../public/scenes.json', import.meta.url), JSON.stringify(out) + '\n');
  console.log(out);
} else {
  const files = ['engine.wasm', 'india.json', 'july.json'].map(file),
    grid = JSON.parse(files[1]),
    E = await engine(files),
    G = await guard(Promise.resolve(new Response(file('guard.wasm'), { headers: { 'content-type': 'application/wasm' } }))),
    scene = SCENES[workerData.scene];
  parentPort.postMessage(
    workerData.seeds.map((seed) => {
      const c = new Core(E, G, seed),
        plan = scene.plan(grid, seed),
        most = [0, 0],
        hours = [0, 0];
      for (let step = 0; step < scene.long; step++) {
        for (const p of plan) if (p.step === step) c.trouble(p.what);
        c.step().sides.forEach((s, k) => {
          most[k] = Math.max(most[k], s.dark / 1e6);
          hours[k] += s.dark / 6e6;
        });
      }
      return { most, hours };
    }),
  );
}
