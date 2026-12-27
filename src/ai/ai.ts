import { CARDS, RES, RULES, UNITS, starterOf, stepUnit, unlockCost } from '../engine/data';
import * as R from '../engine/rules';
import type {
  Agent, BattleOption, Cost, DevAction, MoveAnswer, MoveMode, OrderKind, PlanAnswer, RecruitAnswer, Request, Space, State, Unit,
} from '../engine/types';

export type Level = 'calm' | 'rough' | 'storm';

/**
 * A computer player. It scores positions in rough "Authority" units, looks one
 * order ahead when acting, and three orders ahead (against still rivals) when
 * planning. It never reads facedown orders or hidden hands.
 */
export class Bot implements Agent {
  human = false;
  constructor(public level: Level = 'rough', private rnd: () => number = Math.random) {}

  private get noise() { return this.level === 'calm' ? 1.3 : this.level === 'rough' ? 0.3 : 0.04; }
  private jitter() { return (this.rnd() - 0.5) * this.noise; }

  decide(req: Request, s: State, p: number): any {
    switch (req.kind) {
      case 'loot': return [...req.hexes].sort((a, b) => this.tileLoot(s, p, b) - this.tileLoot(s, p, a)).slice(0, req.count);
      case 'develop': return this.develop(s, p);
      case 'plan': return this.plan(s, p);
      case 'move': return this.move(s, p, req.mode, req.from, req.optional);
      case 'battle': return this.pickBattle(s, p, req.options, req.optional);
      case 'recruit': return this.recruit(s, p);
      case 'free': return this.free(s, p, req.options.map(o => o.value), req.when);
      case 'pick': return this.pick(s, p, req);
    }
  }

  // ------------------------------------------------------------ valuation

  private unitValue(s: State, u: Unit): number {
    const d = UNITS[u.def];
    return [0.35, 0.7, 1, 1.7, 2.6][d.step] * (0.5 + 0.5 * u.hp / d.hp) + (d.step === 4 ? 2 : d.step === 3 || d.shop ? 1 : 0);
  }

  /** What this player still wants to buy, as a value per resource. */
  private need(s: State, p: number): Record<string, number> {
    const pl = s.players[p], v: Record<string, number> = { seaweed: 0.3, coral: 0.34, rock: 0.36, gold: 0.42 };
    if (pl.step < 4) {
      const c = unlockCost(pl.faction, pl.step + 1);
      for (const r of RES) if ((c[r] ?? 0) > pl.res[r]) v[r] += 0.3;
    }
    if (pl.faction === 'reef') v.coral += 0.2;
    for (const r of RES) if (pl.res[r] >= 4) v[r] *= 0.5;
    return v;
  }
  private tileLoot(s: State, p: number, hex: number, need = this.need(s, p)): number {
    const row = R.lootRow(s.hexes[hex]);
    return row ? row.reduce((n, r) => n + need[r], 0) / row.length : need.coral;
  }

