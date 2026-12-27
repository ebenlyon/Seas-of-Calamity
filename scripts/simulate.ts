// Plays computer-only games and prints balance numbers.
// Usage: npx tsx scripts/simulate.ts [games] [players 2-4] [level] [RULE=value ...]
// Example: npx tsx scripts/simulate.ts 20 4 storm hitAndRun=2 dominionMin=4
import { Bot, type Level } from '../src/ai/ai';
import { FACTION_IDS, FACTIONS, RULES } from '../src/engine/data';
import * as R from '../src/engine/rules';
import { Game } from '../src/engine/game';
import type { FactionId } from '../src/engine/types';

const games = +(process.argv[2] ?? 20), players = +(process.argv[3] ?? 4), level = (process.argv[4] ?? 'storm') as Level;
for (const a of process.argv.slice(5)) { const [k, v] = a.split('='); (RULES as any)[k] = +v; }
let seed = +(process.env.SEED ?? 1);
const seed0 = seed, rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const stat: Record<string, { n: number; wins: number; auth: number; tally: Record<string, number> }> = {};
const rounds: number[] = [];
const tiles: Record<string, number> = {}, steps: Record<string, number[]> = {};
let turns = 0;
const war = { met: 0, fought: 0, attacker: 0, clashes: 0, units: 0, trapped: 0, withdrew: 0, helped: 0, relics: 0, lost: 0 };
const duel: Record<string, { n: number; won: number }> = {};
const t0 = Date.now();
for (let g = 0; g < games; g++) {
  const pool = [...FACTION_IDS];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const seats = pool.slice(0, players).map((f: FactionId) => ({ faction: f, name: f }));
  const game = new Game(seats, seats.map(() => new Bot(level, rnd)), seed0 * 1000 + g);
  game.onEvent = (e, s) => {
    if (e.t === 'phase' && e.phase === 'end') { turns++; for (const p of s.players) tiles[p.faction] = (tiles[p.faction] ?? 0) + R.heldBy(s, p.i).length; }
    if (e.t === 'unlock') (steps[`${s.players[e.p].faction} ${s.players[e.p].step}`] ??= []).push(s.round);
    if (e.t === 'standoff') war.met++;
    if (e.t === 'relic' && !e.used) war.relics++;
    if (e.t === 'remove') war.lost++;
    if (e.t !== 'battle') return;
    const b = s.battle!;
    if (e.what === 'reinforce') war.helped++;
    if (e.what !== 'end') return;
    war.fought++;
    war.clashes += b.clash;
    if (b.winner === 0) war.attacker++;
    b.sides.forEach((x, i) => { const d = (duel[s.players[x.p].faction] ??= { n: 0, won: 0 }); d.n++; if (b.winner === i) d.won++; });
  };
  const s = await game.run();
  war.trapped += s.log.filter(l => l.text.includes('is trapped')).length;
  war.withdrew += s.log.filter(l => l.text.includes(' withdraws')).length;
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
const per = (n: number) => (n / games).toFixed(1);
console.log(`Per game: ${per(war.met)} standoffs, ${per(war.withdrew)} withdrawals, ${per(war.fought)} battles, ${per(war.helped)} reinforcements, ${per(war.trapped)} trapped, ${per(war.lost)} units lost, ${per(war.relics)} relics. Attacker wins ${(100 * war.attacker / Math.max(1, war.fought)).toFixed(0)}%, ${(war.clashes / Math.max(1, war.fought)).toFixed(1)} clashes a battle.`);
console.log(Object.entries(duel).map(([f, d]) => `${f}: ${per(d.n)} battles, wins ${(100 * d.won / d.n).toFixed(0)}%`).join('. '));
console.log(`Tiles held on average: ${Object.entries(tiles).map(([f, n]) => `${f} ${(n * games / turns / stat[f].n).toFixed(1)}`).join(', ')}`);
console.log(`Unlocks, round and share of games: ${Object.keys(steps).sort().map(k => `${k}: ${(steps[k].reduce((a, b) => a + b, 0) / steps[k].length).toFixed(0)} (${Math.round(100 * steps[k].length / (stat[k.split(' ')[0]].n))}%)`).join(', ')}`);
