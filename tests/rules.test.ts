import { beforeEach, describe, expect, it } from 'vitest';
import { FACTION_IDS, LOOT, OPTIONS, RULES, UNITS, cardsOf, CARDS, useRules } from '../src/engine/data';
import { Game } from '../src/engine/game';
import * as B from '../src/engine/battle';
import * as R from '../src/engine/rules';
import type { FactionId, Request, Space, State } from '../src/engine/types';

type Script = (req: Request, s: State, p: number) => any;

/** A board with no units, ready for a test to set up. */
async function board(factions: FactionId[] = FACTION_IDS): Promise<{ s: State; g: Game; put: (p: number, def: string, hex: number, depth?: number) => number; at: (tier: number, n?: number, ruin?: boolean) => number }> {
  const g = new Game(factions.map(f => ({ faction: f, name: f })), factions.map(() => ({ human: false, decide: () => null })), 3);
  g.onEvent = e => { if (e.t === 'phase') g.stopped = true; };
  await g.run().catch(() => {});
  g.stopped = false;
  g.onEvent = () => {};
  const s = g.s;
  s.units = [];
  return {
    g, s,
    put: (p, def, hex, depth) => { s.units.push({ id: s.nextUnit, owner: p, def, hex, depth: depth ?? s.hexes[hex].tier, hp: UNITS[def].hp, stuck: 0, bell: 0, statue: 0, wake: 0, came: ++s.clock }); return s.nextUnit++; },
    at: (tier, n = 0, ruin = false) => s.hexes.filter(h => h.tier === tier && h.ruin === ruin && h.start === null)[n].id,
  };
}
const answer = (g: Game, f: Script) => { g.agents = g.agents.map(() => ({ human: false, decide: f })); };

beforeEach(() => useRules('tuned'));

describe('the map and the data', () => {
  it('is a round bowl of 284 hexes with four ruins in the Sunlight Zone', async () => {
    const { s } = await board();
    expect([1, 2, 3, 4, 5].map(t => s.hexes.filter(h => h.tier === t).length)).toEqual([114, 86, 54, 26, 4]);
    const out = s.hexes.filter(h => h.nbrs.length < 6).map(h => Math.hypot(h.x * Math.sqrt(3), h.r * 1.5));
    expect(Math.max(...out) / Math.min(...out)).toBeLessThan(1.15);
    expect(s.hexes.filter(h => h.ruin).map(h => h.tier)).toEqual([3, 3, 3, 3]);
  });
  it('makes every layer but the Abyss at least 2 tiles thick', async () => {
    const { s } = await board();
    // Swimming inward from the tiles of one layer to the next always takes 2 steps or more.
    for (const t of [1, 2, 3, 4]) {
      const outside = t === 1 ? s.hexes.filter(h => h.nbrs.length < 6) : s.hexes.filter(h => h.tier === t - 1), inside = s.hexes.filter(h => h.tier === t + 1);
      const gap = Math.min(...outside.flatMap(a => inside.map(b => R.dist(s, a.id, b.id))));
      expect(gap).toBeGreaterThanOrEqual(t === 1 ? 2 : 3);
    }
  });
  it('gives every start the same distances', async () => {
    const { s } = await board();
    const near = (id: number, t: (h: any) => boolean) => s.hexes.filter(t).map(h => R.dist(s, id, h.id)).sort((a, b) => a - b);
    const starts = s.hexes.filter(h => h.start !== null);
    for (const h of starts) {
      expect(near(h.id, x => x.ruin).slice(0, 2)).toEqual([6, 6]);
      expect(near(h.id, x => x.tier === 3)[0]).toBe(3);
      expect(near(h.id, x => x.tier === 4)[0]).toBe(6);
    }
  });
  it('rolls loot with the agreed odds', () => {
    const n = (t: number, r: string) => LOOT[t].filter(x => x === r).length;
    expect([n(1, 'seaweed'), n(2, 'coral'), n(3, 'seaweed'), n(4, 'rock'), n(4, 'seaweed'), n(4, 'gold'), n(5, 'rock')]).toEqual([8, 8, 8, 5, 3, 2, 8]);
    for (let t = 1; t <= 5; t++) expect(LOOT[t]).toHaveLength(10);
  });
  it('gives each faction 3 unit cards, 5 upgrades and 4 tactics', () => {
    for (const f of FACTION_IDS) expect(['unit', 'upgrade', 'tactic'].map(t => cardsOf(f).filter(c => c.type === t).length)).toEqual([3, 5, 4]);
    expect(Object.keys(CARDS)).toHaveLength(48);
  });
});