  /** Score for a position. Higher is better for p. */
  evaluate(s: State, p: number): number {
    const pl = s.players[p], need = this.need(s, p);
    let v = 0;
    const loot: number[] = [];
    const tiers = new Set<number>();
    let held = 0, dom = 0;
    const domOther = new Map<number, number>();
    const who = R.holders(s);
    for (const h of s.hexes) {
      const w = who[h.id];
      if (w === null) continue;
      if (w !== p) {
        if (h.tier === 3 || h.tier === 4) domOther.set(w, (domOther.get(w) ?? 0) + 1);
        continue;
      }
      held++;
      tiers.add(h.tier);
      loot.push(this.tileLoot(s, p, h.id, need));
      if (h.tier === 3 || h.tier === 4) dom++;
      if (h.ruin && s.relicDeck.length) v += h.mark === p ? 1.5 : 0.75;
      if (h.cache) v += 1.1;
      if (h.building === null && h.tier <= 2) v += 0.05;
    }
    loot.sort((a, b) => b - a).slice(0, R.lootLimit(s, p)).forEach(x => { v += x; });
    const rival = Math.max(0, ...domOther.values());
    v += Math.min(dom, 4) * 0.22 + (dom >= RULES.dominionMin && dom > rival ? 1 : 0);

    const mySpaces = R.spacesOf(s, p);
    for (const sp of mySpaces) {
      const mine = R.unitsAt(s, sp, p), foes = R.enemiesAt(s, sp, p);
      const drowned = mine.filter(u => R.outOfDepth(s, u));
      v -= drowned.length * 0.35;
      // Crowding wastes units.
      v -= Math.max(0, mine.length - (pl.faction === 'tidepool' ? 6 : 4)) * 0.08;
      for (const o of new Set(foes.map(u => u.owner))) {
        const theirs = foes.filter(u => u.owner === o);
        v += Math.max(0, this.battleValue(s, p, { from: sp, at: sp, kind: 'fight', target: o })) * 0.7;
        v -= this.threat(s, p, mine, o, theirs) * 0.6;
      }
      if (sp.depth === s.hexes[sp.hex].tier) {
        const h = s.hexes[sp.hex];
        const reef = R.reefPlayer(s);
        if (!foes.length && ((h.building !== null && h.building !== p) || (h.coral && pl.faction !== 'reef' && R.canClear(s, h, mine.length, reef)))) v += 0.6;
      }
    }
    // Leaving buildings alone invites raids.
    for (const h of s.hexes) {
      if (h.building !== p) continue;
      const guard = s.units.some(u => u.owner === p && u.hex === h.id && u.depth === h.tier);
      if (guard) continue;
      const near = s.units.some(u => u.owner !== p && R.dist(s, u.hex, h.id) <= 2 && R.rangeOf(s, u) >= h.tier);
      v -= near ? 0.7 : 0.1;
    }
    // Pull idle units toward something worth having.
    const goals = s.hexes.filter(h => who[h.id] === null && (h.building === null || h.building === p))
      .map(h => ({ h, worth: h.cache || h.ruin ? 0 : h.tier >= 3 ? 0.5 : 1.2 }));
    for (const u of s.units) {
      if (u.owner !== p) continue;
      const range = R.rangeOf(s, u);
      let best = 9;
      for (const { h, worth } of goals) {
        if (h.tier > range) continue;
        const d = R.dist(s, u.hex, h.id) + worth + Math.abs(u.depth - h.tier) * 0.3;
        if (d < best) best = d;
      }
      v -= best * 0.035 * (1 + UNITS[u.def].step * 0.8);
    }

    switch (pl.faction) {
      case 'tidepool':
        v += Math.min(tiers.size, 3) * 0.3 + (tiers.size >= 3 ? 0.9 + (held >= 6 ? 0.9 : held * 0.08) : 0);
        break;
      case 'reef': {
        const spots = new Set(R.growSpots(s, p).map(h => h.id));
        v += Math.min(spots.size, 6) * 0.07;
        for (const t of [1, 2, 3]) if (!pl.growth[t] && [...spots].some(id => s.hexes[id].tier === t)) v += 0.35;
        for (const h of s.hexes) if (h.coral && s.units.some(u => u.owner !== p && u.hex === h.id && R.onFloor(s, u)) && !s.units.some(u => u.owner === p && u.hex === h.id && R.onFloor(s, u))) v -= 0.5;
        break;
      }
      case 'current': {
        const tangled = mySpaces.some(sp => R.enemiesAt(s, sp, p).length);
        if (pl.round.wonStarted && !tangled) v += 0.9 * RULES.hitAndRun;
        // Hunt: the best strike group wants to be a swim away from prey it can beat.
        const hunts: number[] = [];
        for (const sp of mySpaces) {
          const pack = R.unitsAt(s, sp, p).filter(u => !R.outOfDepth(s, u));
          if (!pack.length) continue;
          const reach = Math.min(...pack.map(u => R.rangeOf(s, u)));
          const attack = R.strength(s, p, pack, { attacking: true }).attack;
          let hunt = 0;
          for (const u of s.units) {
            if (u.owner === p || u.depth > reach || s.players[u.owner].i === p) continue;
            const prey = R.unitsAt(s, u, u.owner);
            const guard = R.strength(s, u.owner, prey, { attacking: false }).defense;
            const edge = attack - guard;
            if (edge < 1) continue;
            const fresh = pl.redWater[u.depth] ? 1.4 : 3;
            const d = R.dist(s, sp.hex, u.hex) + Math.abs(sp.depth - u.depth) * 0.4;
            hunt = Math.max(hunt, (fresh * Math.min(1, 0.5 + edge * 0.2)) / (1 + d * 0.5));
          }
          hunts.push(hunt);
        }
        hunts.sort((x, y) => y - x).slice(0, 3).forEach((x, i) => { v += x * [1, 0.6, 0.4][i]; });
        break;
      }
      case 'lantern': {
        if (!R.isUsed(pl, 'vigil') && s.units.some(u => u.def === 'acolyte' && u.owner === p && s.hexes[u.hex].tier >= 4)) v += 0.55;
        v += Math.min(3, s.units.filter(u => u.def === 'acolyte' && u.owner === p && s.hexes[u.hex].tier >= 4).length) * 0.12;
        if (R.lureOptions(s, p).length) v += 0.5;
        break;
      }
    }
    return v;
  }

