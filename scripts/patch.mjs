// Starts a patch: adds a new version to the top of patchnotes.txt and to package.json.
//   npm run patch -- "What changed"          0.1.0 becomes 0.1.1
//   npm run patch -- 0.2.0 "What changed"    choose the number yourself
// Pushing that to main publishes it to everyone's launcher (.github/workflows/release.yml).
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FILE = 'patchnotes.txt', NUMBER = /^\d+\.\d+\.\d+$/;

/** Every version in patchnotes.txt, newest first. */
export function entries() {
  return readFileSync(FILE, 'utf8').replace(/\r/g, '').split(/^Version /m).slice(1).map(x => {
    const cut = x.indexOf('\n');
    return { version: x.slice(0, cut).trim(), notes: x.slice(cut + 1).trim() };
  });
}

function main(args) {
  const now = entries()[0].version;
  if (!NUMBER.test(now)) throw new Error(`patchnotes.txt has to start with a line like "Version 0.1.0", not "Version ${now}".`);
  if (args[0] === '--current') return console.log(now);
  const [a, b, c] = now.split('.').map(Number);
  const next = NUMBER.test(args[0] ?? '') ? args.shift() : `${a}.${b}.${c + 1}`;
  const notes = args.join(' ').trim();
  if (!notes) throw new Error('Say what changed: npm run patch -- "What changed"');
  const [x, y, z] = next.split('.').map(Number);
  if ((x - a || y - b || z - c) <= 0) throw new Error(`${next} isn't newer than ${now}.`);
  writeFileSync(FILE, `Version ${next}\n${notes}\n\n${readFileSync(FILE, 'utf8')}`);
  for (const f of ['package.json', 'package-lock.json']) {
    const d = JSON.parse(readFileSync(f, 'utf8'));
    d.version = next;
    if (d.packages?.['']) d.packages[''].version = next;
    writeFileSync(f, JSON.stringify(d, null, 2) + '\n');
  }
  console.log(next);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
