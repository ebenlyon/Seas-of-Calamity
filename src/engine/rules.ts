import { CARDS, LOOT, OPTIONS, RES, RULES, UNITS, starterOf, stepUnit, unlockCost } from './data';
import { hexDist } from './map';
import type { BattleOption, Cost, DevAction, Hex, MoveMode, Player, Space, State, Unit } from './types';

// Read-only questions about the state. Shared by the engine, the computer
// players and the interface, so all three always agree on what is legal.

export const def = (u: Unit) => UNITS[u.def];
export const has = (p: Player, card: string) => p.upgrades.includes(card);
export const floorOf = (s: State, hex: number) => s.hexes[hex].tier;
export const onFloor = (s: State, u: Unit) => u.depth === s.hexes[u.hex].tier;
export const sameSpace = (a: Space, b: Space) => a.hex === b.hex && a.depth === b.depth;
/** Hex distances never change, so they are worked out once. */
let distances: number[][] | null = null;
export const dist = (s: State, a: number, b: number) =>
  (distances ??= s.hexes.map(h => s.hexes.map(o => hexDist(h.x, h.r, o.x, o.r))))[a][b];
export const weight = (u: Unit) => def(u).weight ?? 1;
export const total = (c: Cost) => RES.reduce((n, r) => n + (c[r] ?? 0), 0);
export const canPay = (p: Player, c: Cost) => RES.every(r => p.res[r] >= (c[r] ?? 0));
export const isUsed = (p: Player, key: string) => !!p.round.used[key];

export const unitsAt = (s: State, sp: Space, owner?: number) =>
  s.units.filter(u => u.hex === sp.hex && u.depth === sp.depth && (owner === undefined || u.owner === owner));
export const enemiesAt = (s: State, sp: Space, p: number) =>
  s.units.filter(u => u.hex === sp.hex && u.depth === sp.depth && u.owner !== p);
export const count = (s: State, p: number, unitDef: string) =>
  s.units.reduce((n, u) => n + (u.owner === p && u.def === unitDef ? 1 : 0), 0);
export const supply = (s: State, p: number, unitDef: string) => UNITS[unitDef].cap - count(s, p, unitDef);
export const buildingsOf = (s: State, p: number) => s.hexes.filter(h => h.building === p);
export const coralOf = (s: State) => s.hexes.filter(h => h.coral);
export const reefPlayer = (s: State) => s.players.find(p => p.faction === 'reef')?.i ?? -1;

/** Every space holding units of player p. */
export function spacesOf(s: State, p: number): Space[] {
  const seen = new Set<number>();
  const out: Space[] = [];
  for (const u of s.units) {
    if (u.owner !== p) continue;
    const k = u.hex * 8 + u.depth;
    if (!seen.has(k)) { seen.add(k); out.push({ hex: u.hex, depth: u.depth }); }
  }
  return out;
}

/** Tile tier for rules that care about terrain rather than depth. */
export const terrain = (h: Hex) => (OPTIONS.coralRaisesTile && h.coral ? 2 : h.tier);
export const isReefTile = (h: Hex) => h.tier === 2 || h.coral;

// -------------------------------------------------------------------- range

export function rangeOf(s: State, u: Unit): number {
  const d = def(u);
  let r = d.range;
  if (u.def === 'brood') {
    const p = s.players[u.owner];
    if (has(p, 'lungs')) r = 3;
    else if (s.units.some(q => q.def === 'queen' && q.owner === u.owner && q.hex === u.hex && q.depth === u.depth)) r = 3;
  }
  if (u.bell === s.round) r = Math.max(r, Math.min(4, d.range + 1));
  return r;
}
export const outOfDepth = (s: State, u: Unit) => u.depth > rangeOf(s, u);