  private odds(s: State, p: number, o: BattleOption, ambush = false) {
    const ranged = o.from.depth !== o.at.depth;
    const A = R.unitsAt(s, o.from, p).filter(u => !R.outOfDepth(s, u) && (!ranged || u.def === 'needle'));
    const D = R.unitsAt(s, o.at, o.target);
    const open = o.at.depth !== s.hexes[o.at.hex].tier;
    const a = R.strength(s, p, A, { attacking: true, openWater: open, ambush, lunge: s.players[p].round.lunge });
    const d = R.strength(s, o.target, D, { attacking: false });
    const back = R.strength(s, p, A, { attacking: false });
    return { A, D, ...R.odds(a.attack, d.defense, A.length, D.length), counter: R.winnerDamage(d.attack, back.defense, D.length, A.length) };
  }

  battleValue(s: State, p: number, o: BattleOption, ambush = false): number {
    const pl = s.players[p];
    if (o.kind === 'clear') return 1.35 + (o.what === 'building' ? 0.5 : 0);
    const { A, D, win, tie, lose, dmg, counter } = this.odds(s, p, o, ambush);
    if (!A.length || !D.length) return -1;
    const kill = (g: Unit[], n: number) => g.map(u => (u.hp === 1 ? this.unitValue(s, u) : 0.25 * this.unitValue(s, u))).sort((x, y) => y - x).slice(0, n).reduce((x, y) => x + y, 0);
    const soft = (g: Unit[], n: number) => g.map(u => (u.hp === 1 ? this.unitValue(s, u) : 0.2)).sort((x, y) => x - y).slice(0, n).reduce((x, y) => x + y, 0);
    let prize = kill(D, dmg);
    if (o.at.depth >= 3 && !pl.round.plunder && R.total(s.players[o.target].res)) prize += 0.55;
    if (pl.faction === 'current') {
      if (!pl.redWater[o.at.depth]) prize += RULES.redWater;
      if (!pl.round.wonStarted) prize += 0.6 * RULES.hitAndRun;
    }
    // Breaking a hold is worth something on its own.
    if (o.at.depth === s.hexes[o.at.hex].tier && D.length <= dmg) prize += 0.35;
    const lead = s.players[o.target].authority - pl.authority;
    prize += Math.max(0, Math.min(0.4, lead * 0.03));
    return win * (prize - soft(A, 1)) + tie * (kill(D, 1) * 0.6 - soft(A, 1)) - lose * (soft(A, counter) + 0.1 - soft(D, 1) * 0.5);
  }

  private threat(s: State, p: number, mine: Unit[], foe: number, theirs: Unit[]): number {
    const a = R.strength(s, foe, theirs, { attacking: true }), d = R.strength(s, p, mine, { attacking: false });
    const o = R.odds(a.attack, d.defense, theirs.length, mine.length);
    const vals = mine.map(u => (u.hp === 1 ? this.unitValue(s, u) : 0.25)).sort((x, y) => y - x);
    return o.win * vals.slice(0, o.dmg).reduce((x, y) => x + y, 0);
  }

  // ------------------------------------------------------------- movement

