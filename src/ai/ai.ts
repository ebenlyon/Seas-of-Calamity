import * as B from '../engine/battle';
import { CARDS, RES, RULES, UNITS, starterOf, stepUnit, unlockCost } from '../engine/data';
import * as R from '../engine/rules';
import type {
  Agent, Battle, CommandAnswer, Cost, DevAction, HelpOption, MoveAnswer, MoveMode, PlaceAnswer, RecruitAnswer, Request, Space, SpendOption, State, Unit,
} from '../engine/types';
import { NONE, bestPlace, flat, lanesOf, muster, outlook, rehearse, type Extras, type F } from './duel';

export type Level = 'calm' | 'rough' | 'storm';

/** Things that stay true while one player thinks about one decision. */
interface Mind {
  need: Record<string, number>;
  /** For each range, how good it is to be near each hex. */
  pull: number[][];
  /** Rival groups that could still act this round. */
  foes: { at: Space; p: number; units: Unit[]; reach: number }[];
  who: (number | null)[];
  holds: Map<number, number>;
}

/**
 * A computer player. It scores positions in rough "Authority" units, looks one
 * Command ahead, and rehearses battles before it starts them. It never reads
 * hidden hands or a rival's pledge.
 */
export class Bot implements Agent {
  human = false;
  constructor(public level: Level = 'rough', private rnd: () => number = Math.random) {}

  private get noise() { return this.level === 'calm' ? 1.3 : this.level === 'rough' ? 0.3 : 0.04; }
  private jitter() { return (this.rnd() - 0.5) * this.noise; }
  private mind: Mind | null = null;
  private duels = new Map<string, number>();

  decide(req: Request, s: State, p: number): any {
    this.mind = null;
    this.duels.clear();
    switch (req.kind) {
      case 'loot': return [...req.hexes].sort((a, b) => this.tileLoot(s, p, b) - this.tileLoot(s, p, a)).slice(0, req.count);
      case 'develop': return this.develop(s, p);
      case 'recruit': return this.recruit(s, p, req.again);
      case 'command': return this.command(s, p, req);
      case 'free': return this.after(s, p);
      case 'move': return this.move(s, p, req.mode, req.from, req.optional);
      case 'attack': return this.attack(s, p, req.at, req.foes);
      case 'reinforce': return this.reinforce(s, p, req.options);
      case 'pledge': return this.pledge(s, p, req.max, req.seen);
      case 'place': return this.placeFighter(s, p, req.optional);
      case 'spend': return this.spend(s, p, req.options);
      case 'leave': return this.leave(s, p);
      case 'pick': return this.pick(s, p, req);
    }
  }

  // ------------------------------------------------------------ valuation

  private unitValue(s: State, u: Unit): number {
    void s;
    const d = UNITS[u.def];
    return [0.35, 0.7, 1, 1.7, 2.6][d.step] * (0.5 + 0.5 * u.hp / d.hp) + (d.step === 4 ? 2 : d.step === 3 || d.shop ? 1 : 0);
  }

  /** What this player still wants to buy, as a value per resource. */
  private need(s: State, p: number): Record<string, number> {
    const pl = s.players[p], v: Record<string, number> = { seaweed: 0.3, coral: 0.34, rock: 0.36, gold: 0.42 };
    if (pl.step < 4) {
      const c = unlockCost(pl.faction, pl.step + 1);
      for (const r of RES) if ((c[r] ?? 0) > pl.res[r]) v[r] += 0.3 + 0.12 * Math.min(3, (c[r] ?? 0) - pl.res[r]);
    }
    if (pl.faction === 'reef') v.coral += 0.2;
    for (const r of RES) if (pl.res[r] >= 4) v[r] *= 0.5;
    return v;
  }
  private tileLoot(s: State, p: number, hex: number, need = this.need(s, p)): number {
    const row = R.lootRow(s.hexes[hex]);
    return row ? row.reduce((n, r) => n + need[r], 0) / row.length : need.coral;
  }