export function roomFor(s: State, hex: number, p: number, w = 1, ignore?: Set<number>): boolean {
  let all = 0, mine = 0;
  for (const u of s.units) {
    if (u.hex !== hex || ignore?.has(u.id)) continue;
    all += weight(u);
    if (u.owner === p) mine += weight(u);
  }
  return all + w <= RULES.hexCap && mine + w <= RULES.hexCapPerFaction;
}

// ------------------------------------------------------------------ holding

export function holder(s: State, h: Hex): number | null {
  let who: number | null = null, n = 0, solo = false;
  for (const u of s.units) {
    if (u.hex !== h.id || u.depth !== h.tier) continue;
    if (who !== null && who !== u.owner) return null;
    who = u.owner;
    if (outOfDepth(s, u)) continue;
    n++;
    if (!def(u).cantHoldAlone) solo = true;
  }
  if (who === null || n === 0) return null;
  if (!solo && unitsAt(s, { hex: h.id, depth: h.tier }, who).length < 2) return null;
  if (h.building !== null && h.building !== who) return null;
  return who;
}
/** Who holds each hex, as a list by hex id. Much cheaper than asking one by one. */
export function holders(s: State): (number | null)[] {
  const out: (number | null)[] = Array(s.hexes.length).fill(null);
  const seen = new Set<number>();
  for (const u of s.units) {
    const h = s.hexes[u.hex];
    if (u.depth !== h.tier || seen.has(h.id)) continue;
    seen.add(h.id);
    out[h.id] = holder(s, h);
  }
  return out;
}
export const heldBy = (s: State, p: number) => { const w = holders(s); return s.hexes.filter(h => w[h.id] === p); };
export const lootLimit = (s: State, p: number) =>
  Math.min(RULES.lootMax, RULES.lootBase + Math.max(0, buildingsOf(s, p).length - 1));
export const dominionTiles = (s: State, p: number) => heldBy(s, p).filter(h => h.tier === 3 || h.tier === 4).length;
/** Which loot table a tile uses; null means "1 coral, no roll" for ruins. */
export const lootRow = (h: Hex) => (h.ruin ? null : LOOT[h.coral ? 2 : h.tier]);

// ------------------------------------------------------------------- combat

export interface BattleCtx { attacking: boolean; ambush?: boolean; openWater?: boolean; lunge?: boolean }

export function unitAttack(s: State, u: Unit, ctx: BattleCtx): number {
  if (outOfDepth(s, u)) return 0;
  const d = def(u), h = s.hexes[u.hex], floor = u.depth === h.tier;
  let a = d.atk;
  if (u.depth === 4 && !d.native) a--;
  switch (u.def) {
    case 'choir': if (u.depth <= 2) a--; break;
    case 'mason': if (!floor) a--; break;
    case 'lurker': if (!floor) a--; else if (ctx.ambush && ctx.attacking && isReefTile(h)) a++; break;
    case 'reaver': if (u.depth === 1) a--; break;
    case 'angler': if (u.depth < 4) a--; break;
    case 'keeper': if (floor && h.anemone) a++; break;
  }
  return Math.max(0, a);
}

export function unitDefense(s: State, u: Unit): number {
  const d = def(u), h = s.hexes[u.hex], floor = u.depth === h.tier;
  let v = d.def;
  switch (u.def) {
    case 'shellhost': if (!floor) v--; break;
    case 'nautilus': if (u.depth === 1) v--; break;
    case 'kraken': case 'gulper': if (u.depth <= 2) v--; break;
    case 'velvet': if (u.depth < 4) v--; break;
    case 'keeper': if (floor && h.anemone) v++; break;
  }
  return Math.max(0, v);
}

/** Schooling bonus for a group: 0, 1 or 2. */
export function schooling(s: State, p: number, group: Unit[]): number {
  const n = group.reduce((t, u) => t + (def(u).schooling ?? 0), 0);
  const tight = has(s.players[p], 'schools');
  return n >= (tight ? 5 : 6) ? 2 : n >= (tight ? 2 : 3) ? 1 : 0;
}