  /** Sensible ways to split one space's units into a moving group. */
  private groups(s: State, sp: Space, p: number, mode: MoveMode, only?: number[]): number[][] {
    let units = R.unitsAt(s, sp, p).filter(u => R.canMove(s, u) && (!only || only.includes(u.id)));
    if (mode === 'voice') units = units.filter(u => u.def === 'brood');
    if (!units.length) return [];
    const sets = new Map<string, number[]>();
    const add = (g: Unit[]) => { if (g.length) { const ids = g.map(u => u.id).sort((a, b) => a - b); sets.set(ids.join(), ids); } };
    add(units);
    const byDef = new Map<string, Unit[]>();
    for (const u of units) byDef.set(u.def, [...(byDef.get(u.def) ?? []), u]);
    for (const g of byDef.values()) { add(g); add(g.slice(0, 1)); add(g.slice(0, 2)); add(g.slice(0, 3)); if (g.length > 1) add(g.slice(1)); }
    for (const depth of [1, 2, 3, 4]) add(units.filter(u => R.rangeOf(s, u) > depth));
    const queen = units.find(u => u.def === 'queen');
    if (queen) add([queen, ...units.filter(u => u.def === 'brood').slice(0, 3)]);
    if (units.length > 2) add(units.slice(1));
    return [...sets.values()];
  }

  private place(s: State, ids: number[], to: Space) {
    const units = ids.map(id => s.units.find(u => u.id === id)!), old = units.map(u => [u.hex, u.depth]);
    for (const u of units) { u.hex = to.hex; u.depth = to.depth; }
    return () => units.forEach((u, i) => { [u.hex, u.depth] = old[i]; });
  }

  bestMove(s: State, p: number, mode: MoveMode, from?: number[]): { a: MoveAnswer; gain: number } | null {
    const base = this.evaluate(s, p);
    let best: { a: MoveAnswer; gain: number } | null = null;
    let spaces = R.movableSpaces(s, p, mode);
    if (from) {
      const u = s.units.find(x => from.includes(x.id));
      spaces = u ? [{ hex: u.hex, depth: u.depth }] : [];
    }
    for (const sp of spaces) for (const ids of this.groups(s, sp, p, mode, from)) {
      for (const t of R.moveTargets(s, ids, mode)) {
        const h = s.hexes[t.hex];
        // Cheap filter: skip aimless hops into empty open water.
        const undo = this.place(s, ids, t);
        let gain = this.evaluate(s, p) - base + this.jitter();
        if (h.anemone && t.depth === h.tier && s.players[p].faction !== 'reef') gain -= 0.4;
        undo();
        if (!best || gain > best.gain) best = { a: { units: ids, to: { hex: t.hex, depth: t.depth } }, gain };
      }
    }
    return best;
  }

  private move(s: State, p: number, mode: MoveMode, from: number[] | undefined, optional: boolean): MoveAnswer | null {
    const b = this.bestMove(s, p, mode, from);
    if (!b) return null;
    return optional && b.gain <= 0.01 ? null : b.a;
  }

  private pickBattle(s: State, p: number, options: BattleOption[], optional: boolean): number | null {
    let best = -1, v = optional ? 0 : -Infinity;
    options.forEach((o, i) => { const x = this.battleValue(s, p, o) + this.jitter() * 0.5; if (x > v) { v = x; best = i; } });
    return best < 0 ? null : best;
  }

  // ------------------------------------------------------------- planning

  private plan(s: State, p: number): PlanAnswer {
    const pl = s.players[p];
    const orders: OrderKind[] = [], undo: (() => void)[] = [];
    let recruits = 0, fights = 0, ambushed = false;
    const left = { move: 3, battle: 3, recruit: 3, ambush: 1 };
    for (let i = 0; i < 3; i++) {
      const opts: { k: OrderKind; v: number; run?: () => void }[] = [];
      const m = this.bestMove(s, p, 'move');
      if (m) opts.push({ k: 'move', v: m.gain + 0.05, run: () => undo.push(this.place(s, m.a.units, m.a.to)) });
      const fight = Math.max(-1, ...R.battleOptions(s, p).map(o => this.battleValue(s, p, o)));
      opts.push({ k: 'battle', v: fight * Math.pow(0.6, fights) });
      opts.push({ k: 'recruit', v: this.recruitValue(s, p) * Math.pow(0.72, recruits) });
      if (!ambushed) opts.push({ k: 'ambush', v: this.ambushSpot(s, p).v - i * 0.1 });
      const best = opts.filter(o => left[o.k] > 0).map(o => ({ ...o, v: o.v + this.jitter() * 0.6 })).sort((a, b) => b.v - a.v)[0];
      orders.push(best.k);
      left[best.k]--;
      best.run?.();
      if (best.k === 'recruit') recruits++;
      if (best.k === 'battle') fights++;
      if (best.k === 'ambush') ambushed = true;
    }
    while (undo.length) undo.pop()!();
    // Tuck Tactics where they fit best.
    const tactics: PlanAnswer['tactics'] = [];
    for (const card of pl.hand) {
      if (tactics.length >= RULES.maxTactics) break;
      const b = orders.indexOf('battle'), lastMove = orders.lastIndexOf('move');
      let slot = 0;
      if (['lunge', 'undertow', 'cutrun'].includes(card)) { if (b < 0) continue; slot = b; }
      else if (card === 'redtide' || card === 'baitball') slot = lastMove >= 0 ? lastMove : 0;
      else if (card === 'dim') slot = 0;
      tactics.push({ card, slot });
    }
    return { orders, tactics };
  }

