// Renders stills from the real scene. usage: node tools/shots.mjs <outDir> [name ...]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const out = process.argv[2], only = process.argv.slice(3);
export const LIST = {
  p00: [0, null, 1440, 810], p20: [0.2, null, 1440, 810], p35: [0.35, null, 1440, 810], p60: [0.6, null, 1440, 810], p90: [0.88, null, 1440, 810], p100: [1, null, 1440, 810],
  m00: [0, null, 390, 844], m35: [0.35, null, 390, 844], m60: [0.62, null, 390, 844], m90: [0.92, null, 390, 844],
};
if (fs.existsSync('tools/stills.json')) Object.assign(LIST, JSON.parse(fs.readFileSync('tools/stills.json')));
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await b.newPage();
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.text().slice(0, 300)));
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('http://localhost:5199/tools/still.html');
await page.waitForFunction('window.ready', null, { timeout: 30000 });
for (const [n, [p, cam, w, h]] of Object.entries(LIST)) {
  if (only.length && !only.includes(n)) continue;
  await page.setViewportSize({ width: w, height: h });
  await page.evaluate(([p, cam]) => shot(p, cam), [p, cam]);
  await page.screenshot({ path: `${out}/${n}.png` });
}
await b.close();
