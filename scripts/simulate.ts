// Plays computer-only games and prints balance numbers.
// Usage: npx tsx scripts/simulate.ts [games] [players 2-4] [level] [RULE=value ...]
// Example: npx tsx scripts/simulate.ts 20 4 storm glowAuthority=2 hitAndRun=2
import { Bot, type Level } from '../src/ai/ai';
import { FACTION_IDS, FACTIONS, RULES } from '../src/engine/data';
import { Game } from '../src/engine/game';
import type { FactionId } from '../src/engine/types';

const games = +(process.argv[2] ?? 20), players = +(process.argv[3] ?? 4), level = (process.argv[4] ?? 'storm') as Level;
for (const a of process.argv.slice(5)) { const [k, v] = a.split('='); (RULES as any)[k] = +v; }
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const stat: Record<string, { n: number; wins: number; auth: number; tally: Record<string, number> }> = {};
const rounds: number[] = [];
const t0 = Date.now();
for (let g = 0; g < games; g++) {
  const pool = [...FACTION_IDS];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const seats = pool.slice(0, players).map((f: FactionId) => ({ faction: f, name: f }));
  const game = new Game(seats, seats.map(() => new Bot(level, rnd)), 1000 + g);
  const s = await game.run();
  rounds.push(s.round);
  for (const p of s.players) {
    const x = (stat[p.faction] ??= { n: 0, wins: 0, auth: 0, tally: {} });
    x.n++;
    x.auth += p.authority;
    if (s.winners!.includes(p.i)) x.wins += 1 / s.winners!.length;
    for (const [k, v] of Object.entries(p.tally)) x.tally[k] = (x.tally[k] ?? 0) + v;
  }
}
rounds.sort((a, b) => a - b);
console.log(`${games} games, ${players} players, ${level}: median ${rounds[rounds.length >> 1]} rounds (${rounds[0]} to ${rounds.at(-1)}), ${((Date.now() - t0) / games / 1000).toFixed(1)} s each`);
for (const f of FACTION_IDS) {
  const x = stat[f];
  if (!x) continue;
  console.log(`${FACTIONS[f].name.padEnd(18)} wins ${(100 * x.wins / x.n).toFixed(0).padStart(3)}%  avg ${(x.auth / x.n).toFixed(1)}  ` +
    Object.entries(x.tally).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / x.n).toFixed(1)}`).join(', '));
}