describe('swimming', () => {
  it('keeps Starter units at Shallows depth but lets them cross deep hexes', async () => {
    const { s, put, at } = await board();
    const id = put(2, 'frenzied', at(4), 1), t = R.moveTargets(s, [id], 'move');
    expect(t.length).toBeGreaterThan(0);
    expect(t.every(x => x.depth === 1)).toBe(true);
  });
  it('goes 3 hexes from the home depth and 2 from anywhere else', async () => {
    const { s, put, at } = await board();
    const far = (ids: number[]) => Math.max(...R.moveTargets(s, ids, 'move').map(t => t.steps));
    expect(far([put(1, 'gardener', at(3))])).toBe(3);
    expect(far([put(1, 'gardener', at(4), 2)])).toBe(2);
    expect(far([put(1, 'bonewhale', at(5))])).toBe(2);
  });
  it('makes a group swim at the pace and depth of its weakest member', async () => {
    const { s, put, at } = await board();
    const h = at(3), t = R.moveTargets(s, [put(2, 'sailfin', h, 1), put(2, 'frenzied', h, 1)], 'move');
    expect(t.every(x => x.depth === 1)).toBe(true);
  });
  it('holds 6 units of one faction and 12 in all, across every depth', async () => {
    const { s, put, at } = await board();
    const h = at(4), next = s.hexes[h].nbrs.find(n => s.hexes[n].tier === 4)!;
    for (let i = 0; i < 6; i++) put(2, 'frenzied', next, 1);
    const id = put(2, 'reaver', h);
    expect(R.moveTargets(s, [id], 'move').some(t => t.hex === next)).toBe(false);
    expect(R.moveTargets(s, [put(0, 'choir', h)], 'move').some(t => t.hex === next)).toBe(true);
    for (let i = 0; i < 6; i++) put(1, 'polyp', next, 1);
    expect(R.roomFor(s, next, 0)).toBe(false);
  });
  it('stops when it swims into enemies, unless the whole group is Scouts', async () => {
    const { s, put } = await board();
    const h = s.hexes.find(x => x.tier === 3 && x.nbrs.every(n => s.hexes[n].tier >= 3))!, steps = (id: number) => R.moveTargets(s, [id], 'move').map(t => t.steps);
    for (const n of h.nbrs) for (let d = 1; d <= s.hexes[n].tier; d++) put(3, 'velvet', n, d);
    for (const d of [1, 2]) put(3, 'velvet', h.id, d);
    expect(Math.max(...steps(put(1, 'gardener', h.id)))).toBe(1);
    expect(Math.max(...steps(put(2, 'courier', h.id)))).toBe(3);
  });
  it("won't move a spent group", async () => {
    const { s, put, at } = await board();
    const id = put(1, 'gardener', at(3));
    s.units[0].wake = 1;
    expect(R.moveTargets(s, [id], 'move')).toEqual([]);
    expect(R.moveTargets(s, [id], 'slide').length).toBeGreaterThan(0);
  });
  it('lets the Current slide its riders 2 hexes, and everyone else 1', async () => {
    const { s, put, at } = await board();
    const far = (id: number) => Math.max(...R.moveTargets(s, [id], 'slide').map(t => t.steps));
    expect(far(put(2, 'sailfin', at(3)))).toBe(2);
    expect(far(put(1, 'gardener', at(3)))).toBe(1);
    expect(R.moveTargets(s, [put(1, 'mason', at(2))], 'slide')).toEqual([]);
  });
});