  private recruitValue(s: State, p: number): number {
    const pl = s.players[p], n = s.units.filter(u => u.owner === p).length;
    const a = this.recruit(s, p);
    let v = 0;
    for (const t of Object.values(a.picks)) if (t) v += 0.45 + UNITS[t].step * 0.22;
    if (a.nursery !== null) v += 0.4;
    v *= n < 5 ? 1.7 : n < 9 ? 1.1 : n < 14 ? 0.7 : 0.35;
    if (pl.faction === 'lantern' && R.count(s, p, 'acolyte') < 4) v += 0.4;
    return v;
  }

  private ambushSpot(s: State, p: number): { sp: Space | null; v: number } {
    let best: Space | null = null, v = 0;
    for (const sp of R.spacesOf(s, p)) {
      const mine = R.unitsAt(s, sp, p).filter(u => !R.outOfDepth(s, u));
      if (!mine.length) continue;
      const h = s.hexes[sp.hex];
      const near = s.units.filter(u => u.owner !== p && R.dist(s, u.hex, sp.hex) <= 2 && !(u.hex === sp.hex && u.depth === sp.depth) && R.rangeOf(s, u) >= sp.depth).length;
      const power = R.strength(s, p, mine, { attacking: true, ambush: true }).attack;
      const lure = (h.ruin ? 0.3 : 0) + (h.cache ? 0.2 : 0) + (h.tier >= 3 && sp.depth === h.tier ? 0.15 : 0);
      const x = near ? Math.min(near, 5) * 0.08 + power * 0.12 + lure : 0;
      if (x > v) { v = x; best = sp; }
    }
    return { sp: best, v };
  }

  private recruit(s: State, p: number): RecruitAnswer {
    const pl = s.players[p], res = { ...pl.res }, picks: RecruitAnswer['picks'] = {};
    const placed: Record<string, number> = {};
    const save: Cost = pl.step < 4 && !['tidepool'].includes(pl.faction) ? unlockCost(pl.faction, pl.step + 1) : {};
    const types = R.recruitTypes(s, p).reverse();
    for (const h of R.buildingsOf(s, p)) {
      picks[h.id] = null;
      for (const t of types) {
        const d = UNITS[t], c = d.recruit;
        if (!RES.every(r => res[r] >= (c[r] ?? 0))) continue;
        if (R.supply(s, p, t) - (placed[t] ?? 0) < 1 || !R.roomFor(s, h.id, p, d.weight ?? 1)) continue;
        // Don't eat into the next unlock unless there is plenty.
        if (d.step > 0 && d.step < 4 && RES.some(r => (c[r] ?? 0) > 0 && res[r] - (c[r] ?? 0) < Math.min(2, save[r] ?? 0) - 1)) continue;
        picks[h.id] = t;
        placed[t] = (placed[t] ?? 0) + 1;
        for (const r of RES) res[r] -= c[r] ?? 0;
        break;
      }
    }
    const st = starterOf(pl.faction).id;
    const n = R.isUsed(pl, 'nursery') || R.supply(s, p, st) - (placed[st] ?? 0) < 1 ? undefined
      : R.buildingsOf(s, p).find(h => h.tier === 1 && R.roomFor(s, h.id, p, 2)) ?? R.buildingsOf(s, p).find(h => h.tier === 1 && R.roomFor(s, h.id, p, 1));
    return { picks, nursery: n?.id ?? null };
  }