export interface Strength { attack: number; defense: number; attackNotes: string[]; defenseNotes: string[] }

export function strength(s: State, p: number, group: Unit[], ctx: BattleCtx): Strength {
  const pl = s.players[p];
  const out: Strength = { attack: 0, defense: 0, attackNotes: [], defenseNotes: [] };
  if (!group.length) return out;
  for (const u of group) { out.attack += unitAttack(s, u, ctx); out.defense += unitDefense(s, u); }
  const add = (k: 'attack' | 'defense', n: number, why: string) => {
    out[k] += n;
    out[k === 'attack' ? 'attackNotes' : 'defenseNotes'].push(`+${n} ${why}`);
  };
  const h = s.hexes[group[0].hex], depth = group[0].depth, floor = depth === h.tier;
  const school = schooling(s, p, group);
  if (school) { add('attack', school, 'schooling'); add('defense', school, 'schooling'); }
  if (pl.faction === 'reef' && floor) {
    if (h.anemone) add('defense', 1, 'anemone');
    if (h.coral && has(pl, 'wakes')) add('attack', 1, 'The Reef Wakes');
  }
  if (depth === 4 && has(pl, 'blackwater')) add('defense', 1, 'Black Water');
  if (group.some(u => u.bait === s.round)) add('defense', 2, 'Bait Ball');
  if (group.some(u => u.statue)) add('attack', 1, 'Statue of the Goddess');
  if (ctx.attacking) {
    if (ctx.ambush) add('attack', 1, 'ambush');
    if (ctx.openWater && has(pl, 'hunters')) add('attack', 1, 'Open-Water Hunters');
    if (ctx.lunge) add('attack', 1, 'Lunge');
  }
  return out;
}

/** Damage the winner deals, before shields and other reductions. */
export const winnerDamage = (attack: number, defense: number, winners: number, losers: number) =>
  Math.min(losers, winners, Math.max(1, attack - defense));

export interface Odds { win: number; tie: number; lose: number; dmg: number }
export function odds(attack: number, defense: number, attackers: number, defenders: number): Odds {
  let win = 0, tie = 0, lose = 0;
  for (let a = 1; a <= 3; a++) for (let d = 1; d <= 3; d++) {
    const x = a + attack - d - defense;
    if (x > 0) win++; else if (x === 0) tie++; else lose++;
  }
  return { win: win / 9, tie: tie / 9, lose: lose / 9, dmg: winnerDamage(attack, defense, attackers, defenders) };
}

export function battleOptions(s: State, p: number, from?: Space): BattleOption[] {
  const out: BattleOption[] = [];
  const pl = s.players[p];
  for (const sp of from ? [from] : spacesOf(s, p)) {
    const mine = unitsAt(s, sp, p).filter(u => !outOfDepth(s, u));
    if (!mine.length) continue;
    const foes = new Set(enemiesAt(s, sp, p).map(u => u.owner));
    for (const t of foes) out.push({ from: sp, at: sp, kind: 'fight', target: t });
    if (mine.some(u => u.def === 'needle')) {
      for (const dd of [-1, 1]) {
        const at = { hex: sp.hex, depth: sp.depth + dd };
        for (const t of new Set(enemiesAt(s, at, p).map(u => u.owner))) out.push({ from: sp, at, kind: 'fight', target: t });
      }
    }
    const h = s.hexes[sp.hex];
    if (sp.depth !== h.tier) continue;
    if (h.building !== null && h.building !== p && !unitsAt(s, sp, h.building).length)
      out.push({ from: sp, at: sp, kind: 'clear', target: h.building, what: 'building' });
    const reef = reefPlayer(s);
    if (h.coral && pl.faction !== 'reef' && canClear(s, h, mine.length, reef))
      out.push({ from: sp, at: sp, kind: 'clear', target: reef, what: h.anemone ? 'anemone' : 'coral' });
  }
  return out;
}