describe('holding tiles', () => {
  it('needs units on the floor, and ignores enemies hovering above', async () => {
    const { s, put, at } = await board();
    const h = at(3);
    put(2, 'reaver', h, 2);
    expect(R.holder(s, s.hexes[h])).toBe(null);
    put(3, 'velvet', h);
    expect(R.holder(s, s.hexes[h])).toBe(3);
    put(2, 'reaver', h);
    expect(R.holder(s, s.hexes[h])).toBe(null);
  });
  it("doesn't let Sunlight units hold a tile alone", async () => {
    const { s, put, at } = await board();
    const h = at(3);
    put(2, 'sailfin', h);
    expect(R.holder(s, s.hexes[h])).toBe(null);
    put(2, 'sailfin', h);
    expect(R.holder(s, s.hexes[h])).toBe(2);
  });
  it("doesn't count units that are Out of Depth", async () => {
    const { s, put, at } = await board();
    const h = at(2);
    put(2, 'frenzied', h);
    expect(R.outOfDepth(s, s.units[0])).toBe(true);
    expect(R.holder(s, s.hexes[h])).toBe(null);
  });
  it('raises the loot limit by 1 per extra building, up to 6', async () => {
    const { s } = await board();
    const free = s.hexes.filter(h => h.tier === 2);
    expect(R.lootLimit(s, 0)).toBe(4);
    free[0].building = 0; expect(R.lootLimit(s, 0)).toBe(5);
    for (let i = 1; i < 4; i++) free[i].building = 0;
    expect(R.lootLimit(s, 0)).toBe(6);
  });
});

describe('fighting', () => {
  it('takes 1 Attack from units that are not native to Twilight', async () => {
    const { s, put, at } = await board();
    const h = at(4);
    put(2, 'sailfin', h, 3); put(2, 'reaver', h);
    const [sail, reaver] = s.units;
    expect(R.unitAttack(s, sail)).toBe(2);
    sail.depth = 4;
    expect(R.unitAttack(s, sail)).toBe(0); // Out of Depth
    sail.bell = s.round; // a Diving Bell lets it fight there
    expect(R.unitAttack(s, sail)).toBe(1);
    expect(R.unitAttack(s, reaver)).toBe(2);
  });
  it('fights schools as one stronger fighter', async () => {
    const { s, put, at } = await board();
    const h = at(1), f = () => { const x = B.fighterOf(s, s.units, false, true); return [x.atk, x.def, x.hp]; };
    put(0, 'brood', h); expect(f()).toEqual([0, 0, 1]);
    put(0, 'brood', h); expect(f()).toEqual([1, 0, 2]);
    put(0, 'brood', h); expect(f()).toEqual([1, 1, 3]);
    s.players[0].upgrades.push('schools'); expect(f()).toEqual([2, 1, 3]);
  });
  it('gives Vanguards their charge and The Current its ambush speed only when they start the battle', async () => {
    const { s, put, at } = await board();
    put(2, 'reaver', at(4));
    expect(B.fighterOf(s, s.units, true, true)).toMatchObject({ atk: 3, speed: 3 });
    expect(B.fighterOf(s, s.units, false, true)).toMatchObject({ atk: 2, speed: 3 });
    expect(B.fighterOf(s, s.units, true, false)).toMatchObject({ atk: 2, speed: 2 });
  });
});

/** Answers for a battle: `by` overrides the plain ones. */
const fighter = (by: Partial<Record<string, Script>> = {}): Script => (req, s, p) => {
  const key = req.kind === 'pick' ? req.tag : req.kind;
  if (by[key]) return by[key]!(req, s, p);
  switch (req.kind) {
    case 'attack': return req.foes[0];
    case 'place': { const b = s.battle!, k = b.sides[0].p === p ? 0 : 1, spare = B.reserve(s, b, k), lane = b.sides[k].lanes.indexOf(null); return spare.length && lane >= 0 ? { lane, units: [spare[0].id] } : null; }
    case 'leave': return false;
    case 'pick': return req.optional ? null : 0;
    default: return null;
  }
};
const settle = async (g: Game, at: Space, by: Partial<Record<string, Script>> = {}) => { g.s.round = 1; answer(g, fighter(by)); await (g as any).standoff.settle(at); };