  // -------------------------------------------------------------- develop

  private static CARD_VALUE: Record<string, number> = {
    slugnurse: 1.2, queen: 1.5, giant: 1.9, pools: 1.7, lungs: 2.4, schools: 1.7, mouths: 1.2, voice: 1.2, baitball: 0.6, split: 0.6, eggraft: 0.8, redtide: 0.5,
    keeper: 1.6, manta: 1.3, cathedral: 1.9, polyps: 1.7, tunnels: 0.8, stinging: 1, roots: 1, wakes: 0.9, spur: 1.1, bloom: 0.7, bleach: 0.8, creep: 0.4,
    needle: 1.2, courier: 1.8, hammerhead: 2.1, hunters: 1.4, scent: 1.3, riders: 1, noshore: 0.8, secondbite: 1.4, lunge: 0.8, cutrun: 0.8, undertow: 0.7, maelstrom: 0.4,
    fallenstar: 1.1, sirenbell: 1.6, deacon: 1.9, shadow: 1.2, falsedawn: 1.4, blackwater: 0.8, candle: 1.5, drowned: 1.4, glimmer: 0.7, dim: 0.2, sleepers: 0.4, midnight: 0.7,
  };

  private develop(s: State, p: number): DevAction {
    const pl = s.players[p], acts = R.devActions(s, p);
    const spots = pl.faction === 'reef' ? R.growSpots(s, p) : [];
    const next = pl.step < 4 ? unlockCost(pl.faction, pl.step + 1) : {};
    // How much an expense delays the next unlock.
    const delay = (c: Cost) => R.isUsed(pl, 'unlock') ? R.total(c) * 0.12
      : RES.reduce((n, r) => n + Math.max(0, Math.min(c[r] ?? 0, (next[r] ?? 0) - (pl.res[r] - (c[r] ?? 0)))) * 0.34, 0) + R.total(c) * 0.12;
    const built = R.buildingsOf(s, p).length;
    let best: DevAction = { a: 'done' }, v = 0.05;
    for (const a of acts) {
      let x = -1;
      switch (a.a) {
        case 'unlock': x = 4 + pl.step * 0.3; break;
        case 'build': {
          const h = s.hexes[a.hex];
          const foes = s.units.filter(u => u.owner !== p && R.dist(s, u.hex, a.hex) <= 2).length;
          x = [3, 2.1, 1.7, 0.7, 0.4][built] - delay(RULES.buildingCost) + (h.tier === 1 ? 0.1 : 0.05) - foes * 0.12;
          x -= R.buildingsOf(s, p).some(b => R.dist(s, b.id, a.hex) <= 1) ? 0.25 : 0;
          break;
        }
        case 'buy': x = (Bot.CARD_VALUE[a.card] ?? 1) - delay(CARDS[a.card].cost); break;
        case 'refresh': x = pl.res.gold >= 3 ? 0.2 : -1; break;
        case 'swap': {
          const surplus = pl.res[a.from] - (next[a.from] ?? 0) >= 2, short = (next[a.to] ?? 0) > pl.res[a.to];
          x = surplus && short ? 0.9 : R.total(pl.res) > 8 && surplus && pl.res[a.to] < 2 ? 0.3 : -1;
          break;
        }
        case 'grow': {
          const h = s.hexes[a.hex], c = R.freeGrowth(s, p, h) ? {} : RULES.coralCost;
          const link = h.nbrs.filter(n => s.hexes[n].coral).length;
          const size = R.coralOf(s).length;
          x = 0.55 + (pl.growth[h.tier] ? 0 : 1.1) + Math.min(link, 2) * 0.35 + (h.tier === 3 && R.bestBloom(s, p).sunlight < 2 ? 0.5 : 0) - (size >= 9 ? 0.6 : 0) - delay(c) * 0.7;
          if (!link && size) x -= 0.5;
          if (size === 0 || !link) x += h.nbrs.filter(n => spots.some(q => q.id === n)).length * 0.04;
          break;
        }
        case 'anemone': x = a.free ? 1 : (s.units.some(u => u.owner === p && u.hex === a.hex) ? 0.7 : 0.5) - delay(RULES.anemoneCost); break;
        case 'done': continue;
      }
      x += this.jitter() * 0.4;
      if (x > v) { v = x; best = a; }
    }
    return best;
  }