export function canClear(s: State, h: Hex, attackers: number, reef: number): boolean {
  if (reef < 0 || unitsAt(s, { hex: h.id, depth: h.tier }, reef).length) return false;
  if (has(s.players[reef], 'roots') && attackers < 2) return false;
  return !s.units.some(u => u.def === 'nautilus' && !outOfDepth(s, u) && (u.hex === h.id || h.nbrs.includes(u.hex)));
}

// ----------------------------------------------------------------- movement

export const canMove = (s: State, u: Unit) => u.stuck < s.round;

/** How many hexes this group can swim with a normal Move. */
function pace(s: State, group: Unit[], depth: number, mode: MoveMode): number {
  if (mode === 'scramble' || mode === 'split' || mode === 'creep' || mode === 'voice') return 1;
  if (mode === 'dash') return group.some(u => def(u).slow) ? 1 : 2;
  let n = 3;
  for (const u of group) {
    const d = def(u);
    let k = !d.slow && d.home === depth ? 2 : 1;
    if (u.def === 'sailfin' && depth === 3) k = 3;
    n = Math.min(n, k);
  }
  return n;
}

export const slideLength = (p: Player) => (p.faction === 'current' ? (has(p, 'riders') ? 3 : 2) : 1);
export const slideDepths = (p: Player) => (has(p, 'noshore') ? [3, 4] : [3]);

export interface Target extends Space { steps: number }

/**
 * Where can this group go? An empty list means the group can't move together.
 * All units must share one space and one owner.
 */
export function moveTargets(s: State, ids: number[], mode: MoveMode): Target[] {
  const group = ids.map(id => s.units.find(u => u.id === id)!).filter(Boolean);
  if (!group.length) return [];
  const p = group[0].owner, pl = s.players[p];
  const from: Space = { hex: group[0].hex, depth: group[0].depth };
  if (group.some(u => u.owner !== p || !sameSpace(u, from) || !canMove(s, u))) return [];
  // The Statue binds its group together.
  for (const u of group) {
    if (u.statue && unitsAt(s, from, p).some(o => o.statue === u.statue && !ids.includes(o.id))) return [];
  }
  const w = group.reduce((n, u) => n + weight(u), 0);
  const idSet = new Set(ids);

  // Who sets the depth limit? Escorted units don't.
  const escort = new Set<number>();
  if (mode === 'move' || mode === 'scramble' || mode === 'dash' || mode === 'voice') {
    if (group.some(u => u.def === 'queen')) {
      group.filter(u => u.def === 'brood').slice(0, 3).forEach(u => escort.add(u.id));
    }
    if (group.some(u => u.def === 'bonewhale') && !isUsed(pl, 'whale')) {
      group.filter(u => u.def !== 'bonewhale')
        .sort((a, b) => def(a).range - def(b).range).slice(0, 3).forEach(u => escort.add(u.id));
    }
  }
  const queenLed = group.some(u => u.def === 'queen');
  const ranges = group.map(u => {
    if (!escort.has(u.id)) {
      // Brood only borrow the Queen's range while she is with them.
      if (u.def === 'brood' && !queenLed && !has(pl, 'lungs')) return u.bell === s.round ? 2 : 1;
      return rangeOf(s, u);
    }
    return u.def === 'brood' && queenLed && !group.some(q => q.def === 'bonewhale') ? 3 : Math.max(rangeOf(s, u), 4);
  });
  const fits = (sp: Space) => {
    const tier = s.hexes[sp.hex].tier;
    if (sp.depth < 1 || sp.depth > tier) return false;
    return ranges.every(r => sp.depth <= r || sp.depth < from.depth);
  };
  const ends = (sp: Space) => sp.hex === from.hex || roomFor(s, sp.hex, p, w, idSet);

  const out = new Map<number, Target>();
  const put = (sp: Space, steps: number) => {
    const k = sp.hex * 8 + sp.depth;
    if (sameSpace(sp, from) || out.has(k) || !ends(sp)) return;
    out.set(k, { hex: sp.hex, depth: sp.depth, steps });
  };

  if (mode === 'slide') {
    if (!slideDepths(pl).includes(from.depth)) return [];
    if (OPTIONS.coralRaisesTile && s.hexes[from.hex].coral && from.depth === s.hexes[from.hex].tier) return [];
    flood(s, from, slideLength(pl), (sp, base) => sp.depth === base.depth && fits(sp)).forEach(([sp, n]) => put(sp, n));
    return [...out.values()];
  }
  if (mode === 'creep') {
    if (from.depth !== s.hexes[from.hex].tier) return [];
    for (const n of s.hexes[from.hex].nbrs) {
      const h = s.hexes[n], sp = { hex: n, depth: h.tier };
      if (isReefTile(h) && ranges.every(r => h.tier <= r)) put(sp, 1);
    }
    return [...out.values()];
  }

  const steps = pace(s, group, from.depth, mode);
  const step = (sp: Space, base: Space) => Math.abs(sp.depth - base.depth) <= 1 && fits(sp);
  flood(s, from, steps, step).forEach(([sp, n]) => put(sp, n));
  if (mode === 'move' && has(pl, 'scent')) {
    flood(s, from, steps + 1, step).forEach(([sp, n]) => { if (enemiesAt(s, sp, p).length) put(sp, n); });
  }
  if (mode !== 'split') {
    for (const dd of [-2, -1, 1, 2]) {
      const sp = { hex: from.hex, depth: from.depth + dd };
      if (fits(sp)) put(sp, 0);
    }
  }
  if (mode === 'move' && has(pl, 'tunnels') && s.hexes[from.hex].coral && from.depth === s.hexes[from.hex].tier) {
    for (const h of coralGroup(s, from.hex)) {
      if (ranges.every(r => h.tier <= r)) put({ hex: h.id, depth: h.tier }, 1);
    }
  }
  return [...out.values()];
}