  private think(s: State, p: number): Mind {
    if (this.mind) return this.mind;
    const who = R.holders(s), pl = s.players[p], holds = new Map<number, number>();
    for (const h of s.hexes) if (who[h.id] !== null) holds.set(who[h.id]!, (holds.get(who[h.id]!) ?? 0) + R.dominionWorth(h));
    const goals: { id: number; tier: number; w: number }[] = [];
    for (const h of s.hexes) {
      if (who[h.id] === p) continue;
      const taken = h.building !== null && h.building !== p;
      let w = (h.cache ? 2.1 : h.ruin ? (s.relicDeck.length ? 1.9 : 1) : [0, 0.4, 0.65, 1.05, 1.5, 1][h.tier]) * (who[h.id] !== null || taken ? 0.6 : 1);
      if (pl.faction === 'lantern' && h.tier >= 4) w += 0.4;
      if (pl.faction === 'tidepool' && h.tier >= 4) w -= 0.4;
      goals.push({ id: h.id, tier: h.tier, w });
    }
    goals.sort((a, b) => b.w - a.w);
    const pull = [1, 2, 3, 4, 5].map(range => s.hexes.map(h => {
      let v = 0;
      for (const g of goals) { if (g.w <= v) break; if (g.tier <= range) v = Math.max(v, g.w - 0.13 * R.dist(s, h.id, g.id)); }
      return v;
    }));
    const foes: Mind['foes'] = [];
    for (const o of s.players) if (o.i !== p) for (const at of R.spacesOf(s, o.i)) {
      const units = R.unitsAt(s, at, o.i);
      if (units.every(u => R.outOfDepth(s, u))) continue;
      const live = s.phase !== 'maneuver' || (!o.passed && (o.commands > 0) && units.every(u => !u.wake));
      foes.push({ at, p: o.i, units, reach: live ? (units.some(u => UNITS[u.def].home === at.depth) ? RULES.homePace : RULES.pace) : 0 });
    }
    return (this.mind = { need: this.need(s, p), pull: [[], ...pull], foes, who, holds });
  }

  /** What a battle is worth to the attacker, from a rehearsal of it. Remembered while one decision lasts. */
  private duel(s: State, at: Space, a: Unit[], d: Unit[], extra: [Extras, Extras] = [NONE, NONE]): number {
    if (!a.length || !d.length) return -1;
    const plain = extra[0] === NONE && extra[1] === NONE, floor = at.depth === s.hexes[at.hex].tier;
    const sig = (g: Unit[]) => g.map(u => u.id * 10 + u.hp).join('.');
    const key = `${floor ? s.hexes[at.hex].tier : 0}${at.depth}${floor && R.isReefTile(s.hexes[at.hex]) ? 'r' : ''}${floor && s.hexes[at.hex].anemone ? 'a' : ''}${d[0].wake === 2 ? 'b' : ''}${a[0].wake === 2 ? 'c' : ''}|${sig(a)}|${sig(d)}`;
    if (plain) { const old = this.duels.get(key); if (old !== undefined) return old; }
    const val = (u: Unit) => this.unitValue(s, u), pa = a[0].owner, pd = d[0].owner, att = s.players[pa], foe = s.players[pd];
    const fa = flat(s, at, pa, true, a), fd = flat(s, at, pd, false, d);
    const r = rehearse(muster(s, a, val, true), muster(s, d, val, false), B.laneCount(s, at),
      [{ ...fa, rock: extra[0].rock, coral: extra[0].coral }, { ...fd, rock: extra[1].rock, coral: extra[1].coral }], a.length === 1 || d.length === 1);
    let v = r.lost[1] - r.lost[0];
    if (r.win === 0) {
      v += 0.35;
      if (at.depth >= 3 && !att.round.plunder && R.total(foe.res)) v += 0.5;
      if (att.faction === 'current') v += (att.redWater[at.depth] ? 0 : RULES.redWater) + (att.round.wonStarted ? 0 : 0.6 * RULES.hitAndRun);
      v += Math.max(0, Math.min(0.4, (foe.authority - att.authority) * 0.03)) + (r.left[1] ? 0.15 : 0);
    } else v -= 0.35 + (r.left[0] ? 0.15 : 0);
    if (plain) this.duels.set(key, v);
    return v;
  }