  // -------------------------------------------------------- free abilities

  private free(s: State, p: number, options: string[], when: 'before' | 'after'): number | null {
    let best = -1, v = 0.05;
    options.forEach((o, i) => { const x = this.freeValue(s, p, o, when); if (x > v) { v = x; best = i; } });
    return best < 0 ? null : best;
  }

  private freeValue(s: State, p: number, o: string, when: string): number {
    const pl = s.players[p];
    switch (o) {
      case 'slide': {
        const b = this.bestMove(s, p, 'slide');
        const slotsLeft = 2 - s.slot;
        return b ? b.gain - 0.15 - slotsLeft * 0.12 - (when === 'before' ? 0.1 : 0) : -1;
      }
      case 'shellhost': case 'choir': return 1;
      case 'voice': return s.slot === 2 ? (this.bestMove(s, p, 'voice')?.gain ?? -1) : -1;
      case 'lure': return Math.max(0, ...R.lureOptions(s, p).map(l => this.lureScore(s, p, l.unit, l.dests))) - (s.slot < 2 ? 0.6 : 0);
      case 'vigil': {
        const deep = s.units.some(u => u.def === 'acolyte' && u.owner === p && R.vigilGlow(s, u) >= 2);
        const n = R.count(s, p, 'acolyte');
        return deep ? 1 : s.slot === 2 && n > 3 ? 0.4 : -1;
      }
      case 'cuttle': return 0.06;
      case 'relic:conch': return (this.bestMove(s, p, 'move')?.gain ?? 0) - 0.6;
      case 'relic:drum': return Math.max(-1, ...R.battleOptions(s, p).map(b => this.battleValue(s, p, b))) - 0.7;
      case 'relic:chariot': return R.placeSpots(s, p, starterOf(pl.faction).id).length * 0.4 - 0.5;
      case 'relic:chalice': return 2;
      case 'relic:claw': return 0.6;
      case 'relic:statue': return s.slot < 2 && Math.max(0, ...R.battleOptions(s, p).map(b => this.battleValue(s, p, b))) > 0.2 ? 0.5 : -1;
      case 'relic:bell': return -1;
    }
    return -1;
  }

  private lureScore(s: State, p: number, unit: number, dests: Space[]): number {
    const u = s.units.find(x => x.id === unit)!;
    return Math.max(...dests.map(d => {
      const prize = R.unitsAt(s, d, p).length > 0 || d.depth > UNITS[u.def].range ? 1 : 0;
      const hold = R.holder(s, s.hexes[u.hex]) === u.owner && R.unitsAt(s, u, u.owner).length === 1 ? 0.4 : 0;
      return prize + hold + this.unitValue(s, u) * 0.1;
    }));
  }

  // ---------------------------------------------------------- small choices