function flood(s: State, from: Space, steps: number, ok: (sp: Space, base: Space) => boolean): [Space, number][] {
  const seen = new Set([from.hex * 8 + from.depth]);
  let edge: Space[] = [from];
  const out: [Space, number][] = [];
  for (let n = 1; n <= steps; n++) {
    const next: Space[] = [];
    for (const b of edge) for (const nb of s.hexes[b.hex].nbrs) for (const dd of [-1, 0, 1]) {
      const sp = { hex: nb, depth: b.depth + dd }, k = nb * 8 + sp.depth;
      if (seen.has(k) || !ok(sp, b)) continue;
      seen.add(k);
      next.push(sp);
      out.push([sp, n]);
    }
    edge = next;
  }
  return out;
}

export function movableSpaces(s: State, p: number, mode: MoveMode): Space[] {
  return spacesOf(s, p).filter(sp => unitsAt(s, sp, p).some(u => {
    if (mode === 'voice' && u.def !== 'brood') return false;
    const group = u.statue ? unitsAt(s, sp, p).filter(o => o.statue === u.statue).map(o => o.id) : [u.id];
    return moveTargets(s, group, mode).length > 0;
  }));
}

// -------------------------------------------------------------------- coral

export function coralGroup(s: State, hex: number, extra?: Set<number>): Hex[] {
  const is = (h: Hex) => h.coral || !!extra?.has(h.id);
  if (!is(s.hexes[hex])) return [];
  const seen = new Set([hex]), stack = [hex], out: Hex[] = [];
  while (stack.length) {
    const h = s.hexes[stack.pop()!];
    out.push(h);
    for (const n of h.nbrs) if (!seen.has(n) && is(s.hexes[n])) { seen.add(n); stack.push(n); }
  }
  return out;
}

