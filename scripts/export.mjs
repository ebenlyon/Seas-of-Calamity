// Saves every model as .glb and every card as a print-size picture (63 x 88 mm at 300 dpi).
// Start the dev server first, then: CHROME=/path/to/chrome node scripts/export.mjs http://localhost:5173 [models|cards]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:5173', only = process.argv[3];
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 3 });
page.on('pageerror', e => console.log('error:', e.message));
await page.goto(`${url}/dev/export.html`);
await page.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 });

const save = (file, data) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, data); };
const crowded = [];
let n = 0;
if (only !== 'cards') {
  for (const name of await page.evaluate(() => window.modelNames)) {
    save(`assets/models/${name}.glb`, Buffer.from(await page.evaluate(x => window.glb(x), name), 'base64'));
    n++;
  }
}
if (only !== 'models') {
  for (const el of await page.$$('#cards .card')) {
    const name = await el.getAttribute('data-file');
    if (await el.evaluate(e => e.scrollHeight > e.clientHeight + 1)) crowded.push(name);
    save(`assets/cards/${name}.jpg`, await el.screenshot({ type: 'jpeg', quality: 90 }));
    n++;
  }
}
console.log(`saved ${n} files`, crowded.length ? `text too long: ${crowded.join(', ')}` : '');
await browser.close();