  private pick(s: State, p: number, req: Extract<Request, { kind: 'pick' }>): number | null {
    const pl = s.players[p], need = this.need(s, p);
    const top = (f: (o: (typeof req.options)[number]) => number, min = -Infinity) => {
      let best: number | null = null, v = req.optional ? min : -Infinity;
      req.options.forEach((o, i) => { const x = f(o); if (x > v) { v = x; best = i; } });
      return best;
    };
    const unit = (id: number) => s.units.find(u => u.id === id)!;
    const crowd = (sp: Space) => R.unitsAt(s, sp, p).length;
    if (req.tag.startsWith('when:')) {
      const early = ['lunge', 'undertow', 'eggraft', 'spur', 'glimmer', 'midnight', 'dim', 'sleepers', 'bleach'];
      return early.includes(req.tag.slice(5)) ? 0 : 1;
    }
    if (req.tag.startsWith('relic:')) return req.tag === 'relic:shield' || this.rnd() < 0.85 ? 0 : null;
    switch (req.tag) {
      case 'mark': return top(o => 1 + crowd({ hex: o.hex!, depth: o.depth! }), 0);
      case 'relic': case 'dropRelic': {
        const w: Record<string, number> = { chalice: 3, conch: 2.5, drum: 2.2, halberd: 2.4, treatise: 2, shield: 2, chariot: 2.1, claw: 1.6, statue: 1.3, bell: 0.6 };
        return top(o => (req.tag === 'relic' ? 1 : -1) * (w[o.relic!] ?? 1));
      }
      case 'arrive': return top(o => (s.hexes[o.value]?.tier ?? 1) * 0.3 - crowd({ hex: o.hex!, depth: o.depth! }) * 0.4);
      case 'ambush': { const b = this.ambushSpot(s, p).sp; const i = req.options.findIndex(o => b && R.sameSpace(o.value, b)); return i < 0 ? 0 : i; }
      case 'damage': return top(o => { const u = unit(o.value); return u.hp === 1 ? 5 + this.unitValue(s, u) : this.unitValue(s, u) * 0.5; });
      case 'steal': return top(o => need[o.value]);
      case 'discard': return top(o => pl.res[o.value as 'gold'] * 0.2 - need[o.value]);
      case 'claw': return top(o => s.players[o.value].authority);
      case 'drag': return top(o => {
        const l = R.unitsAt(s, { hex: o.hex!, depth: o.value + 1 }, -1);
        return l.length * 0 + (o.value > (o.depth ?? 0) ? 1 : 0.5);
      }, 0);
      case 'slip': {
        const base = this.evaluate(s, p);
        return top(o => { const undo = this.place(s, [o.unit!], o.value); const v = this.evaluate(s, p) - base; undo(); return v + 0.3; }, 0);
      }
      case 'lure': return top(o => this.lureScore(s, p, o.value.unit, o.value.dests) + (o.value.reach === 'siren' ? 0.6 : 0));
      case 'sink': return top(o => (R.unitsAt(s, o.value, p).length ? 1 : 0) + (R.holder(s, s.hexes[o.hex!]) === p ? -0.5 : 0));
      case 'vigil': return top(o => R.vigilGlow(s, unit(o.value)));
      case 'freecard': return top(o => Bot.CARD_VALUE[o.card!] ?? 1, 0);
      case 'baitball': return top(o => R.enemiesAt(s, o.value, p).length * 0.6 + crowd(o.value) * 0.2 + s.hexes[o.hex!].tier * 0.2, 0.7);
      case 'redtide': return top(o => R.enemiesAt(s, o.value, p).length, 0);
      case 'statue': return top(o => (R.enemiesAt(s, o.value, p).length ? 2 : 0) + crowd(o.value) * 0.2);
      case 'split': return top(o => crowd(o.value), 3);
      case 'eggraft': return top(o => (crowd({ hex: o.hex!, depth: 1 }) ? -0.5 : 0.5) + (R.holder(s, s.hexes[o.hex!]) === null && s.hexes[o.hex!].tier === 1 ? 1 : 0), -9);
      case 'spur': return top(o => { const h = s.hexes[o.value]; return (pl.growth[h.tier] ? 0 : 2) + h.nbrs.filter(n => s.hexes[n].coral).length; }, -1);
      case 'bloom': return top(o => (s.units.some(u => u.owner === p && u.hex === o.value) ? 1 : 0) + s.hexes[o.value].tier * 0.2, -1);
      case 'bleach': {
        if (R.coralOf(s).length < 7) return null;
        const pts = R.bestBloom(s, p).points;
        return top(o => { const h = s.hexes[o.value]; h.coral = false; const v = R.bestBloom(s, p).points - pts; h.coral = true; return v + 0.1 - h.nbrs.filter(n => s.hexes[n].coral).length * 0.01; }, 0);
      }
      case 'glimmer': case 'midnight': case 'sleepers': return top(o => this.unitValue(s, unit(o.value)) + (R.holder(s, s.hexes[o.hex!]) === unit(o.value).owner ? 0.5 : 0), 0);
      case 'doom': return top(o => this.unitValue(s, unit(o.value)));
      case 'maelstrom': return top(o => (R.holder(s, s.hexes[o.hex!]) === o.value.owner ? 1 : 0), 0);
      case 'swap': return null;
      case 'seen': return null;
      case 'bring': return null;
    }
    return req.optional ? null : 0;
  }
}
