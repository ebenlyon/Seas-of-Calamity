// Redraws the launcher's title picture and icon from the game's own models.
// With `npm run dev` running: CHROME=/path/to/chrome node scripts/launcher-art.mjs http://localhost:5173
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = `${process.argv[2] ?? 'http://localhost:5173'}/dev/launcher.html`;
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1440, height: 660 } });
const open = async u => { await p.goto(u); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 }); };

await open(url);
await p.screenshot({ path: 'desktop/launcher/banner.jpg', type: 'jpeg', quality: 88 });

await open(`${url}?icon`);
const sizes = [16, 24, 32, 48, 64, 128, 256];
const pngs = await p.evaluate(sizes => sizes.map(n => {
  // Halve step by step, so small sizes stay clean.
  let c = document.querySelector('canvas');
  while (c.width > n) {
    const d = document.createElement('canvas'), x = d.getContext('2d');
    d.width = d.height = Math.max(n, c.width / 2);
    x.imageSmoothingQuality = 'high';
    x.drawImage(c, 0, 0, d.width, d.height);
    c = d;
  }
  return c.toDataURL('image/png').split(',')[1];
}), sizes);
await b.close();

// An .ico file is a small table of contents followed by the pictures.
const data = pngs.map(x => Buffer.from(x, 'base64')), head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let at = head.length;
sizes.forEach((n, i) => {
  const o = 6 + 16 * i;
  head[o] = head[o + 1] = n % 256;
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(data[i].length, o + 8);
  head.writeUInt32LE(at, o + 12);
  at += data[i].length;
});
writeFileSync('desktop/icon.ico', Buffer.concat([head, ...data]));
