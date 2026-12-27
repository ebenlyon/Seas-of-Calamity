// node scripts/shot.mjs <url> <out.png> [width] [height] — waits for the title "ready"
import { chromium } from 'playwright-core';
const [, , url, out, w = 1800, h = 1300] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', m => console.log('console:', m.text()));
p.on('pageerror', e => console.log('error:', e.message));
await p.goto(url);
await p.waitForFunction(() => document.title === 'ready', null, { timeout: 25000 }).catch(() => console.log('not ready'));
await p.screenshot({ path: out });
await b.close();