describe('standoffs', () => {
  it('lets the last side to arrive choose first, and nobody holds a shared space', async () => {
    const { s, g, put, at } = await board();
    const h = at(4), asked: number[] = [];
    put(3, 'velvet', h); put(2, 'reaver', h);
    await settle(g, { hex: h, depth: 4 }, { attack: (_r, _s, p) => { asked.push(p); return null; } });
    expect(asked).toEqual([2, 3]);
    expect(R.holder(s, s.hexes[h])).toBe(null);
  });
  it('lets a fresh defender withdraw toward home, but not a braced one', async () => {
    const { s, g, put, at } = await board();
    const h = at(4), home = R.homeDist(s, 1, h);
    put(1, 'nautilus', h); put(3, 'velvet', h);
    expect(R.canWithdraw(s, { hex: h, depth: 4 }, 1)).toBe(true);
    s.units[0].wake = 2;
    expect(R.canWithdraw(s, { hex: h, depth: 4 }, 1)).toBe(false);
    s.units[0].wake = 0;
    await settle(g, { hex: h, depth: 4 }, { withdraw: () => 0 });
    expect(R.homeDist(s, 1, s.units[0].hex)).toBeLessThan(home);
    expect(s.units[0].hp).toBe(2);
    expect(s.units[0].wake).toBe(1);
  });
  it('makes The Current bite units that withdraw, which counts for Hit and Run', async () => {
    const { s, g, put, at } = await board();
    const h = at(4);
    put(1, 'nautilus', h); put(2, 'reaver', h);
    await settle(g, { hex: h, depth: 4 }, { withdraw: () => 0 });
    expect(s.units[0].hp).toBe(1);
    expect(s.players[2].round.wonStarted).toBe(true);
  });
  it('strikes fast fighters first, so a slow one that falls never hits back', async () => {
    const { s, g, put, at } = await board();
    const h = at(4);
    put(1, 'polyp', h, 1); const shark = put(2, 'courier', h, 1);
    await settle(g, { hex: h, depth: 1 });
    expect(s.units.map(u => u.id)).toEqual([shark]);
    expect(s.units[0].hp).toBe(2);
  });
  it('deals Attack minus Defense in a lane, and flanks for 1 through the Guardian', async () => {
    const { s, g, put, at } = await board();
    const h = at(4), hits: any[] = [];
    // The defender puts one Guardian in the left lane and holds the rest back.
    put(1, 'polyp', h, 1); put(1, 'nautilus', h, 1); put(3, 'gulper', h, 1); put(3, 'acolyte', h, 1);
    g.onEvent = e => { if (e.t === 'strike') hits.push(...e.hits); };
    const place: Script = (r, st, p) => { const b = st.battle!, k = b.sides[0].p === p ? 0 : 1, lane = b.sides[k].lanes.indexOf(null), spare = B.reserve(st, b, k); return p === 1 ? (lane ? null : { lane: 0, units: [spare.find(u => u.def === 'nautilus')!.id] }) : spare.length ? { lane, units: [spare[0].id] } : null; };
    await settle(g, { hex: h, depth: 1 }, { place, leave: () => true });
    // Gulper 2 Attack against Nautilus 2 - 1 Defense in the Shallows, then the Acolyte flanks for 1.
    expect(hits.filter(x => x.from === 0).map(x => x.n)).toEqual([1, 1]);
    expect(s.units.some(u => u.def === 'nautilus')).toBe(false);
  });
  it('spends pledges whether or not they are used, and hides retreats with kelp', async () => {
    const { s, g, put, at } = await board();
    const h = at(4);
    s.players[1].res.seaweed = 2; s.players[2].res.rock = 1;
    put(1, 'manta', h, 3); put(2, 'reaver', h, 3);
    await settle(g, { hex: h, depth: 3 }, { pledge: (_r, _s, p) => (p === 1 ? { seaweed: 1 } : { rock: 1 }) });
    // Reaver 2 + 1 charge against Manta 2: 1 damage, and no parting hit.
    expect(s.units.find(u => u.def === 'manta')!.hp).toBe(2);
    expect([s.players[1].res.seaweed + s.players[2].res.seaweed, s.players[2].res.rock]).toEqual([1, 0]);
  });
  it('gives rock +2 Attack in one lane', async () => {
    const { s, g, put, at } = await board();
    const h = at(4);
    s.players[2].res.rock = 1;
    put(1, 'manta', h, 3); put(2, 'reaver', h, 3);
    await settle(g, { hex: h, depth: 3 }, { pledge: (_r, _s, p) => (p === 2 ? { rock: 1 } : {}), spend: () => 0 });
    expect(s.units.some(u => u.def === 'manta')).toBe(false);
  });
  it('brings reinforcements for a kept Command, and only from next door', async () => {
    const { s, g, put, at } = await board();
    const h = at(4), near = s.hexes[h].nbrs.find(n => s.hexes[n].tier === 4)!, far = s.hexes.find(x => x.tier === 4 && R.dist(s, x.id, h) > 2)!.id;
    put(2, 'reaver', h); put(1, 'nautilus', h);
    const help = put(1, 'cathedral', near);
    put(1, 'nautilus', far);
    s.players[1].commands = 1;
    expect(R.helpOptions(s, { hex: h, depth: 4 }, 1).map(o => o.units)).toEqual([[help]]);
    await settle(g, { hex: h, depth: 4 }, { attack: (_r, _s, p) => (p === 2 ? 1 : null), reinforce: r => ({ units: (r as any).options[0].units }) });
    expect(s.players[1].commands).toBe(0);
    expect(s.units.find(u => u.id === help)!.hex).toBe(h);
  });
  it('traps a beaten side with nowhere to go: 1 damage each, then washed up at home', async () => {
    const { s, g, put } = await board();
    const h = s.hexes.find(x => x.tier === 4 && x.nbrs.every(n => s.hexes[n].tier >= 3))!.id;
    for (const n of s.hexes[h].nbrs) put(2, 'frenzied', n, 1);
    const low = put(1, 'cathedral', h, 3);
    put(2, 'kraken', h, 3);
    expect(R.retreatDests(s, { hex: h, depth: 3 }, 1)).toEqual([]);
    await settle(g, { hex: h, depth: 3 }, { attack: (_r, _s, p) => (p === 2 ? 1 : null) });
    // 3 Attack against 2 Defense, then 1 more for being trapped.
    const u = s.units.find(x => x.id === low)!;
    expect([u.hp, s.hexes[u.hex].building]).toEqual([1, 1]);
  });
  it('plunders a resource once a round and scores Red Water once per depth', async () => {
    const { s, g, put, at } = await board();
    const h = at(4);
    put(2, 'reaver', h); put(2, 'reaver', h); put(2, 'kraken', h);
    s.players[1].res.gold = 3;
    for (let i = 0; i < 2; i++) {
      put(1, 'polyp', h, 4);
      s.units.at(-1)!.bell = 1; s.units.at(-1)!.def = 'manta';
      await settle(g, { hex: h, depth: 4 }, { attack: (_r, _s, p) => (p === 2 ? 1 : null) });
      s.units = s.units.filter(u => u.owner === 2);
      s.units.forEach(u => { u.hex = h; u.depth = 4; });
    }
    expect([s.players[1].res.gold, s.players[2].res.gold]).toEqual([2, 1]);
    expect(s.players[2].tally['Red Water']).toBe(RULES.redWater);
  });
});

