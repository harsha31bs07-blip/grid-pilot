// The two pictures that other programs show for this page: public/icon.png and public/preview.jpg. Needs playwright-core and a browser.
// node tools/preview.mjs http://localhost:5202 <folder with node_modules/playwright-core>
import { createRequire } from 'node:module';
const [, , page, from] = process.argv,
  { chromium } = createRequire(`${from}/package.json`)('playwright-core'),
  b = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let p = await b.newPage({ viewport: { width: 180, height: 180 } });
await p.goto(`${page}/icon.svg`);
await p.evaluate(() => document.querySelector('rect').setAttribute('rx', 0)); // phones round it themselves
await p.screenshot({ path: 'public/icon.png' });
p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto(`${page}/#start`);
await p.waitForFunction(() => window.hand);
await p.addStyleTag({
  content: `#intro > :not(h1, .lead), #credit { display: none !important } #intro h1 { font-size: 96px } #intro .lead { font-size: 25px; max-width: 420px }`,
});
await p.evaluate(() => {
  document.querySelector('.lead').textContent = 'Break India’s power grid, in a simulation. See who keeps their lights on with an AI at the switch.';
  dispatchEvent(new Event('resize'));
  hand.home();
});
await p.waitForTimeout(2600);
await p.screenshot({ path: 'public/preview.jpg', type: 'jpeg', quality: 88 });
await b.close();
