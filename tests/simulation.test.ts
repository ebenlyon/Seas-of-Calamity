import { describe, expect, it } from 'vitest';
import { Bot } from '../src/ai/ai';
import { FACTION_IDS } from '../src/engine/data';
import { Game } from '../src/engine/game';
import { check } from './invariants';

const seeded = (n: number) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };

async function play(seed: number, players: number, replay: any[] = []) {
  const rnd = seeded(seed + 1);
  const order = [...FACTION_IDS.slice(seed % 4), ...FACTION_IDS.slice(0, seed % 4)].slice(0, players);
  const g = new Game(order.map(f => ({ faction: f, name: f })), order.map(() => new Bot('calm', rnd)), seed, replay);
  const problems: string[] = [];
  g.onEvent = (_e, s) => { const p = check(s); if (p) problems.push(`round ${s.round}: ${p}`); };
  const s = await g.run();
  return { g, s, problems };
}

describe('whole games played by the computer', () => {
  for (const players of [2, 3, 4]) {
    it(`${players} players: every game ends with a winner and never breaks a rule`, async () => {
      for (let seed = 1; seed <= 5; seed++) {
        const { s, problems } = await play(seed * 7 + players, players);
        expect(problems.slice(0, 3)).toEqual([]);
        expect(s.winners!.length).toBeGreaterThan(0);
        expect(s.round).toBeLessThan(40);
      }
    }, 240_000);
  }

  it('rebuilds the same game from its seed and answers', async () => {
    const a = await play(99, 4);
    const b = await play(99, 4, a.g.answers);
    expect(b.s).toEqual(a.s);
  }, 120_000);
});