/** Best connected reef, counting the Walking Cathedral's tile. */
export function bestBloom(s: State, p: number): { size: number; sunlight: number; points: number } {
  const extra = new Set(s.units.filter(u => u.def === 'cathedral' && u.owner === p && onFloor(s, u)).map(u => u.hex));
  const seen = new Set<number>();
  let best = { size: 0, sunlight: 0, points: 0 };
  for (const h of s.hexes) {
    if (seen.has(h.id) || !(h.coral || extra.has(h.id))) continue;
    const g = coralGroup(s, h.id, extra);
    g.forEach(x => seen.add(x.id));
    const sunlight = g.filter(x => x.tier === 3).length;
    const points = g.length >= RULES.bloomSize ? (sunlight >= 2 ? 2 : 1) : 0;
    if (points > best.points || (points === best.points && g.length > best.size)) best = { size: g.length, sunlight, points };
  }
  return best;
}

export function growSpots(s: State, p: number): Hex[] {
  if (coralOf(s).length >= RULES.coralSupply) return [];
  const w = holders(s);
  return s.hexes.filter(h => {
    if (h.coral || h.ruin || h.tier > 3) return false;
    if (h.building !== null && h.building !== p) return false;
    const near = w[h.id] === p || h.nbrs.some(n => w[n] === p);
    if (!near && h.tier !== 3) return false;
    if (enemiesAt(s, { hex: h.id, depth: h.tier }, p).length) return false;
    return near || s.units.some(u => u.def === 'gardener' && u.owner === p && u.hex === h.id && u.depth === 3 && h.tier === 3 && !outOfDepth(s, u));
  });
}
/** Mantis Mason: the first coral each round is free next to a Mason on a reef tile. */
export const freeGrowth = (s: State, p: number, h: Hex) =>
  !isUsed(s.players[p], 'mason') &&
  s.units.some(u => u.def === 'mason' && u.owner === p && onFloor(s, u) && !outOfDepth(s, u) && isReefTile(s.hexes[u.hex]) && h.nbrs.includes(u.hex));

export function anemoneSpots(s: State, p: number): Hex[] {
  if (s.hexes.filter(h => h.anemone).length >= RULES.anemoneSupply) return [];
  return s.hexes.filter(h => h.coral && !h.anemone && !enemiesAt(s, { hex: h.id, depth: h.tier }, p).length);
}

// ------------------------------------------------------------------ develop

export const buildSpots = (s: State, p: number): Hex[] =>
  buildingsOf(s, p).length >= RULES.buildingSupply ? [] :
    s.hexes.filter(h => terrain(h) <= 2 && h.building === null && holder(s, h) === p);
export const hasMarket = (s: State, p: number) => s.hexes.some(h => isReefTile(h) && holder(s, h) === p);
export const buyLimit = (s: State, p: number) => (hasMarket(s, p) ? 2 : 1);

export function cardProblem(s: State, p: number, card: string): string | null {
  const c = CARDS[card], pl = s.players[p];
  if (c.type === 'unit') {
    const d = UNITS[card];
    if (pl.step < d.step) return `Unlock your ${['', 'Reef', 'Sunlight', 'Twilight', 'step 4'][d.step]} unit first`;
    if (!placeSpots(s, p, card).length) return 'No building with room';
  }
  return null;
}
/** Buildings where a new unit fits. */
export const placeSpots = (s: State, p: number, unitDef: string): Hex[] =>
  supply(s, p, unitDef) < 1 ? [] : buildingsOf(s, p).filter(h => roomFor(s, h.id, p, UNITS[unitDef].weight ?? 1));