  /** Score for a position. Higher is better for p. */
  evaluate(s: State, p: number): number {
    const m = this.think(s, p), pl = s.players[p];
    let v = 0, held = 0, dom = 0;
    const loot: number[] = [], tiers = new Set<number>(), spaces = R.spacesOf(s, p);
    const guard = new Set<number>();
    for (const sp of spaces) {
      const h = s.hexes[sp.hex], mine = R.unitsAt(s, sp, p), foes = R.enemiesAt(s, sp, p), floor = sp.depth === h.tier;
      if (floor) guard.add(h.id);
      const holds = floor && !foes.length && R.holder(s, h) === p;
      if (holds) {
        held++;
        tiers.add(h.tier);
        loot.push(this.tileLoot(s, p, h.id, m.need));
        dom += R.dominionWorth(h);
        if (h.ruin && s.relicDeck.length) v += h.mark === p ? 1.5 : 0.9;
        if (h.cache) v += 1.2;
        if (h.building === null && h.tier <= 2) v += 0.05;
      }
      // Idle units drift toward something worth having. One of them stays to hold the tile.
      const rest = holds ? [...mine].sort((a, b) => UNITS[a.def].step - UNITS[b.def].step).slice(1) : mine;
      for (const u of rest) v += m.pull[Math.min(5, R.rangeOf(s, u))][u.hex] * (0.55 + UNITS[u.def].step * 0.3) - Math.abs(u.depth - Math.min(h.tier, UNITS[u.def].range)) * 0.03;
      v -= mine.filter(u => R.outOfDepth(s, u)).length * 0.35;
      v -= Math.max(0, mine.length - (pl.faction === 'tidepool' ? 6 : 4)) * 0.08;
      const able = mine.filter(u => !R.outOfDepth(s, u));
      for (const o of new Set(foes.map(u => u.owner))) {
        const theirs = foes.filter(u => u.owner === o), fit = theirs.filter(u => !R.outOfDepth(s, u));
        const go = able.length ? this.duel(s, sp, able, theirs) : -1, risk = fit.length ? this.duel(s, sp, fit, mine) : -1;
        v += go > 0 ? go * 0.85 : -Math.max(0, risk) * 0.8;
      }
      if (floor && !foes.length && R.clearable(s, sp, p)) v += 0.6;
      // Rivals who can still reach this space.
      let worst = 0;
      for (const f of m.foes) {
        if (!f.reach || R.sameSpace(f.at, sp) || R.dist(s, f.at.hex, sp.hex) > f.reach || !f.units.every(u => R.rangeOf(s, u) >= sp.depth)) continue;
        worst = Math.max(worst, this.duel(s, sp, f.units, mine) * (pl.faction === 'current' ? 0.5 : 1));
      }
      v -= worst * 0.2;
    }
    loot.sort((a, b) => b - a).slice(0, R.lootLimit(s, p)).forEach(x => { v += x; });
    const rival = Math.max(0, ...[...m.holds].filter(([o]) => o !== p).map(([, n]) => n));
    v += Math.min(dom, 7) * 0.2 + (dom >= RULES.dominionMin && dom > rival ? 1 : 0);
    // Leaving buildings alone invites raids.
    for (const h of s.hexes) {
      if (h.building !== p || guard.has(h.id)) continue;
      v -= m.foes.some(f => R.dist(s, f.at.hex, h.id) <= 3 && f.units.some(u => R.rangeOf(s, u) >= h.tier)) ? 0.6 : 0.04;
    }

    switch (pl.faction) {
      case 'tidepool':
        v += Math.min(tiers.size, 3) * 0.3 + (tiers.size >= 3 ? R.manyWaters(s).reduce((n, k) => n + (held >= k ? 0.9 : 0), held * 0.1) : 0);
        break;
      case 'reef': {
        const spots = new Set(R.growSpots(s, p).map(h => h.id));
        v += Math.min(spots.size, 6) * 0.07;
        for (const t of [1, 2, 3]) if (!pl.growth[t] && [...spots].some(id => s.hexes[id].tier === t)) v += 0.35;
        for (const h of s.hexes) if (h.coral && !guard.has(h.id) && s.units.some(u => u.owner !== p && u.hex === h.id && R.onFloor(s, u))) v -= 0.5;
        break;
      }
      case 'current': {
        // Hunt: the best packs want to be within a swim of prey they can beat.
        const hunts: number[] = [];
        for (const sp of spaces) {
          const pack = R.unitsAt(s, sp, p).filter(u => !R.outOfDepth(s, u)), reach = Math.min(...pack.map(u => R.rangeOf(s, u)));
          let hunt = 0;
          for (const f of m.foes) {
            if (!pack.length || f.at.depth > reach) continue;
            const d = R.dist(s, sp.hex, f.at.hex);
            if (d > 9 || (d === 0 && f.at.depth === sp.depth)) continue;
            const edge = this.duel(s, f.at, pack, f.units);
            if (edge > 0.2) hunt = Math.max(hunt, Math.min(3, edge) / (1 + d * 0.45));
          }
          hunts.push(hunt);
        }
        hunts.sort((x, y) => y - x).slice(0, 3).forEach((x, i) => { v += x * [0.8, 0.45, 0.3][i]; });
        break;
      }
      case 'lantern': {
        const deep = s.units.filter(u => u.def === 'acolyte' && u.owner === p && s.hexes[u.hex].tier >= 4).length;
        if (!R.isUsed(pl, 'vigil') && deep) v += 0.55;
        v += Math.min(3, deep) * 0.12;
        if (R.lureOptions(s, p).length) v += 0.5;
        break;
      }
    }
    return v;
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

  /** Try something, score it, and put everything back. */
  private place(s: State, ids: number[], to: Space) {
    const units = ids.map(id => s.units.find(u => u.id === id)!), old = units.map(u => [u.hex, u.depth]);
    for (const u of units) { u.hex = to.hex; u.depth = to.depth; }
    return () => units.forEach((u, i) => { [u.hex, u.depth] = old[i]; });
  }

  bestMove(s: State, p: number, mode: MoveMode, from?: number[]): { a: MoveAnswer; gain: number } | null {
    const m = this.think(s, p), base = this.evaluate(s, p), occupied = new Set(m.foes.map(f => f.at.hex * 8 + f.at.depth));
    let best: { a: MoveAnswer; gain: number } | null = null;
    let spaces = R.movableSpaces(s, p, mode);
    if (from) {
      const u = s.units.find(x => from.includes(x.id));
      spaces = u ? [{ hex: u.hex, depth: u.depth }] : [];
    }
    for (const sp of spaces) for (const ids of this.groups(s, sp, p, mode, from)) {
      const us = ids.map(id => s.units.find(u => u.id === id)!), range = Math.max(1, Math.min(...us.map(u => R.rangeOf(s, u))));
      // Rank targets by a quick guess, then look closely at the best few.
      const list = R.moveTargets(s, ids, mode).map(t => {
        const h = s.hexes[t.hex], floor = t.depth === h.tier, open = floor && m.who[t.hex] === null && (h.building === null || h.building === p);
        let q = m.pull[Math.min(5, range)][t.hex] + (open ? 0.5 + (h.ruin || h.cache ? 1 : 0) + (h.tier >= 3 ? 0.3 : 0) : 0) - (floor ? 0 : 0.1);
        if (occupied.has(t.hex * 8 + t.depth)) q += 1.5;
        return { t, q };
      }).sort((a, b) => b.q - a.q).slice(0, mode === 'move' ? 9 : 12);
      for (const { t } of list) {
        const h = s.hexes[t.hex], undo = this.place(s, ids, t);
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

  // ------------------------------------------------------------- commands

  private command(s: State, p: number, req: Extract<Request, { kind: 'command' }>): CommandAnswer {
    const pl = s.players[p];
    // Free things that are plainly good come first, or last if they might get better.
    let pow = -1, v = 0.05;
    req.free.forEach((o, i) => { const x = this.freeValue(s, p, o.value, pl.commands <= 1); if (x > v) { v = x; pow = i; } });
    if (pow >= 0) return { a: 'free', v: req.free[pow].value };
    for (const card of req.tactics) if (this.tacticWorth(s, p, card)) return { a: 'tactic', card };
    if (!pl.commands) {
      if (!pl.round.used.extra && pl.res.gold > 0 && R.canPay(pl, RULES.extraCommand)) {
        const next = pl.step < 4 ? unlockCost(pl.faction, pl.step + 1).gold ?? 0 : 0;
        const b = this.bestMove(s, p, 'move');
        if (b && b.gain > (pl.res.gold > next ? 0.5 : 0.95)) return { a: 'buy' };
      }
      return { a: 'pass' };
    }
    let best: CommandAnswer = { a: 'pass' }, top = 0.03;
    const b = this.bestMove(s, p, 'move');
    if (b && b.gain > top) { top = b.gain; best = { a: 'move', ...b.a }; }
    const m = this.think(s, p);
    for (const sp of R.spacesOf(s, p)) {
      if (!R.fresh(s, sp, p)) continue;
      const what = R.clearable(s, sp, p);
      if (what) { const x = 1.2 + (what === 'building' ? 0.4 : 0) + this.jitter(); if (x > top) { top = x; best = { a: 'clear', at: sp }; } }
      // Brace when somebody could hit this group and digging in helps.
      const mine = R.unitsAt(s, sp, p), threats = m.foes.filter(f => R.sameSpace(f.at, sp) || (f.reach && R.dist(s, f.at.hex, sp.hex) <= f.reach && f.units.every(u => R.rangeOf(s, u) >= sp.depth)));
      if (!threats.length) continue;
      const risk = () => Math.max(0, ...threats.map(f => this.duel(s, sp, f.units, mine) * (R.sameSpace(f.at, sp) ? 1 : 0.45)));
      const now = risk();
      if (now < 0.15) continue;
      mine.forEach(u => { u.wake = 2; });
      const dug = risk();
      mine.forEach(u => { u.wake = 0; });
      const stake = R.holder(s, s.hexes[sp.hex]) === p ? 0.1 : 0;
      const x = (now - dug) * 0.9 + stake + this.jitter() * 0.5;
      if (now - dug > 0.05 && x > top) { top = x; best = { a: 'brace', at: sp }; }
    }
    // Hold the last Command back when reserves next to a coming fight could tip it.
    if (best.a !== 'pass' && pl.commands <= 2 && this.reserveWorth(s, p) > top) return { a: 'pass' };
    return best;
  }

  /** How much a kept Command could swing the fights already on the board. */
  private reserveWorth(s: State, p: number): number {
    let worth = 0;
    for (const sp of R.sharedSpaces(s)) {
      const mine = R.unitsAt(s, sp, p).filter(u => !R.outOfDepth(s, u));
      if (!mine.length) continue;
      const foes = [...new Set(R.enemiesAt(s, sp, p).map(u => u.owner))].map(o => R.unitsAt(s, sp, o));
      const val = (us: Unit[]) => Math.max(...foes.map(f => { const go = this.duel(s, sp, us, f); return go > 0 ? go : -Math.max(0, this.duel(s, sp, f, us)); }));
      const now = val(mine);
      for (const o of R.helpOptions(s, sp, p)) {
        const us = o.units.map(id => s.units.find(u => u.id === id)!).sort((a, b) => UNITS[b.def].step - UNITS[a.def].step).slice(0, Math.min(2, o.max));
        const undo = this.place(s, us.map(u => u.id), sp);
        worth = Math.max(worth, val([...mine, ...us]) - now);
        undo();
      }
    }
    return worth * 0.8;
  }

  private after(s: State, p: number): number | null {
    const b = this.bestMove(s, p, 'slide');
    return b && b.gain > 0.3 ? 0 : null;
  }

  private tacticWorth(s: State, p: number, card: string): boolean {
    const pl = s.players[p];
    switch (card) {
      case 'split': return R.spacesOf(s, p).some(sp => R.unitsAt(s, sp, p).length >= 4);
      case 'redtide': return R.spacesOf(s, p).some(sp => R.enemiesAt(s, sp, p).length > 1);
      case 'bleach': return R.coralOf(s).length >= 8;
      case 'spur': return !R.coralOf(s).length || R.growSpots(s, p).some(h => !pl.growth[h.tier] || h.nbrs.some(n => s.hexes[n].coral));
      case 'creep': return (this.bestMove(s, p, 'creep')?.gain ?? 0) > 0.2;
      case 'maelstrom': return s.units.some(u => u.owner !== p && u.depth === 3 && this.think(s, p).who[u.hex] === u.owner);
    }
    return true;
  }

  // -------------------------------------------------------------- battles

  private attack(s: State, p: number, at: Space, foes: number[]): number | null {
    const mine = R.unitsAt(s, at, p).filter(u => !R.outOfDepth(s, u)), purse = this.purse(s, p);
    let best: number | null = null, v = 0;
    for (const o of foes) {
      const x = this.duel(s, at, mine, R.unitsAt(s, at, o), [purse, NONE]) + this.jitter();
      if (x > v) { v = x; best = o; }
    }
    return best;
  }
  /** What could be spared for a battle without a second thought. */
  private purse(s: State, p: number): Extras {
    const r = s.players[p].res;
    return { atk: 0, def: 0, rock: Math.min(2, r.rock), coral: Math.min(1, r.coral) };
  }

  private side(b: Battle, p: number): 0 | 1 { return b.sides[0].p === p ? 0 : 1; }

  private reinforce(s: State, p: number, options: HelpOption[]): { units: number[] } | null {
    const b = s.battle!, side = this.side(b, p), foe = R.unitsAt(s, b.at, b.sides[1 - side].p), mine = R.unitsAt(s, b.at, p), val = (us: Unit[]) =>
      (side === 0 ? this.duel(s, b.at, us, foe) : -this.duel(s, b.at, foe, us));
    const now = val(mine);
    let best: number[] | null = null, v = 0.12;
    for (const o of options) {
      const us = o.units.map(id => s.units.find(u => u.id === id)!).sort((x, y) => UNITS[y.def].step - UNITS[x.def].step);
      const kinds = [...new Map(us.map(u => [u.def, u])).values()], sets: Unit[][] = [us.slice(0, 1), us.slice(0, 2), us.filter(u => UNITS[u.def].schooling).slice(0, 3), ...kinds.map(u => [u]), ...kinds.map(u => us.filter(x => x.def === u.def).slice(0, 2))];
      for (const g of sets) {
        const ids = g.map(u => u.id);
        if (!R.helpOk(s, o, ids)) continue;
        const undo = this.place(s, ids, b.at), x = val([...mine, ...g]) - now + this.jitter() * 0.5 - (R.holder(s, s.hexes[o.from.hex]) === p ? 0.1 : 0);
        undo();
        if (x > v) { v = x; best = ids; }
      }
    }
    return best && { units: best };
  }

  private pledge(s: State, p: number, max: number, seen: Cost | null): Cost {
    const b = s.battle!, side = this.side(b, p), res = s.players[p].res, need = this.need(s, p);
    const A = R.unitsAt(s, b.at, b.sides[0].p).filter(u => !R.outOfDepth(s, u)), D = R.unitsAt(s, b.at, b.sides[1].p);
    const foe: Extras = seen ? { atk: 0, def: 0, rock: seen.rock ?? 0, coral: seen.coral ?? 0 } : NONE;
    let best: Cost = {}, top = -Infinity;
    for (let rock = 0; rock <= Math.min(max, res.rock); rock++) for (let coral = 0; coral <= Math.min(max - rock, res.coral, 2); coral++) {
      const me: Extras = { atk: 0, def: 0, rock, coral }, v = this.duel(s, b.at, A, D, side === 0 ? [me, foe] : [foe, me]);
      const x = (side === 0 ? v : -v) - rock * (0.12 + need.rock * 0.6) - coral * (0.12 + need.coral * 0.6) + this.jitter() * 0.5;
      if (x > top) { top = x; best = { rock, coral }; }
    }
    // Kelp for the way out when it looks bad and there is somebody worth saving.
    const left = max - (best.rock ?? 0) - (best.coral ?? 0), mine = side === 0 ? A : D;
    if (left > 0 && top < 0.1 && res.seaweed > 0 && mine.length > 1 && Math.min(...mine.map(u => (u.hp > 1 ? 0.3 : this.unitValue(s, u)))) >= 0.3) best.seaweed = 1;
    return best;
  }

  private placeFighter(s: State, p: number, optional: boolean): PlaceAnswer | null {
    const b = s.battle!, side = this.side(b, p), val = (u: Unit) => this.unitValue(s, u), spare = B.reserve(s, b, side);
    const l = lanesOf(s, b, val), list: F[] = muster(s, spare, val, side === 0);
    if (this.level === 'calm' && this.rnd() < 0.5) return { lane: l[side].findIndex(f => !f), units: list[0].ids };
    const best = bestPlace(l, side, list, b.clash === 1);
    if (best) return { lane: best.lane, units: best.f.ids };
    return optional ? null : { lane: l[side].findIndex(f => !f), units: list[0].ids };
  }

  private spend(s: State, p: number, options: SpendOption[]): number | null {
    const b = s.battle!, side = this.side(b, p), val = (u: Unit) => this.unitValue(s, u), base = outlook(lanesOf(s, b, val), side);
    let best: number | null = null, v = 0;
    options.forEach((o, i) => {
      const l = lanesOf(s, b, val), f = l[side][o.lane];
      let cost = 0.1, sure = 0;
      switch (o.id) {
        case 'brace': case 'cover': case 'blackwater': f!.d++; cost = 0; sure = 0.01; break;
        case 'support': case 'wakes': case 'hunters': case 'statue': f!.a++; cost = 0; sure = 0.01; break;
        case 'rock': f!.a += 2; break;
        case 'coral': f!.d++; break;
        case 'gold': [l[side][o.lane], l[side][o.lane2!]] = [l[side][o.lane2!], f]; cost = 0.08; break;
        case 'relic:halberd': f!.a += 2; cost = 0.5; break;
        case 'relic:treatise': f!.d += 2; cost = 0.5; break;
        case 'relic:shield': f!.hp += 2; cost = 0.5; break;
        case 'card:lunge': f!.a += 2; break;
        case 'card:undertow': l[1 - side][o.lane]!.s = false; break;
        case 'card:baitball': l[side].forEach(x => { if (x) x.d++; }); break;
        case 'card:dim': cost = 9; if (b.sides[1 - side].pledge.rock) { cost = 0; sure = 0.05; } break;
      }
      // Pledged things are lost anyway, so late in a battle they are free.
      if ((o.id === 'rock' || o.id === 'coral' || o.id === 'gold') && b.clash === b.clashes) cost = 0.01;
      const x = outlook(l, side) - base - cost + sure + this.jitter() * 0.3 * (cost ? 1 : 0);
      if (x > v) { v = x; best = i; }
    });
    return best;
  }

  /** Break off when the rest of the battle looks worse than a parting hit. */
  private leave(s: State, p: number): boolean {
    const b = s.battle!, side = this.side(b, p), val = (u: Unit) => this.unitValue(s, u), sides = [0, 1] as const;
    const spare = sides.map(k => { const us = B.reserve(s, b, k); return us.length ? muster(s, us, val, k === 0) : []; });
    const l = lanesOf(s, { ...b, sides: b.sides.map(x => ({ ...x, atk: x.atk.map(() => 0), def: x.def.map(() => 0), shield: x.shield.map(() => 0), still: x.still.map(() => false), tokens: [] })) as unknown as Battle['sides'], clash: b.clash + 1 }, val);
    const ext = sides.map(k => { const us = R.unitsAt(s, b.at, b.sides[k].p), x = flat(s, b.at, b.sides[k].p, k === 0, us); return { ...x, rock: b.sides[k].pledge.rock, coral: b.sides[k].pledge.coral }; }) as [Extras, Extras];
    const r = rehearse(spare[0], spare[1], b.sides[0].lanes.length, ext, false, l, b.clash + 1, b.clashes);
    const hit = b.sides[side].pledge.seaweed ? 0 : Math.min(...R.unitsAt(s, b.at, p).map(u => (u.hp > 1 ? 0.25 * val(u) : val(u))));
    const stay = r.lost[1 - side] - r.lost[side] + (r.win === side ? 0.8 : -hit);
    return stay + this.jitter() * 0.5 < -hit - 0.1;
  }

  private recruit(s: State, p: number, again: boolean): RecruitAnswer {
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
    const n = again || R.supply(s, p, st) - (placed[st] ?? 0) < 1 ? undefined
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
    const army = s.units.filter(u => u.owner === p).length;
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
          x = [3, 2.1, 1.7, 0.7, 0.4][built] - delay(RULES.buildingCost) + (h.tier === 1 ? 0.1 : 0.05) - 0.07 * Math.min(...s.hexes.filter(o => o.ruin).map(o => R.dist(s, o.id, a.hex))) + 0.3 - foes * 0.12;
          x -= R.buildingsOf(s, p).some(b => R.dist(s, b.id, a.hex) <= 1) ? 0.25 : 0;
          break;
        }
        case 'buy': x = (Bot.CARD_VALUE[a.card] ?? 1) - delay(CARDS[a.card].cost); break;
        case 'refresh': x = pl.res.gold >= 3 ? 0.2 : -1; break;
        case 'swap': {
          const surplus = pl.res[a.from] - (next[a.from] ?? 0) >= R.swapRate(s, p), short = (next[a.to] ?? 0) > pl.res[a.to];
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
        case 'recruit': {
          // The free one waits until this round's unlock and building are done.
          if (!R.isUsed(pl, 'recruit')) { x = 0.12; break; }
          const n = R.buildingsOf(s, p).filter(h => R.roomFor(s, h.id, p)).length;
          x = n * (army < 6 ? 0.55 : army < 10 ? 0.35 : 0.18) - delay(RULES.secondRecruit) - 0.1;
          break;
        }
        case 'done': continue;
      }
      x += this.jitter() * 0.4;
      if (x > v) { v = x; best = a; }
    }
    return best;
  }

  // -------------------------------------------------------- free abilities

  private freeValue(s: State, p: number, o: string, late: boolean): number {
    const pl = s.players[p];
    switch (o) {
      case 'slide': { const b = this.bestMove(s, p, 'slide'); return b ? b.gain - (late ? 0.15 : 0.6) : -1; }
      case 'shellhost': case 'choir': return 1;
      case 'voice': return late ? (this.bestMove(s, p, 'voice')?.gain ?? -1) : -1;
      case 'lure': return Math.max(0, ...R.lureOptions(s, p).map(l => this.lureScore(s, p, l.unit, l.dests))) - (late ? 0 : 0.6);
      case 'vigil': {
        const deep = s.units.some(u => u.def === 'acolyte' && u.owner === p && R.vigilGlow(s, u) >= 2), n = R.count(s, p, 'acolyte');
        return late && deep ? 1 : late && n > 3 ? 0.4 : -1;
      }
      case 'relic:conch': return pl.commands ? -1 : (this.bestMove(s, p, 'move')?.gain ?? 0) - 0.3;
      case 'relic:drum': {
        if (!pl.commands) return -1;
        return Math.max(-1, ...R.spacesOf(s, p).filter(sp => !R.fresh(s, sp, p) && R.unitsAt(s, sp, p).length > 1).map(sp => (R.enemiesAt(s, sp, p).length ? 0 : 0.2)));
      }
      case 'relic:chariot': return R.placeSpots(s, p, starterOf(pl.faction).id).length * 0.4 - 0.5;
      case 'relic:chalice': return 2;
      case 'relic:claw': return 0.6;
      case 'relic:statue': return R.spacesOf(s, p).some(sp => R.enemiesAt(s, sp, p).length && R.unitsAt(s, sp, p).length > 1) ? 0.5 : -1;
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
    switch (req.tag) {
      case 'mark': return top(o => 1 + crowd({ hex: o.hex!, depth: o.depth! }), 0);
      case 'relic': case 'dropRelic': {
        const w: Record<string, number> = { chalice: 3, conch: 2.5, drum: 2.2, halberd: 2.4, treatise: 2, shield: 2, chariot: 2.1, claw: 1.6, statue: 1.3, bell: 0.6 };
        return top(o => (req.tag === 'relic' ? 1 : -1) * (w[o.relic!] ?? 1));
      }
      case 'arrive': return top(o => (s.hexes[o.value]?.tier ?? 1) * 0.3 - crowd({ hex: o.hex!, depth: o.depth! }) * 0.4);
      case 'flank': {
        const b = s.battle!, foe = this.side(b, p) ? 0 : 1;
        return top(o => { const f = B.fighter(s, b, foe, o.value)!, v = f.units.reduce((n, u) => n + this.unitValue(s, u), 0); return f.hp === 1 ? 5 + v : v / f.hp; });
      }
      case 'parting': return top(o => { const u = unit(o.value); return -(u.hp > 1 ? 0.3 : 1) * this.unitValue(s, u); });
      case 'retreat': return top(o => { const sp = { hex: o.hex!, depth: o.depth! }, h = s.hexes[sp.hex]; return (sp.depth === h.tier && R.holder(s, h) === null ? 0.5 : 0) + this.think(s, p).pull[3][sp.hex] - Math.abs(h.tier - sp.depth) * 0.1; });
      case 'withdraw': {
        const at = s.standoff!, mine = R.unitsAt(s, at, p), foes = R.enemiesAt(s, at, p);
        const worst = Math.max(...[...new Set(foes.map(u => u.owner))].map(o => this.duel(s, at, foes.filter(u => u.owner === o && !R.outOfDepth(s, u)), mine, [NONE, this.purse(s, p)])));
        const stake = 0.35 + (s.hexes[at.hex].ruin ? 0.6 : 0) + (s.hexes[at.hex].building === p ? 0.6 : 0);
        return worst + this.jitter() * 0.5 > stake ? top(o => this.think(s, p).pull[3][o.hex!] - o.depth! * 0.01) : null;
      }
      case 'falselight': {
        const b = s.battle!, side = this.side(b, p), l = lanesOf(s, b, u => this.unitValue(s, u)), base = outlook(l, side), foe = 1 - side;
        return top(o => { const [i, j] = o.value, q = [...l[foe]]; [q[i], q[j]] = [q[j], q[i]]; return outlook(side ? [q, l[1]] : [l[0], q], side) - base; }, 0.15);
      }
      case 'order': return top(o => { const mine = R.unitsAt(s, o.value, p), foes = R.enemiesAt(s, o.value, p); return mine.length && foes.length ? 1 : 0; });
      case 'dim': return top(o => ({ rock: 3, coral: 2, gold: 1, seaweed: 0 } as Record<string, number>)[o.value]);
      case 'cutrun': { const u = s.battle ? R.unitsAt(s, s.battle.at, p) : []; return u.length ? 0 : null; }
      case 'drum': return top(o => crowd(o.value) - (R.enemiesAt(s, o.value, p).length ? 3 : 0));
      case 'steal': return top(o => need[o.value]);
      case 'discard': return top(o => pl.res[o.value as 'gold'] * 0.2 - need[o.value]);
      case 'claw': return top(o => s.players[o.value].authority);
      case 'drag': return top(o => {
        const l = R.unitsAt(s, { hex: o.hex!, depth: o.value + 1 }, -1);
        return l.length * 0 + (o.value > (o.depth ?? 0) ? 1 : 0.5);
      }, 0);
      case 'slip': {
        const base = this.evaluate(s, p);
        return top(o => { const undo = this.place(s, [o.unit!], o.value); const v = this.evaluate(s, p) - base; undo(); return v + 0.1; }, 0);
      }
      case 'lure': return top(o => this.lureScore(s, p, o.value.unit, o.value.dests) + (o.value.reach === 'siren' ? 0.6 : 0));
      case 'sink': return top(o => (R.unitsAt(s, o.value, p).length ? 1 : 0) + (R.holder(s, s.hexes[o.hex!]) === p ? -0.5 : 0));
      case 'vigil': return top(o => R.vigilGlow(s, unit(o.value)));
      case 'freecard': return top(o => Bot.CARD_VALUE[o.card!] ?? 1, 0);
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
      case 'bring': return null;
    }
    return req.optional ? null : 0;
  }
}