describe('Commands', () => {
  it('spends a group that moves, and the group it joins', async () => {
    const { s, g, put, at } = await board();
    const h = at(3), to = s.hexes[h].nbrs.find(n => s.hexes[n].tier === 3)!;
    const id = put(1, 'gardener', h), other = put(1, 'gardener', to);
    expect(await (g as any).command(1, { a: 'move', units: [id], to: { hex: to, depth: 3 } })).toBe(true);
    expect(s.units.map(u => [u.id, u.hex, u.wake])).toEqual([[id, to, 1], [other, to, 1]]);
    expect(await (g as any).command(1, { a: 'brace', at: { hex: to, depth: 3 } })).toBe(false);
  });
  it('clears an unguarded building for 1 Authority', async () => {
    const { s, g, put, at } = await board();
    const h = at(2);
    s.hexes[h].building = 1;
    put(2, 'lurker', h);
    expect(await (g as any).command(2, { a: 'clear', at: { hex: h, depth: 2 } })).toBe(true);
    expect([s.hexes[h].building, s.players[2].authority]).toEqual([null, 1]);
  });
  it('takes turns until everyone has passed, and the first to stop takes the Tide marker', async () => {
    const { s, g, put, at } = await board();
    for (let p = 0; p < 4; p++) for (let i = 0; i < 5; i++) put(p, ['shoal', 'gardener', 'sailfin', 'velvet'][p], at(3, p * 5 + i));
    const order: number[] = [];
    s.initiative = 0;
    answer(g, (r, st, p) => { if (r.kind !== 'command') return null; if (st.players[p].commands) order.push(p); if (p === 1) return { a: 'pass' }; const sp = R.spacesOf(st, p).find(x => R.fresh(st, x, p)); return sp ? { a: 'brace', at: sp } : { a: 'pass' }; });
    await (g as any).maneuver();
    expect(order).toEqual([0, 1, 2, 3, 0, 2, 3, 0, 2, 3, 0, 2, 3]);
    expect([s.tide, s.players[1].commands, s.players[0].commands]).toEqual([1, RULES.commands, 0]);
  });
  it('trades 3 for 1, or 2 for 1 while holding a reef tile', async () => {
    const { s, put, at } = await board();
    expect(R.swapRate(s, 1)).toBe(3);
    put(1, 'mason', at(2));
    expect(R.swapRate(s, 1)).toBe(2);
  });
});

