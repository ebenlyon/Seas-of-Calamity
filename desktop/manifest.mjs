// Writes latest.json, which tells launchers what the newest version is and how to check the download.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { entries } from '../scripts/patch.mjs';

const [, , dir, version] = process.argv;
const file = name => { const b = readFileSync(`${dir}/${name}`); return { path: `download/v${version}/${name}`, size: b.length, sha: createHash('sha256').update(b).digest('hex') }; };
const game = file('SeasOfCalamity-win64.zip'), launcher = file('SeasOfCalamityLauncher.exe');
writeFileSync(`${dir}/latest.json`, JSON.stringify({
  version,
  notes: entries()[0].notes,
  game: game.path,
  gameSize: game.size,
  gameSha256: game.sha,
  launcher: launcher.path,
  launcherVersion: readFileSync('desktop/launcher/Launcher.csproj', 'utf8').match(/<Version>(.+?)<\/Version>/)[1],
  launcherSha256: launcher.sha,
}, null, 2) + '\n');
