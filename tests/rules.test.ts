import { beforeEach, describe, expect, it } from 'vitest';
import { FACTION_IDS, LOOT, OPTIONS, RULES, UNITS, cardsOf, CARDS, useRules } from '../src/engine/data';
import { Game } from '../src/engine/game';
import * as R from '../src/engine/rules';
import type { FactionId, Request, State } from '../src/engine/types';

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
    put: (p, def, hex, depth) => { s.units.push({ id: s.nextUnit, owner: p, def, hex, depth: depth ?? s.hexes[hex].tier, hp: UNITS[def].hp, stuck: 0, bell: 0, statue: 0, bait: 0 }); return s.nextUnit++; },
    at: (tier, n = 0, ruin = false) => s.hexes.filter(h => h.tier === tier && h.ruin === ruin)[n].id,
  };
}
const answer = (g: Game, f: Script) => { g.agents = g.agents.map(() => ({ human: false, decide: f })); };

beforeEach(() => useRules('tuned'));

describe('the map and the data', () => {
  it('has 74 hexes in the designed tiers, with four ruins in the Sunlight Zone', async () => {
    const { s } = await board();
    expect([1, 2, 3, 4, 5].map(t => s.hexes.filter(h => h.tier === t).length)).toEqual([16, 28, 16, 10, 4]);
    expect(s.hexes.filter(h => h.ruin).map(h => h.tier)).toEqual([3, 3, 3, 3]);
  });
  it('gives every start the same distances', async () => {
    const { s } = await board();
    const near = (id: number, t: (h: any) => boolean) => s.hexes.filter(t).map(h => R.dist(s, id, h.id)).sort((a, b) => a - b);
    const starts = s.hexes.filter(h => h.start !== null);
    for (const h of starts) {
      expect(near(h.id, x => x.ruin).slice(0, 2)).toEqual([3, 3]);
      expect(near(h.id, x => x.tier === 4)[0]).toBe(3);
      expect(near(h.id, x => x.tier === 5)[0]).toBe(4);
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
  it('goes 2 hexes from the home depth and 1 from anywhere else', async () => {
    const { s, put, at } = await board();
    const far = (ids: number[]) => Math.max(...R.moveTargets(s, ids, 'move').map(t => t.steps));
    expect(far([put(1, 'gardener', at(3))])).toBe(2);
    expect(far([put(1, 'gardener', at(4), 2)])).toBe(1);
    expect(far([put(1, 'bonewhale', at(5))])).toBe(1);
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
  it('raises the loot limit by 1 per extra building, up to 5', async () => {
    const { s } = await board();
    const free = s.hexes.filter(h => h.tier === 2);
    expect(R.lootLimit(s, 0)).toBe(3);
    free[0].building = 0; expect(R.lootLimit(s, 0)).toBe(4);
    for (let i = 1; i < 4; i++) free[i].building = 0;
    expect(R.lootLimit(s, 0)).toBe(5);
  });
});

describe('fighting', () => {
  it('takes 1 Attack from units that are not native to Twilight', async () => {
    const { s, put, at } = await board();
    const h = at(4);
    put(2, 'sailfin', h, 3); put(2, 'reaver', h);
    const [sail, reaver] = s.units;
    expect(R.unitAttack(s, sail, { attacking: true })).toBe(2);
    sail.depth = 4;
    expect(R.unitAttack(s, sail, { attacking: true })).toBe(0); // Out of Depth
    sail.bell = s.round; // a Diving Bell lets it fight there
    expect(R.unitAttack(s, sail, { attacking: true })).toBe(1);
    expect(R.unitAttack(s, reaver, { attacking: true })).toBe(2);
  });
  it('gives schools of 3 and 6 their bonus', async () => {
    const { s, put, at } = await board();
    const h = at(1), str = () => R.strength(s, 0, s.units, { attacking: true });
    put(0, 'brood', h); put(0, 'brood', h);
    expect(str().attack).toBe(0);
    put(0, 'brood', h);
    expect([str().attack, str().defense]).toEqual([1, 1]);
    for (let i = 0; i < 3; i++) put(0, 'brood', h);
    expect([str().attack, str().defense]).toEqual([2, 2]);
  });
  it('caps damage at the number of units on either side, and deals at least 1', () => {
    expect(R.winnerDamage(9, 0, 2, 5)).toBe(2);
    expect(R.winnerDamage(9, 0, 5, 1)).toBe(1);
    expect(R.winnerDamage(1, 6, 3, 3)).toBe(1);
  });
  it('only offers battles against units in the same space', async () => {
    const { s, put, at } = await board();
    const h = at(4);
    put(2, 'reaver', h); put(3, 'velvet', h, 3);
    expect(R.battleOptions(s, 2)).toEqual([]);
    put(3, 'velvet', h);
    expect(R.battleOptions(s, 2)).toHaveLength(1);
  });
  it('plunders a resource and scores Red Water once per depth', async () => {
    const { s, g, put, at } = await board();
    const h = at(4);
    for (let i = 0; i < 2; i++) put(2, 'reaver', h);
    put(2, 'kraken', h); put(1, 'manta', h);
    s.players[1].res.gold = 3;
    s.round = 1;
    answer(g, r => (r.kind === 'pick' && !r.optional ? 0 : null));
    const fight = () => (g as any).battle(2, { from: { hex: h, depth: 4 }, at: { hex: h, depth: 4 }, kind: 'fight', target: 1 }, false);
    expect(await fight()).toBe(true);
    expect(s.players[1].res.gold).toBe(2);
    expect(s.players[2].res.gold).toBe(1);
    expect(s.players[2].authority).toBe(RULES.redWater);
    await fight();
    expect(s.players[1].res.gold).toBe(2);
    expect(s.players[2].tally['Red Water']).toBe(RULES.redWater);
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