describe('faction powers', () => {
  it('grows coral on or next to held tiles, never on ruins or below Sunlight', async () => {
    const { s, put, at } = await board();
    const h = at(3);
    put(1, 'nautilus', h);
    const spots = R.growSpots(s, 1);
    expect(spots.map(x => x.id)).toContain(h);
    expect(spots.every(x => x.tier <= 3 && !x.ruin && (x.id === h || s.hexes[h].nbrs.includes(x.id)))).toBe(true);
  });
  it('keeps coral tiles at their own depth but loots them like reef', async () => {
    const { s, at } = await board();
    const h = s.hexes[at(3)];
    h.coral = true;
    expect(OPTIONS.coralRaisesTile).toBe(false);
    expect(R.terrain(h)).toBe(3);
    expect(R.lootRow(h)).toBe(LOOT[2]);
  });
  it('scores Full Bloom at 5 connected, and more with 2 in the Sunlight Zone', async () => {
    const { s, at } = await board();
    const grown = [s.hexes[at(3)]];
    const more = (ok: (h: any) => boolean) => { const h = s.hexes.find(x => !x.coral && !x.ruin && x.tier <= 3 && ok(x) && x.nbrs.some(n => s.hexes[n].coral))!; h.coral = true; grown.push(h); };
    grown[0].coral = true;
    while (grown.length < 5) more(h => h.tier === 2);
    expect(R.bestBloom(s, 1)).toMatchObject({ size: 5, sunlight: 1, points: 1 });
    more(h => h.tier === 3);
    expect(R.bestBloom(s, 1).points).toBe(2);
  });
  it('lures small groups of early units and never into the Abyss', async () => {
    const { s, put, at } = await board();
    const h = at(4);
    put(3, 'velvet', h);
    const prey = put(2, 'frenzied', h, 1);
    expect(R.lureOptions(s, 3)).toEqual([{ unit: prey, dests: [{ hex: h, depth: 2 }], reach: 'near' }]);
    put(2, 'frenzied', h, 1); put(2, 'frenzied', h, 1);
    expect(R.lureOptions(s, 3)).toEqual([]);
    s.units = s.units.slice(0, 1);
    const abyss = at(5), low = put(2, 'sailfin', abyss, 4);
    expect(R.lureOptions(s, 3).some(o => o.unit === low)).toBe(false);
  });
  it('turns 4 Glow into Authority, or 3 with the Gulper Oracle', async () => {
    const { s, g, put, at } = await board();
    s.players[3].glow = 2;
    await (g as any).addGlow(3, 1, 'Vigil');
    expect([s.players[3].glow, s.players[3].authority]).toEqual([3, 0]);
    put(3, 'gulper', at(5));
    await (g as any).addGlow(3, 1, 'Vigil');
    expect([s.players[3].glow, s.players[3].authority]).toEqual([0, RULES.glowAuthority]);
  });
});

describe('ruins, relics and rule sets', () => {
  it('shows 3 random relics, keeps the chosen one and shuffles the others back', async () => {
    const { s, g } = await board();
    let shown = 0;
    answer(g, r => { if (r.kind === 'pick') shown = r.options.length; return 1; });
    await (g as any).search(0, 'Test');
    expect([shown, s.relicDeck.length, s.players[0].relics.length]).toEqual([3, 19, 1]);
  });
  it('starts with two of each relic and never exceeds that', async () => {
    const { s } = await board();
    expect(s.relicDeck).toHaveLength(20);
    expect(new Set(s.relicDeck).size).toBe(10);
  });
  it('starts with the balanced numbers and changes only those for the first draft', () => {
    useRules('tuned');
    const before = JSON.stringify(RULES);
    expect([RULES.hitAndRun, RULES.glowAuthority]).toEqual([3, 2]);
    useRules('designed');
    expect([RULES.hitAndRun, RULES.glowAuthority]).toEqual([1, 3]);
    useRules('tuned');
    expect(JSON.stringify(RULES)).toBe(before);
  });
});
