import { RES, ROLES, RULES, UNITS } from './data';
import * as R from './rules';
import type { Battle, Side, Space, SpendOption, State, Token, Unit } from './types';

// Read-only questions about a lane battle. The engine, the computer players
// and the interface all ask these, so what is shown is what will happen.

/** What stands in one lane: a single unit, or a school of up to three. */
export interface Fighter {
  units: Unit[];
  atk: number;
  def: number;
  hp: number;
  speed: number;
  guardian: boolean;
  /** False if nobody in it can attack: Out of Depth, or held still. */
  strikes: boolean;
}

export const unitOf = (s: State, id: number) => s.units.find(u => u.id === id);
export const schools = (u: Unit) => !!UNITS[u.def].schooling && u.def !== 'greatshoal';
export const cramped = (s: State, at: Space) => s.hexes[at.hex].tier === 1;
export const laneCount = (s: State, at: Space) => (cramped(s, at) ? RULES.crampedLanes : RULES.lanes);
export const reserve = (s: State, b: Battle, side: 0 | 1) => {
  const out = new Set(b.sides[side].lanes.flatMap(l => l ?? []));
  return R.unitsAt(s, b.at, b.sides[side].p).filter(u => !out.has(u.id));
};

/** Attack, Defense and speed of some units sharing a lane, before anything played this clash. */
export function fighterOf(s: State, units: Unit[], first: boolean, attacking: boolean): Fighter {
  const able = units.filter(u => !R.outOfDepth(s, u)), n = units.length;
  let atk = Math.max(0, ...able.map(u => R.unitAttack(s, u))), def = Math.max(...units.map(u => R.unitDefense(s, u)));
  if (n > 1) {
    const tight = R.has(s.players[units[0].owner], 'schools');
    atk += n > 2 && tight ? 2 : 1;
    if (n > 2 || tight) def++;
  }
  // Vanguards charge in the first clash. A Reef Lurker on a reef tile does so even when it defends.
  const h = s.hexes[units[0].hex], lurks = units[0].depth === h.tier && R.isReefTile(h);
  if (first && able.some(u => UNITS[u.def].role === 'vanguard' && (attacking || (u.def === 'lurker' && lurks)))) atk++;
  return {
    units, atk, def, hp: units.reduce((t, u) => t + u.hp, 0),
    // The Current strikes sooner in battles it starts.
    speed: Math.min(3, Math.min(...units.map(u => ROLES[UNITS[u.def].role].speed)) + (attacking && s.players[units[0].owner].faction === 'current' ? 1 : 0)),
    guardian: units.some(u => UNITS[u.def].role === 'guardian'), strikes: able.length > 0,
  };
}

/** The fighter in a lane with everything played on it this clash, or null if the lane is empty. */
export function fighter(s: State, b: Battle, side: 0 | 1, lane: number): Fighter | null {
  const me = b.sides[side], units = (me.lanes[lane] ?? []).map(id => unitOf(s, id)!).filter(Boolean);
  if (!units.length) return null;
  const f = fighterOf(s, units, b.clash === 1, side === 0);
  f.atk += me.atk[lane];
  f.def += me.def[lane];
  for (const t of me.tokens) if (t.lane === lane) f[t.kind]++;
  if (me.still[lane]) f.strikes = false;
  return f;
}
/** Which enemy lanes a flanking fighter may hit: Guardians shield everyone else. */
export function flankTargets(s: State, b: Battle, foe: 0 | 1): number[] {
  const lanes = b.sides[foe].lanes.map((_, i) => i).filter(i => fighter(s, b, foe, i));
  const shields = lanes.filter(i => fighter(s, b, foe, i)!.guardian);
  return shields.length ? shields : lanes;
}

/** Free bonuses a side can hand out each clash. */
export function tokensFor(s: State, b: Battle, side: 0 | 1): Token[] {
  const { at } = b, me = b.sides[side], pl = s.players[me.p], h = s.hexes[at.hex], floor = at.depth === h.tier, group = R.unitsAt(s, at, me.p);
  const out: Token[] = [], add = (id: Token['id'], kind: Token['kind']) => out.push({ id, kind, lane: null });
  if (group.some(u => u.wake === 2) || (side === 1 && floor && R.isReefTile(h))) add('brace', 'def');
  if (side === 1 && floor && h.anemone && pl.faction === 'reef') add('cover', 'def');
  if (at.depth === 4 && R.has(pl, 'blackwater')) add('blackwater', 'def');
  if (reserve(s, b, side).some(u => UNITS[u.def].role === 'support' && !R.outOfDepth(s, u))) add('support', 'atk');
  if (floor && h.coral && R.has(pl, 'wakes')) add('wakes', 'atk');
  if (side === 0 && !floor && R.has(pl, 'hunters')) add('hunters', 'atk');
  if (group.some(u => u.statue)) add('statue', 'atk');
  return out;
}

/** Everything a side could do in the Spend step right now. */
export function spendOptions(s: State, b: Battle, side: 0 | 1): SpendOption[] {
  const me = b.sides[side], foe = b.sides[1 - side], pl = s.players[me.p], out: SpendOption[] = [];
  const mine = me.lanes.map((_, i) => i).filter(i => fighter(s, b, side, i)), theirs = foe.lanes.map((_, i) => i).filter(i => fighter(s, b, side ? 0 : 1, i));
  if (!mine.length) return out;
  const each = (id: string) => { for (const lane of mine) out.push({ id, lane }); };
  for (const t of me.tokens) {
    if (t.lane !== null) continue;
    for (const lane of mine) {
      // An anemone covers a different lane than the Brace token does.
      if ((t.id === 'brace' || t.id === 'cover') && me.tokens.some(o => o !== t && (o.id === 'brace' || o.id === 'cover') && o.lane === lane)) continue;
      out.push({ id: t.id, lane });
    }
  }
  if (me.pledge.rock) each('rock');
  if (me.pledge.coral) each('coral');
  if (me.pledge.gold) for (let i = 0; i < me.lanes.length; i++) for (let j = i + 1; j < me.lanes.length; j++) if (mine.includes(i) || mine.includes(j)) out.push({ id: 'gold', lane: i, lane2: j });
  for (const r of ['halberd', 'treatise', 'shield']) if (pl.relics.includes(r)) each(`relic:${r}`);
  if (pl.round.tactics < RULES.maxTactics) {
    if (side === 0 && pl.hand.includes('lunge')) each('card:lunge');
    if (pl.hand.includes('undertow')) for (const lane of theirs) if (!foe.still[lane]) out.push({ id: 'card:undertow', lane });
    if (pl.hand.includes('baitball')) out.push({ id: 'card:baitball', lane: mine[0] });
    if (pl.hand.includes('dim') && RES.some(r => foe.pledge[r])) out.push({ id: 'card:dim', lane: mine[0] });
  }
  return out;
}

/** The Commander lets its side pledge one more resource. */
export const pledgeMax = (s: State, at: Space, p: number) =>
  RULES.pledge + (R.unitsAt(s, at, p).some(u => UNITS[u.def].role === 'commander') ? 1 : 0);

export const newSide = (p: number, lanes: number, nurse: number): Side => ({
  p, lanes: Array(lanes).fill(null), pledge: { seaweed: 0, coral: 0, rock: 0, gold: 0 }, tokens: [],
  atk: Array(lanes).fill(0), def: Array(lanes).fill(0), shield: Array(lanes).fill(0), still: Array(lanes).fill(false),
  dealt: 0, nurse, falseLight: false, placed: false,
});
