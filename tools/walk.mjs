// Goes through the page like a visitor and takes pictures: node tools/walk.mjs <look|days|stop|guard|town> [width] [height]
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/studio/package.json')('playwright-core');
const [what, w = '1600', h = '900'] = process.argv.slice(2),
  touch = +w < 900,
  size = +w < 700 ? '-phone' : touch ? '-side' : '',
  log = [];
mkdirSync('shots', { recursive: true });
const b = await chromium.launch({
    channel: 'msedge',
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  }),
  p = await b.newPage({
    viewport: { width: +w, height: +h },
    deviceScaleFactor: touch ? 2 : 1,
    isMobile: touch,
    hasTouch: touch,
  });
p.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) log.push(m.text().slice(0, 300));
});
p.on('pageerror', (e) => log.push('PAGE ERROR ' + e.message + (e.stack ?? '').slice(0, 300)));
const t0 = Date.now(),
  shot = (k) => p.screenshot({ path: `shots/${what}${size}-${k}.png` }),
  text = (q) => p.evaluate((q) => document.querySelector(q).innerText.replace(/\s*\n+\s*/g, ' | '), q);
const say = async (k) => {
  console.log(
    ((Date.now() - t0) / 1000).toFixed(1),
    k,
    '#',
    await text('#clock b'),
    '#',
    await text('.left'),
    '#',
    await text('.right'),
    '#',
    (await text('#card')).slice(0, 330),
  );
  await shot(k);
};
const press = () => p.click('#card .yes', { delay: 1150 }),
  card = (words, time = 25000) =>
    p.waitForFunction((w) => document.querySelector('#card').innerText.includes(w), words, { timeout: time }),
  ended = () =>
    p
      .waitForFunction(() => document.body.classList.contains('ended'), null, { timeout: 30000 })
      .then(() => p.waitForTimeout(1500));
try {
  await p.goto('http://localhost:5202/#start');
  await p.waitForFunction(() => document.querySelector('#wait').textContent === '', null, { timeout: 15000 });
  await p.waitForTimeout(700);
  if (what === 'look') {
    await shot('start');
    await p.evaluate(() => hand.open(1, 'switch'));
    await p.waitForTimeout(2600);
    await shot('before');
    await p.evaluate(() => hand.skip());
    await p.waitForTimeout(1600);
    await shot('end');
  }
  if (what === 'draw') {
    await p.click('.more summary');
    await p.click('#draw');
    await p.waitForTimeout(2300);
    await shot('empty');
    const go = (x, y) => [x * +w, y * +h],
      way =
        +w < 700
          ? [
              [0.1, 0.3],
              [0.3, 0.27],
              [0.5, 0.33],
              [0.75, 0.36],
            ]
          : [
              [0.32, 0.5],
              [0.42, 0.36],
              [0.52, 0.34],
              [0.66, 0.42],
            ];
    await p.mouse.move(...go(...way[0]));
    await p.mouse.down();
    for (const q of way.slice(1)) await p.mouse.move(...go(...q), { steps: 8 });
    await shot('line');
    await p.mouse.up();
    await p.waitForTimeout(9000);
    await say('half');
    await p.waitForFunction(() => document.body.classList.contains('ended'), null, { timeout: 60000 });
    await p.waitForTimeout(1200);
    await say('end');
    console.log(
      await p.evaluate(() =>
        JSON.stringify({ orders: hand.run.orders, refused: hand.run.refused, steps: hand.run.steps }),
      ),
    );
  }
  if (what === 'now') {
    await p.click('.more summary');
    await p.click('#now');
    await p.waitForFunction(() => /calm|way|No forecast/.test(document.querySelector('#card h2').innerText), null, {
      timeout: 20000,
    });
    await p.waitForTimeout(1800);
    console.log(await text('#card'));
    await shot(0);
  }
  if (what === 'real') {
    await p.click('.more summary');
    await p.click('#draw');
    await p.waitForTimeout(1500);
    await p.click('.real button');
    await p.waitForTimeout(9000);
    await say('half');
    await p.evaluate(() => hand.skip());
    await p.waitForTimeout(1200);
    await say('end');
  }
  if (what === 'days') {
    await shot('start');
    await p.click('[data-day="0"]');
    await card('Cut 7%');
    await p.waitForTimeout(2500);
    await say('ask30');
    await press();
    await card('The AI now wants');
    await p.waitForTimeout(700);
    await say('late30');
    await press();
    await card('the line from Bina');
    await say('trip30');
    await ended();
    await say('end30');
    await p.click('#card .yes');
  }
  if (what === 'stop') {
    await p.click('.more summary');
    await p.click('[data-day="1"]');
  }
  if (what === 'days' || what === 'stop') {
    await card('Cut 5%');
    await p.waitForTimeout(1500);
    await say('ask31');
    await press();
    await card('The AI now wants');
    await say('late31');
    await press();
    await card('On the phone');
    await say('phone31');
    await ended();
    await say('lost31');
    await p.click('.pull .lever');
    await card('itself');
    await p.waitForTimeout(2600);
    await say('own1');
    if (what === 'stop') await p.click('#lever');
    await card(what === 'stop' ? 'guard said no' : 'MW more');
    await p.waitForTimeout(2600);
    await say('own2');
    await ended();
    await say('won31');
  }
  if (what === 'guard') {
    await p.click('.more summary');
    await p.click('#trick');
    await p.waitForTimeout(500);
    await shot(0);
    for (const x of await p.$$('#guard .tricks button')) {
      await x.click();
      await p.waitForTimeout(50);
      console.log((await x.textContent()).padEnd(34), await text('#guard .tricks + p'));
    }
    await p.click('#guard input[value=stop]');
    await p.waitForTimeout(200);
    console.log(await text('#guard .rules + div'));
    await p.evaluate(() => document.querySelector('#guard ol').scrollIntoView({ block: 'center' }));
    await shot(1);
  }
  if (what === 'town') {
    await p.click('[data-day="0"]');
    await card('Cut 7%');
    await press();
    await card('The AI now wants');
    await press();
    await p.fill('#find', 'Jaipur, Rajasthan');
    await p.press('#find', 'Enter');
    await card('the line from Bina');
    await p.waitForTimeout(700);
    await say('town');
    await p.fill('#find', 'Punjab');
    await p.press('#find', 'Enter');
    await p.waitForTimeout(1800);
    await say('state');
    await ended();
    await say('end');
  }
} catch (e) {
  console.log('STOPPED', e.message.split('\n')[0]);
  await shot('stopped');
}
for (const l of [...new Set(log)].slice(0, 8)) console.log('  page:', l);
await Promise.race([b.close(), new Promise((r) => setTimeout(r, 2500))]);
process.exit(0);