export function devActions(s: State, p: number): DevAction[] {
  const pl = s.players[p], out: DevAction[] = [];
  if (pl.step < 4 && !isUsed(pl, 'unlock') && canPay(pl, unlockCost(pl.faction, pl.step + 1)) &&
    placeSpots(s, p, stepUnit(pl.faction, pl.step + 1).id).length) out.push({ a: 'unlock' });
  if (!isUsed(pl, 'build') && canPay(pl, RULES.buildingCost)) for (const h of buildSpots(s, p)) out.push({ a: 'build', hex: h.id });
  if (pl.round.bought < buyLimit(s, p)) {
    for (const c of pl.shop) if (canPay(pl, CARDS[c].cost) && !cardProblem(s, p, c)) out.push({ a: 'buy', card: c });
    if (canPay(pl, RULES.refreshCost) && pl.deck.length) out.push({ a: 'refresh' });
  }
  if (hasMarket(s, p) && !isUsed(pl, 'swap')) {
    for (const from of RES) if (pl.res[from] >= 2) for (const to of RES) if (to !== from && to !== 'rock') out.push({ a: 'swap', from, to });
  }
  if (pl.faction === 'reef') {
    for (const h of growSpots(s, p)) if (canPay(pl, RULES.coralCost) || freeGrowth(s, p, h)) out.push({ a: 'grow', hex: h.id });
    for (const h of anemoneSpots(s, p)) {
      if (canPay(pl, RULES.anemoneCost)) out.push({ a: 'anemone', hex: h.id });
      if (!isUsed(pl, 'keeper') && s.units.some(u => u.def === 'keeper' && u.hex === h.id && onFloor(s, u)) && holder(s, h) === p)
        out.push({ a: 'anemone', hex: h.id, free: true });
    }
  }
  out.push({ a: 'done' });
  return out;
}

/** Unit types this player may place with Recruit right now. */
export function recruitTypes(s: State, p: number): string[] {
  const pl = s.players[p];
  const out = [starterOf(pl.faction).id];
  for (let i = 1; i <= pl.step; i++) out.push(stepUnit(pl.faction, i).id);
  return out;
}

// --------------------------------------------------------------------- lure

export interface LureOption { unit: number; dests: Space[]; reach: 'near' | 'siren' }

/** One level deeper; into a neighboring hex if already on the floor. Never into the Abyss unless it belongs there. */
export function sinkDests(s: State, u: Unit): Space[] {
  const d = u.depth + 1, h = s.hexes[u.hex];
  if (d > 5 || (d === 5 && rangeOf(s, u) < 5)) return [];
  if (d <= h.tier) return [{ hex: u.hex, depth: d }];
  return h.nbrs.filter(n => s.hexes[n].tier >= d && roomFor(s, n, u.owner, weight(u))).map(n => ({ hex: n, depth: d }));
}
export const lowStep = (u: Unit) => def(u).step <= 2;

export function lureOptions(s: State, p: number): LureOption[] {
  const pl = s.players[p], out: LureOption[] = [];
  const mine = s.units.filter(u => u.owner === p);
  const extra = has(pl, 'shadow') ? 1 : 0;
  for (const u of s.units) {
    if (u.owner === p || !lowStep(u)) continue;
    if (unitsAt(s, u, u.owner).length >= 3 && !has(pl, 'falsedawn')) continue;
    if (!mine.some(m => dist(s, m.hex, u.hex) <= (m.def === 'angler' ? 3 : 2) + extra)) continue;
    const dests = sinkDests(s, u);
    if (!dests.length) continue;
    const siren = mine.some(m => m.def === 'sirenbell' && m.depth === 3 && dist(s, m.hex, u.hex) <= 2 + extra);
    out.push({ unit: u.id, dests, reach: siren ? 'siren' : 'near' });
  }
  return out;
}

export const glowGoal = (s: State, p: number) => (count(s, p, 'gulper') ? RULES.glowGoalOracle : RULES.glowGoal);
export function vigilGlow(s: State, u: Unit): number {
  const deacon = s.units.some(d => d.def === 'deacon' && d.owner === u.owner && d.hex === u.hex);
  return (s.hexes[u.hex].tier >= 4 ? 2 : 1) + (deacon ? 1 : 0);
}

export const planSeconds = (s: State) => {
  const top = Math.max(...s.players.map(p => p.step));
  return top >= 4 ? RULES.clock.step4 : top >= 2 ? RULES.clock.step2 : RULES.clock.start;
};
